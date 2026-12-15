import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays } from '../../schedule/dates';
import { contactFlags, type ContactFlags } from '../../schedule/fit';
import { sheetLogLines, sheetLogReadCells, type SheetLogLine } from './exportBook';
import { appEdits } from './mode';
import { sheetLogCounts } from './homeNumbers';
import { bestCount, sumKnown } from '../../schedule/signatureCount';
import { OWN_SHEETS } from '../sync/sheetLog';
import { rowIdOf } from '../sync/shiftCells';

/**
 * A stack's stage, in the Sheet log's own words and order (2026-12-09): the
 * workbook's Status formula (B1), furthest step first. Verified, Counted,
 * Collected, Collection scheduled (with Delivered on), Due for pickup (out and
 * its due day on or before today), In use, Shift cancelled, sheets out,
 * Drop-off/pickup scheduled, Need sheets, then Cancelled.
 */
export const STAGES = [
	'Verified',
	'Counted',
	'Collected',
	'Collection scheduled',
	'Due for pickup',
	'In use',
	'Shift cancelled, sheets out',
	'Drop-off/pickup scheduled',
	'Need sheets',
	'Cancelled'
] as const;
export type Stage = (typeof STAGES)[number];

/** What `stageOf` reads of a stack: `dueBack` is Collection scheduled as typed, never a worked-out day. */
export type StageLine = Pick<SheetLogLine, 'planToDeliver' | 'deliveredOn' | 'dueBack' | 'pickedUpOn' | 'signaturesCounted' | 'signaturesVerified'> & {
	sheets?: number | null;
	/** Named by at least one Shifts row (Stack ID or For shift) and every such row is Cancelled, Rescheduled or No-show. */
	shiftsOff?: boolean | null;
	notes?: string | null;
	signaturesReported?: number | null;
};

/**
 * The stage and the due day of one stack, as the workbook's Status (B1) and
 * Due for pickup (K) formulas work them out. A stack counts as out with its
 * circulator once Delivered on is filled, Notes is "Own sheets", or reported
 * signatures are above 0 (audit row 33). Once out, the due day is Collection
 * scheduled if typed, else the day after the last held shift on the stack
 * (`lastHeld`), else Delivered on plus the overdue days when Delivered on is
 * filled. Before it goes out, the due day is only a typed Collection scheduled.
 */
export function stageOf(l: StageLine, today: string, overdueDays: number, lastHeld: string | null = null) {
	const out = Boolean(
		l.deliveredOn ||
			(l.notes ?? '').trim().toLowerCase() === OWN_SHEETS.toLowerCase() ||
			(l.signaturesReported !== null && l.signaturesReported !== undefined && l.signaturesReported > 0)
	);
	const due = out
		? (l.dueBack ?? (lastHeld ? addDays(lastHeld, 1) : l.deliveredOn ? addDays(l.deliveredOn, overdueDays) : null))
		: l.dueBack;
	let stage: Stage;
	if (l.signaturesVerified !== null) stage = 'Verified';
	else if (l.signaturesCounted !== null) stage = 'Counted';
	else if (l.pickedUpOn) stage = 'Collected';
	else if (out && l.shiftsOff) stage = 'Shift cancelled, sheets out';
	else if (l.dueBack && out) stage = 'Collection scheduled';
	else if (out && due !== null && due <= today) stage = 'Due for pickup';
	else if (out) stage = 'In use';
	else if (!out && (l.sheets === 0 || l.shiftsOff)) stage = 'Cancelled';
	else if (l.planToDeliver) stage = 'Drop-off/pickup scheduled';
	else stage = 'Need sheets';
	return { stage, due };
}

export type StackCard = {
	key: string;
	personKey: string;
	name: string;
	sheets: number | null;
	stage: Stage;
	due: string | null;
	/** Due for pickup with its due day before today: Home's "overdue". */
	overdue: boolean;
	deliveredOn: string | null;
	/** Who takes it the next step: Who delivers before it goes out, Who collects while it is out. */
	runner: string | null;
	/** The next step has nobody set to go. */
	notAssigned: boolean;
	signatures: number | null;
	phone: string | null;
	email: string | null;
	flags: ContactFlags;
	address: string | null;
};

/** Stages before the sheets go out: the next step is the drop-off or pickup. */
export const DELIVER_STAGES: readonly Stage[] = ['Need sheets', 'Drop-off/pickup scheduled'];
/** Stages while the sheets are out: the next step is the collection. */
export const COLLECT_STAGES: readonly Stage[] = ['In use', 'Due for pickup', 'Collection scheduled', 'Shift cancelled, sheets out'];

/** Held on Shifts: not Cancelled, Rescheduled or No-show, as the workbook's J formula reads it. */
const held = (b: typeof schema.booking.$inferSelect) => b.state !== 'cancelled' && b.state !== 'moved' && b.attendance !== 'no-show';

/**
 * Every stack (Sheet log row) as a card on the stage board. A synced or mirror
 * group's Drop-off/pickup scheduled and Collection scheduled come from the
 * last good read, as typed; a moved group's from its records. A stack's last
 * held shift is the latest held shift whose Stack ID names the row.
 */
export async function stackCards(db: Db, orgId: string, today: string, overdueDays: number): Promise<StackCard[]> {
	const scoped = forOrg(db, orgId);
	const [requests, handoffs, people, bookings, shifts] = await Promise.all([
		scoped.select(schema.sheet_request),
		scoped.select(schema.handoff),
		scoped.select(schema.person),
		scoped.select(schema.booking),
		scoped.select(schema.shift)
	]);
	// `org` has no org_id, so it is read by its id.
	const [group] = await db.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	const read = group && !appEdits(group.mode) ? await sheetLogReadCells(db, orgId) : null;
	// A read group's counts are the Sheet log's own cells, as typed (the app never writes them).
	const counts = read ? await sheetLogCounts(db, orgId) : null;
	const personOf = new Map(people.map((p) => [p.source_key, p]));
	const dayOf = new Map(shifts.map((s) => [s.source_key, s.date]));
	const lastHeld = new Map<string, string>();
	// What the shifts on each stack reported, as the Sheet log's Reported on shifts sums them.
	const reportedOn = new Map<string, (number | null)[]>();
	const byStack = new Map<string, (typeof bookings)[number][]>();
	const byRowId = new Map<string, (typeof bookings)[number][]>();
	for (const b of bookings) {
		const row = b.stack_sheet_id?.trim();
		const day = dayOf.get(b.shift_key);
		const id = rowIdOf(b);
		if (id) byRowId.set(id, [...(byRowId.get(id) ?? []), b]);
		if (row) {
			reportedOn.set(row, [...(reportedOn.get(row) ?? []), b.with_circulator]);
			byStack.set(row, [...(byStack.get(row) ?? []), b]);
		}
		if (!row || !day || !held(b)) continue;
		if ((lastHeld.get(row) ?? '') < day) lastHeld.set(row, day);
	}
	return sheetLogLines(requests, handoffs).map((l, i) => {
		const cells = read && l.id ? read.get(l.id) : undefined;
		const c = l.id ? counts?.get(l.id) : undefined;
		const forShift = cells?.forShift?.trim() || null;
		const named = [...(l.id ? (byStack.get(l.id) ?? []) : [])];
		for (const fb of forShift ? (byRowId.get(forShift) ?? []) : []) {
			if (!named.some((b) => b.source_key === fb.source_key)) named.push(fb);
		}
		const shiftsOff = named.length > 0 && named.every((b) => !held(b));
		const reported = c?.reported ?? l.signaturesReported ?? (l.id ? sumKnown(reportedOn.get(l.id) ?? []) : null);
		const line: StageLine = read
			? {
					...l,
					sheets: l.sheets,
					shiftsOff,
					notes: l.notes,
					signaturesReported: reported,
					planToDeliver: cells?.scheduled ?? null,
					dueBack: cells?.collection ?? null,
					...(c ? { signaturesCounted: c.counted, signaturesVerified: c.verified } : {})
				}
			: { ...l, shiftsOff, notes: l.notes, signaturesReported: reported };
		const { stage, due } = stageOf(line, today, overdueDays, l.id ? (lastHeld.get(l.id) ?? null) : null);
		const p = personOf.get(l.personKey);
		const deliver = DELIVER_STAGES.includes(stage);
		const collect = COLLECT_STAGES.includes(stage);
		const runner = deliver ? l.whoDelivers : collect ? l.whoPicksUp : null;
		return {
			key: l.id ?? `${l.personKey}#${i}`,
			personKey: l.personKey,
			name: p?.name ?? l.circulator ?? 'Someone',
			sheets: l.sheets,
			stage,
			due,
			overdue: stage === 'Due for pickup' && due !== null && due < today,
			deliveredOn: l.deliveredOn,
			runner: runner?.trim() || null,
			notAssigned: (deliver || collect) && !runner?.trim(),
			signatures: bestCount({ verified: line.signaturesVerified, counted: line.signaturesCounted, reported })?.n ?? null,
			phone: p?.phone ?? null,
			email: p?.email ?? null,
			flags: contactFlags(p?.phone, p?.email),
			address: (deliver ? l.deliverTo : l.pickUpAt) ?? ([p?.home_address, p?.unit].filter(Boolean).join(', ') || null)
		};
	});
}

/**
 * Drop-offs and collections in the next 7 days, as the Home tab's section 6a:
 * sheets not yet out, and a collection due within 7 days or overdue. Overdue
 * first.
 */
export function runsAhead(cards: StackCard[], today: string) {
	const week = addDays(today, 7);
	return cards
		.filter((c) => DELIVER_STAGES.includes(c.stage) || (COLLECT_STAGES.includes(c.stage) && c.due !== null && c.due <= week))
		.sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.due ?? '9').localeCompare(b.due ?? '9'));
}
