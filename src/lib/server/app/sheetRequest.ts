import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { shortName, todayIn } from '../../schedule/dates';
import { COUNT_ERROR, MAX_ASK, OWN_TIME_CANCEL_HELD } from '../../schedule/moreWords';
import { COLLECTED_HEADER } from '../../workbook/shape';
import { knownCell, lastAppValue, readCellsOfRows, same, SHEET_LOG_TAB, type Writer } from '../sync/outbox';
import { queueSheetLog, syncStack } from '../sync/sheetLog';
import { flush } from './book';
import { inGroup } from './history';
import { writesWorkbook } from './mode';

export const OWN_TIME_FOR_SHIFT = 'No shift';

const blank = (v: string | null | undefined) => (v ?? '').trim() === '';
const cleanText = (v: string | null | undefined, max: number): string | null => {
	const s = (v ?? '').trim().slice(0, max);
	return s || null;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(iso: string): boolean {
	if (!ISO_DATE.test(iso)) return false;
	const [y, m, d] = iso.split('-').map(Number);
	const dt = new Date(Date.UTC(y, m - 1, d));
	return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export type RequestInput = {
	count: number;
	how: 'pickup' | 'dropoff';
	deliverTo?: string | null;
	deliveryInstructions?: string | null;
	planText?: string | null;
	returnHow: 'pickup' | 'bring';
	returnWhere?: string | null;
	/** ISO date, or null when they didn't pick one (optional since 2026-12-21). */
	backBy?: string | null;
	anythingElse?: string | null;
};

export type RequestErrors = {
	count?: string;
	how?: string;
	back?: string;
	pickupWhere?: string;
	backBy?: string;
	form?: string;
};

export type RequestResult =
	| { ok: true; id: string; stackId: string | null; count: number; how: 'pickup' | 'dropoff'; duplicate: boolean }
	| { ok: false; errors: RequestErrors };

export type OwnTimeRequestView = {
	id: string;
	count: number;
	how: 'pickup' | 'dropoff';
	returnHow: 'pickup' | 'bring';
	returnWhere: string | null;
	backBy: string | null;
	delivered: boolean;
	canCancel: boolean;
};

export type CancelRequestResult =
	| { ok: true; count: number; alreadyClosed?: boolean }
	| { ok: false; why: string };

/**
 * Saves an own-time sheet request ("Get sheets without picking a shift") for a volunteer
 * in a synced group while the petition is on. Each request gets its own `sheet_stack` and
 * `sheet_ask` row, writes immediately to its own standalone Sheet log row with `For shift`
 * = `No shift`, and creates no `change` history row (invisible to Updates, Undo, and organizer
 * worklists).
 */
export async function requestSheets(
	db: Db,
	group: typeof schema.org.$inferSelect,
	personKey: string,
	raw: {
		count: number | string | null | undefined;
		how: string | null | undefined;
		deliverTo?: string | null;
		deliveryInstructions?: string | null;
		planText?: string | null;
		returnHow: string | null | undefined;
		returnWhere?: string | null;
		backBy?: string | null;
		anythingElse?: string | null;
	},
	now: Date = new Date(),
	writer?: Writer
): Promise<RequestResult> {
	if (!writesWorkbook(group.mode) || !group.petition_on) {
		return { ok: false, errors: { form: 'Own-time sheet requests are not open for this group.' } };
	}
	const today = todayIn(group.time_zone, now);
	const errors: RequestErrors = {};
	const n = typeof raw.count === 'number' ? raw.count : Number(String(raw.count ?? '').trim());
	if (!Number.isInteger(n) || n < 1 || n > MAX_ASK) errors.count = COUNT_ERROR;
	const how = raw.how === 'pickup' || raw.how === 'dropoff' ? raw.how : null;
	if (!how) errors.how = 'Pick how you want to get them.';
	const returnHow = raw.returnHow === 'pickup' || raw.returnHow === 'bring' ? raw.returnHow : null;
	if (!returnHow) errors.back = 'Choose how signed sheets get back to us.';
	const returnWhere = returnHow === 'pickup' ? cleanText(raw.returnWhere, 300) : null;
	if (returnHow === 'pickup' && !returnWhere) errors.pickupWhere = 'Tell us where to pick them up.';
	const backBy = String(raw.backBy ?? '').trim() || null;
	if (backBy && (!isValidIsoDate(backBy) || backBy < today)) errors.backBy = 'Choose a date today or later.';

	if (Object.keys(errors).length > 0 || !how || !returnHow) {
		return { ok: false, errors };
	}

	const deliverTo = how === 'dropoff' ? cleanText(raw.deliverTo, 300) : null;
	const deliveryInstructions = how === 'dropoff' ? cleanText(raw.deliveryInstructions, 500) : null;
	const planText = cleanText(raw.planText, 500);
	const anythingElse = cleanText(raw.anythingElse, 500);

	const sent = { queued: false };
	const result = await inGroup(db, group.id, async (t): Promise<RequestResult> => {
		const scoped = forOrg(t, group.id);
		const [person] = await scoped.select(schema.person, eq(schema.person.source_key, personKey));
		if (!person) return { ok: false, errors: { form: 'We could not find your record.' } };

		const open = await scoped.select(
			schema.sheet_ask,
			and(eq(schema.sheet_ask.person_key, personKey), isNull(schema.sheet_ask.closed_at))
		);
		const dup = open.find(
			(a) =>
				a.count === n &&
				a.how === how &&
				(a.deliver_to ?? null) === deliverTo &&
				(a.delivery_instructions ?? null) === deliveryInstructions &&
				(a.plan_text ?? null) === planText &&
				(a.return_how ?? null) === returnHow &&
				(a.return_where ?? null) === returnWhere &&
				(a.back_by ?? null) === backBy &&
				(a.anything_else ?? null) === anythingElse
		);
		if (dup) {
			return { ok: true, id: dup.id, stackId: dup.stack_id, count: n, how, duplicate: true };
		}

		const [stack] = await scoped.insert(schema.sheet_stack, {
			person_key: personKey,
			sheets: n,
			opened_at: now
		});
		const [ask] = await scoped.insert(schema.sheet_ask, {
			person_key: personKey,
			count: n,
			how,
			deliver_to: deliverTo,
			delivery_instructions: deliveryInstructions,
			plan_text: planText,
			return_how: returnHow,
			return_where: returnWhere,
			back_by: backBy,
			anything_else: anythingElse,
			asked_at: now,
			stack_id: stack.id
		});
		const synced = await syncStack(t, group.id, stack.id);
		if (synced && synced.queued.length > 0) sent.queued = true;
		return { ok: true, id: ask.id, stackId: stack.id, count: n, how, duplicate: false };
	});
	if (result.ok && sent.queued) await flush(db, group.id, now, writer);
	return result;
}

/**
 * Cancels an undelivered own-time sheet request when the volunteer taps "I don't need these anymore".
 * Queues `0` into the Sheet log's Blank sheets needed (`Sheets`) column, unless a person edited that
 * cell by hand in the workbook (never overwrites a typed count) or the sheets were already delivered.
 */
export async function cancelSheetRequest(
	db: Db,
	group: typeof schema.org.$inferSelect,
	personKey: string,
	askId: string,
	now: Date = new Date(),
	writer?: Writer
): Promise<CancelRequestResult> {
	if (!writesWorkbook(group.mode)) return { ok: false, why: 'This group does not take own-time sheet requests.' };
	const sent = { queued: false };
	const result = await inGroup(db, group.id, async (t): Promise<CancelRequestResult> => {
		const scoped = forOrg(t, group.id);
		const [ask] = await scoped.select(schema.sheet_ask, and(eq(schema.sheet_ask.id, askId), eq(schema.sheet_ask.person_key, personKey)));
		if (!ask) return { ok: false, why: 'That request was not found.' };
		if (ask.closed_at !== null) return { ok: true, count: ask.count, alreadyClosed: true };

		if (ask.stack_id) {
			const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, ask.stack_id));
			if (stack?.sheet_log_id) {
				const sheetId = stack.sheet_log_id;
				if (!blank(await knownCell(t, group.id, SHEET_LOG_TAB, sheetId, 'Delivered on'))) {
					return { ok: false, why: 'Those sheets have already been delivered.' };
				}
				const [knownSheets, lastSheets] = await Promise.all([
					knownCell(t, group.id, SHEET_LOG_TAB, sheetId, 'Sheets'),
					lastAppValue(t, group.id, SHEET_LOG_TAB, sheetId, 'Sheets')
				]);
				if (!blank(knownSheets) && (lastSheets === null || !same(knownSheets, lastSheets))) {
					return { ok: false, why: OWN_TIME_CANCEL_HELD };
				}
				const r = await queueSheetLog(t, group.id, stack.id, { Sheets: '0' });
				if (r.skipped.some((s) => s.header === 'Sheets' || s.why === 'unlinked')) {
					return { ok: false, why: OWN_TIME_CANCEL_HELD };
				}
				if (r.queued.length > 0) sent.queued = true;
			}
			await scoped.update(schema.sheet_stack, { closed_at: now }, eq(schema.sheet_stack.id, ask.stack_id));
		}
		await scoped.update(schema.sheet_ask, { closed_at: now }, eq(schema.sheet_ask.id, ask.id));
		return { ok: true, count: ask.count };
	});
	if (result.ok && sent.queued) await flush(db, group.id, now, writer);
	return result;
}

/**
 * Open own-time sheet requests for `personKey`, shown above "Your shifts" on the Volunteer Scheduling Page
 * until Collected on is filled (or cancelled before delivery).
 */
export async function ownTimeRequestsFor(
	db: Db,
	group: typeof schema.org.$inferSelect,
	personKey: string
): Promise<OwnTimeRequestView[]> {
	if (!writesWorkbook(group.mode) || !group.petition_on) return [];
	const scoped = forOrg(db, group.id);
	const asks = (
		await scoped.select(schema.sheet_ask, and(eq(schema.sheet_ask.person_key, personKey), isNull(schema.sheet_ask.closed_at)))
	)
		.filter((a) => a.return_how)
		.sort((a, b) => a.asked_at.getTime() - b.asked_at.getTime());
	if (asks.length === 0) return [];

	const stackIds = asks.map((a) => a.stack_id).filter((id): id is string => !!id);
	const stacks = stackIds.length
		? new Map((await scoped.select(schema.sheet_stack, inArray(schema.sheet_stack.id, stackIds))).map((s) => [s.id, s]))
		: new Map<string, typeof schema.sheet_stack.$inferSelect>();

	const sheetIds = [...new Set([...stacks.values()].map((s) => s.sheet_log_id).filter((id): id is string => !!id))];
	const cellsBySheet =
		sheetIds.length > 0
			? await readCellsOfRows(db, group.id, SHEET_LOG_TAB, sheetIds, ['Delivered on', COLLECTED_HEADER, 'Sheets'])
			: new Map<string, Record<string, string>>();

	const reqs =
		sheetIds.length > 0
			? await scoped.select(schema.sheet_request, and(eq(schema.sheet_request.person_key, personKey), inArray(schema.sheet_request.sheet_id, sheetIds)))
			: [];
	const stepKeys = reqs.flatMap((r) => [`${r.source_key}:back`, `${r.source_key}:keeper`]);
	const doneSteps =
		stepKeys.length > 0
			? new Set((await scoped.select(schema.handoff, inArray(schema.handoff.source_key, stepKeys))).map((h) => h.source_key))
			: new Set<string>();
	const finishedSheetIds = new Set(
		reqs.filter((r) => doneSteps.has(`${r.source_key}:back`) || doneSteps.has(`${r.source_key}:keeper`)).map((r) => r.sheet_id!).filter(Boolean)
	);

	const out: OwnTimeRequestView[] = [];
	for (const a of asks) {
		const stack = a.stack_id ? stacks.get(a.stack_id) : undefined;
		if (stack?.closed_at) continue;
		const sheetId = stack?.sheet_log_id ?? null;
		if (sheetId && finishedSheetIds.has(sheetId)) continue;
		const rowCells = sheetId ? cellsBySheet.get(sheetId) : undefined;
		if (rowCells && !blank(rowCells[COLLECTED_HEADER])) continue;
		if (rowCells && rowCells['Sheets']?.trim() === '0') continue;
		const delivered = !!(rowCells && !blank(rowCells['Delivered on']));
		out.push({
			id: a.id,
			count: a.count,
			how: a.how,
			returnHow: a.return_how!,
			returnWhere: a.return_where,
			backBy: a.back_by,
			delivered,
			canCancel: !delivered
		});
	}
	return out;
}

export const ownTimeSummaryPerson = (name: string | null | undefined) => shortName(name);
