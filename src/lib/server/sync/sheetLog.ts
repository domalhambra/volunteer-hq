import { clearStackId, openSheetLogRows, queuePlanCells, repointStackId } from './planCells';
import { rowIdOf } from './shiftCells';
import { and, eq, gte, inArray, isNotNull, isNull, ne, or } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT, type GiverKind, type ReportReturn, type ReturnHow, type SheetHas } from '../db/schema';
import { forOrg } from '../db/scope';
import { latestGoodRun } from '../mirror/latestRun';
import { writesWorkbook } from '../app/mode';
import { inGroup, insertTracked, logChange, undo, updateTracked, type ChangeRow, type UndoResult } from '../app/history';
import { firstOf } from '../app/signupNote';
import { parseDate } from '../../workbook/cells';
import { norm } from '../../workbook/keys';
import {
	COLLECT_AT_HEADER,
	COLLECTED_HEADER,
	COLLECTION_HEADER,
	COMPUTED,
	DELIVERY_INSTRUCTIONS_HEADER,
	EMAILS_SENT_HEADER,
	FOR_SHIFT_HEADER,
	HANDOFF_HEADER,
	ID_HEADER,
	SCHEDULED_HEADER,
	TABS,
	WHO_COLLECTS_HEADER
} from '../../workbook/shape';
import { daysBetween, shortWeekdayDateWords, todayIn, zonedInstant } from '../../schedule/dates';
import { beforeReportsFrom } from '../../schedule/followUp';
import { mayEmail } from '../next/gate';
import {
	columnOf,
	knownCell,
	knownCells,
	lastAppValue,
	lastAppValues,
	queueWrite,
	releaseLink,
	replaceUntried,
	same,
	SHEET_LOG_TAB,
	stackAbout,
	stacksWaitingForRow
} from './outbox';
import { newSheetLogId, type Cells } from './sheets';

/**
 * The Sheet log columns the app writes (W3). Never ID, Status, Signatures
 * counted or Signatures verified. Since the pipeline restructure (2026-12-08)
 * never Signatures reported, Reported on, Petition Keeper or Keeper received on
 * (the workbook's Reported on shifts sums Shifts Signatures reported by Stack
 * ID), and Notes only as "Own sheets" on the row a volunteer's own stack claims.
 * Never Drop-off/pickup scheduled (2026-12-09): only the organizer types it,
 * and the date confirms the stack's shifts through the workbook's script.
 * The headers are the 2026-12-09 names; since the changeover cleanup (D9-36,
 * 2026-12-10) the old names are not read.
 */
export const SHEET_LOG_WRITES = [
	'Circulator',
	'Sheets',
	'Who delivers',
	HANDOFF_HEADER,
	DELIVERY_INSTRUCTIONS_HEADER,
	'Delivered on',
	COLLECTION_HEADER,
	WHO_COLLECTS_HEADER,
	COLLECT_AT_HEADER,
	COLLECTED_HEADER,
	'Notes',
	FOR_SHIFT_HEADER
] as const;
export type SheetLogHeader = (typeof SHEET_LOG_WRITES)[number];

/** Sheet log's new canonical header for Drop-off/pickup scheduled (resolved via HEADER_ALIASES). */
export const BLANK_HANDOFF_DATE_HEADER = 'Blank sheets handoff date';
/** Extra Sheet log headers allowed only when a caller opts in explicitly. */
export type SheetLogExtraHeader = typeof SCHEDULED_HEADER | typeof BLANK_HANDOFF_DATE_HEADER | 'Signatures counted';
export type QueueSheetLogHeader = SheetLogHeader | SheetLogExtraHeader;

/** The "on" columns: facts, written only on a press, never from a plan. */
export const SHEET_LOG_ON = ['Delivered on', COLLECTED_HEADER] as const;
type OnHeader = (typeof SHEET_LOG_ON)[number];
/** Headers written only by explicit presses, never auto-cleared by `syncStack` or `clearGone`. */
const PRESS_ONLY = new Set<string>(SHEET_LOG_ON);

/** The "on" column each planned column freezes at once filled; null for a column that never freezes. */
export const FREEZES: Record<QueueSheetLogHeader, OnHeader | null> = {
	Circulator: null,
	Sheets: null,
	'Who delivers': 'Delivered on',
	[HANDOFF_HEADER]: 'Delivered on',
	[DELIVERY_INSTRUCTIONS_HEADER]: 'Delivered on',
	[SCHEDULED_HEADER]: 'Delivered on',
	[BLANK_HANDOFF_DATE_HEADER]: 'Delivered on',
	'Delivered on': null,
	[COLLECTION_HEADER]: COLLECTED_HEADER,
	[WHO_COLLECTS_HEADER]: COLLECTED_HEADER,
	[COLLECT_AT_HEADER]: COLLECTED_HEADER,
	[COLLECTED_HEADER]: null,
	'Signatures counted': null,
	Notes: null,
	[FOR_SHIFT_HEADER]: null
};

export type SheetLogSkip = {
	header: QueueSheetLogHeader | null;
	why: 'not-synced' | 'unlinked' | 'no-circulator' | 'typed-by-hand' | 'frozen' | 'on-filled';
};

export type QueueSheetLogOpts = {
	clear?: boolean;
	allowBlankSheets?: boolean;
	allowCount?: boolean;
	allowScheduled?: boolean;
};

const WRITABLE = new Set<string>(SHEET_LOG_WRITES);
const filled = (v: string | null | undefined) => (v ?? '').trim() !== '';

/** Whether a Sheet log Circulator names the person: equal under the reader's `norm`, as the reader matches it. */
const names = (circulator: string | null | undefined, name: string) => filled(circulator) && norm(circulator!) === norm(name);

/**
 * A Sheet log row is an open stack while neither Collected on nor Keeper
 * received on is filled: the reader makes a `:back` or `:keeper` step for each.
 */
async function finished(t: Db, orgId: string, requestKey: string): Promise<boolean> {
	const h = schema.handoff;
	const steps = await forOrg(t, orgId).select(h, inArray(h.source_key, [`${requestKey}:back`, `${requestKey}:keeper`]));
	return steps.length > 0;
}

/**
 * The person's newest open Sheet log row (no Collected on, no Keeper received
 * on) held by no other stack: the row to link before claiming one (W3). An
 * "I need more sheets" ask's stack is a new lot of paper, so it never links a
 * row already delivered: that row is the older lot (2026-12-09).
 */
async function linkable(t: Db, orgId: string, stackId: string, personKey: string): Promise<string | null> {
	const sa = schema.sheet_ask;
	const newLot = (await forOrg(t, orgId).select(sa, eq(sa.stack_id, stackId))).length > 0;
	if (newLot) return null;
	const scoped = forOrg(t, orgId);
	const sr = schema.sheet_request;
	const rows = (await scoped.select(sr, and(eq(sr.person_key, personKey), isNotNull(sr.sheet_id)))).sort(
		(a, b) => b.source_row - a.source_row
	);
	const askStackIds = new Set((await scoped.select(sa)).map((a) => a.stack_id).filter((id): id is string => !!id));
	const askStacks = askStackIds.size
		? await scoped.select(schema.sheet_stack, inArray(schema.sheet_stack.id, [...askStackIds]))
		: [];
	const ownTimeSheetIds = new Set(askStacks.map((s) => s.sheet_log_id).filter((id): id is string => !!id));
	for (const r of rows) {
		if (ownTimeSheetIds.has(r.sheet_id!)) continue;
		if ((await knownCell(t, orgId, SHEET_LOG_TAB, r.sheet_id!, FOR_SHIFT_HEADER)).trim() === OWN_TIME_FOR_SHIFT) continue;
		if (await finished(t, orgId, r.source_key)) continue;
		if (await heldByOther(t, orgId, stackId, r.sheet_id!)) continue;
		return r.sheet_id;
	}
	return null;
}

async function heldByOther(t: Db, orgId: string, stackId: string, sheetId: string): Promise<boolean> {
	const st = schema.sheet_stack;
	const held = await forOrg(t, orgId).select(st, and(eq(st.sheet_log_id, sheetId), ne(st.id, stackId)));
	return held.length > 0;
}

/** The lowest pre-stamped open Sheet log row that no stack holds. */
async function openRow(t: Db, orgId: string, stackId: string): Promise<string | null> {
	const open = (await forOrg(t, orgId).select(schema.sheet_log_open)).sort((a, b) => a.row - b.row);
	for (const o of open) if (!(await heldByOther(t, orgId, stackId, o.sheet_id))) return o.sheet_id;
	return null;
}

/**
 * Queues a stack's Sheet log cells (W3, W5, W6, W7), in the caller's
 * transaction; the caller drains after it commits. Nothing for a group that
 * does not write its workbook, or a stack whose link was dropped (until "Link
 * again"). A stack with no row links the person's open row first, else claims
 * the lowest open row, and only from a call that names Circulator and Sheets
 * together; with no open row left it adds a new row with a new ID, sent as an
 * append (W6, reversed by Dom 2026-12-07: a handoff must reach the workbook).
 * Linking and claiming set `sheet_log_id` as system state, not tracked (PF10).
 * A claim's Circulator must name the stack's person (under the reader's
 * `norm`). A clear on a stack with no row does nothing, so it never links one.
 *
 * A cell already holding the value is left, with no skip reported (Circulator:
 * equal under `norm`). Any other cell is skipped when its "on" column is
 * filled (frozen) or when it holds words that are not the app's last value
 * (Dennis typed them), so a skip is always a real refusal. A blank value is
 * sent only with `clear`, which blanks only cells still holding the app's last
 * value, and never Circulator or Sheets once any "on" column is filled. Every
 * write expects Circulator as the row's known Circulator when it names the
 * person, else the person's name (blank on a claim), the three "on" columns and each cell
 * written as the app last knew them (`knownCells`). One write per row per
 * change: an untried write for the row takes the change (`replaceUntried`),
 * else a new update is queued. After a clear, a row left holding nothing the
 * app did not write is let go, so it reads as open again.
 */
export async function queueSheetLog(
	t: Db,
	orgId: string,
	stackId: string,
	cells: Partial<Record<QueueSheetLogHeader, string>>,
	opts: QueueSheetLogOpts = {}
): Promise<{ sheetId: string | null; queued: QueueSheetLogHeader[]; skipped: SheetLogSkip[] }> {
	const allowed = (h: string) =>
		WRITABLE.has(h) ||
		(Boolean(opts.allowCount) && h === 'Signatures counted') ||
		(Boolean(opts.allowScheduled) && (h === SCHEDULED_HEADER || h === BLANK_HANDOFF_DATE_HEADER));
	const refused = Object.keys(cells).filter((h) => !allowed(h));
	if (refused.length > 0) throw new Error(`the app does not write ${refused.length === 1 ? 'that Sheet log column' : 'those Sheet log columns'}`);
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return { sheetId: null, queued: [], skipped: [{ header: null, why: 'not-synced' }] };
	const st = schema.sheet_stack;
	const [stack] = await forOrg(t, orgId).select(st, eq(st.id, stackId));
	if (!stack) throw new Error('no such stack');
	return queueRow(t, orgId, stack, cells, opts);
}

/**
 * `queueSheetLog` for a stack row in hand, in a group that writes its workbook:
 * the Undo of a first answer, which removes the stack, still clears the app's
 * cells on the row the stack held (`undoWithSheetLog`).
 */
async function queueRow(
	t: Db,
	orgId: string,
	stack: typeof schema.sheet_stack.$inferSelect,
	cells: Partial<Record<QueueSheetLogHeader, string>>,
	opts: QueueSheetLogOpts
): Promise<{ sheetId: string | null; queued: QueueSheetLogHeader[]; skipped: SheetLogSkip[] }> {
	const none = (why: SheetLogSkip['why'], sheetId: string | null = null) => ({ sheetId, queued: [], skipped: [{ header: null, why }] });
	const stackId = stack.id;
	const scoped = forOrg(t, orgId);
	const st = schema.sheet_stack;
	if (stack.unlinked_at) return none('unlinked');
	if (opts.clear && !stack.sheet_log_id) return { sheetId: null, queued: [], skipped: [] };
	const [person] = await scoped.select(schema.person, eq(schema.person.source_key, stack.person_key));
	const name = person?.name?.trim() ?? '';

	let sheetId = stack.sheet_log_id;
	let claiming = false;
	let adding = false;
	if (!sheetId) {
		sheetId = await linkable(t, orgId, stackId, stack.person_key);
		if (!sheetId) {
			if (!names(cells.Circulator, name) || (!opts.allowBlankSheets && !filled(cells.Sheets))) return none('no-circulator');
			sheetId = await openRow(t, orgId, stackId);
			claiming = true;
			if (!sheetId) {
				// No open row left: the app adds one, with an ID of its own, as it does on Shifts.
				sheetId = newSheetLogId();
				adding = true;
			}
		}
		await scoped.update(st, { sheet_log_id: sheetId }, eq(st.id, stackId));
	}

	const headers = Object.keys(cells) as QueueSheetLogHeader[];
	const known = await knownCells(t, orgId, SHEET_LOG_TAB, sheetId, [...new Set(['Circulator', ...SHEET_LOG_ON, ...headers])]);
	const at = (h: string) => known[h] ?? '';
	const onFilled = SHEET_LOG_ON.some((h) => filled(at(h)));

	const send: Cells = {};
	const skipped: SheetLogSkip[] = [];
	for (const header of headers) {
		const value = cells[header] ?? '';
		const blank = !filled(value);
		if (blank && !opts.clear) continue;
		// A cell that already holds the value is no refusal, frozen or not: only a real change is reported.
		if (same(at(header), value)) continue;
		if (header === 'Circulator' && !blank && names(at(header), value)) continue;
		const on = FREEZES[header];
		if (on && filled(at(on))) {
			skipped.push({ header, why: 'frozen' });
			continue;
		}
		if (blank && (header === 'Circulator' || header === 'Sheets') && onFilled) {
			skipped.push({ header, why: 'on-filled' });
			continue;
		}
		if (filled(at(header))) {
			const last = await lastAppValue(t, orgId, SHEET_LOG_TAB, sheetId, header);
			if (last === null || !same(at(header), last)) {
				skipped.push({ header, why: 'typed-by-hand' });
				continue;
			}
		}
		send[header] = value;
	}

	const queued = Object.keys(send) as QueueSheetLogHeader[];
	if (queued.length > 0) {
		// Dennis may type the name in other case or spacing: the row is still the person's (W5).
		const circulator = names(at('Circulator'), name) ? at('Circulator') : name;
		const expect: Cells = { Circulator: claiming ? '' : circulator };
		for (const h of SHEET_LOG_ON) expect[h] = at(h);
		for (const h of queued) expect[h] = at(h);
		if (adding) {
			// A new row has nothing to expect: `appendRow` finds it by its ID, so a retry never adds it twice.
			await queueWrite(t, orgId, {
				tab: SHEET_LOG_TAB,
				sheetId,
				kind: 'append',
				cells: send,
				recordKey: `stack:${stackId}`,
				about: stackAbout(name, stack.sheets ?? cells.Sheets)
			});
		} else if (!(await replaceUntried(t, orgId, { tab: SHEET_LOG_TAB, sheetId, cells: send, expect }))) {
			await queueWrite(t, orgId, {
				tab: SHEET_LOG_TAB,
				sheetId,
				kind: 'update',
				cells: send,
				expect,
				recordKey: `stack:${stackId}`,
				about: stackAbout(name, stack.sheets ?? cells.Sheets)
			});
		}
	}

	if (opts.clear && (await holdsNothingElse(t, orgId, sheetId))) {
		await scoped.update(st, { sheet_log_id: null }, eq(st.id, stackId));
	}
	return { sheetId, queued, skipped };
}

/**
 * Whether every cell of the row but its ID and Status (a formula) is blank as
 * the app knows it, its queued clears counted. Status is an optional header, so
 * it is never among `TABS.sheetLog.headers`.
 */
async function holdsNothingElse(t: Db, orgId: string, sheetId: string): Promise<boolean> {
	const headers = TABS.sheetLog.headers.filter((h) => h !== ID_HEADER);
	const known = await knownCells(t, orgId, SHEET_LOG_TAB, sheetId, headers);
	return headers.every((h) => !filled(known[h]));
}

// ---- A stack's cells from the records (W3, W8, W9, W10) ----

/** One plan of a stack, as `stackCells` reads it: names are display names, never emails. */
export type StackPlan = {
	has: SheetHas | null;
	sheets: number | null;
	giverKind: GiverKind | null;
	/** The giver by display name: the runner's or member's name, or the drop spot. */
	giverName: string | null;
	assignedAt: Date | null;
	/** The place the sheets go: typed, else the address on People for a drop-off. Place words only (2026-12-09). */
	deliverTo: string | null;
	/** People's Drop-off instructions, when `deliverTo` is the address on People; null otherwise. */
	deliveryNote: string | null;
	/** For a pickup: the place the volunteer collects blank sheets. */
	pickupAt: string | null;
	collectorName: string | null;
	/** When the collector was last set; orders plans whose collectors differ (PF30). */
	collectorSetAt: Date | null;
	collectOn: string | null;
	returnHow: ReturnHow | null;
	returnWhere: string | null;
	/** The keeper of the drop spot the return names, by display name; null when it names none. */
	keeperName: string | null;
	/** When the volunteer answered (a plan) or asked (an "I need more sheets" ask): orders the answers. */
	answeredAt: Date | null;
};

/** One report of a stack's bookings, as `stackCells` reads it. */
export type StackReport = {
	bookingKey: string;
	shiftDate: string;
	signatures: number | null;
	/** The day the report was made, in the group's zone. */
	reportDate: string | null;
	/** Exact timestamp the report was saved or finished, for ordering reports on the same day. */
	reportAt?: Date | null;
	/** W2 skipped this count on With circulator, so Signatures reported skips it too (W10, PF7). */
	w2Skipped: boolean;
	returnHow: ReportReturn | null;
	returnWhere: string | null;
	/** Optional free-text time from the report's way back ("after 5 pm", "Sunday morning"). */
	returnWhen?: string | null;
	/** The keeper of the drop spot the way back names, by display name. */
	keeperName: string | null;
	/** For a handover: the member's display name; null for anyone else (PF6). */
	handoverName: string | null;
	/** For a handover to someone who is not a team member: the name the volunteer typed (2026-12-12). */
	handoverTyped?: string | null;
};

export type OwnTimeRequest = {
	count: number;
	how: 'pickup' | 'dropoff';
	deliverTo: string | null;
	deliveryNote: string | null;
	planText: string | null;
	returnHow: 'pickup' | 'bring';
	returnWhere: string | null;
	backBy: string | null;
	anythingElse: string | null;
};

/** What the app knows of one stack: the person, the plans, the reports and the known Delivered on. */
export type StackFacts = {
	name: string;
	sheets: number | null;
	plans: StackPlan[];
	reports: StackReport[];
	/** Delivered on as the app last knew the row, ISO; null when blank or not linked. */
	deliveredOn: string | null;
	/** The Sheet log has a Delivery instructions column (2026-12-09): the drop-off note goes there, else after the place. */
	instructionsColumn: boolean;
	/** Shifts row ID the pickup-only stack serves, or `No shift` for an own-time request. */
	forShift?: string | null;
	/** The Sheet log has a For shift column (2026-12-11). */
	forShiftColumn?: boolean;
	/** Prior requested sheet count when a linked, undelivered request switched to own sheets (2026-12-11). */
	askedNotNeeded?: number | null;
	/** True when the stack was created solely for a volunteer's after-shift pickup request (audit case V-3). */
	pickupOnly?: boolean;
	/** Non-null when the stack belongs to an own-time "Get sheets without picking a shift" request. */
	ownTime?: OwnTimeRequest | null;
};

const OWN_TIME_FOR_SHIFT = 'No shift';

type SheetLogCells = Partial<Record<SheetLogHeader, string>>;

const VOLUNTEER_PICKS_UP = 'Volunteer picks up';
const VOLUNTEER_DROPS_OFF = 'Volunteer drops off';

/** Whether a plan names a giver who is not the person's own sheets (G8, W9). */
const givesSheets = (p: StackPlan) => p.assignedAt !== null && p.giverKind !== null && p.giverKind !== 'own';

/** The collector cells a report names without a press: a drop spot with a keeper, or a member at a handover (PF6). */
function reportCollector(r: StackReport): SheetLogCells | null {
	if (r.returnHow === 'dropoff' && filled(r.keeperName)) {
		return clean({ [WHO_COLLECTS_HEADER]: VOLUNTEER_DROPS_OFF, [COLLECT_AT_HEADER]: r.returnWhere });
	}
	if (r.returnHow === 'handover' && filled(r.handoverName)) return clean({ [WHO_COLLECTS_HEADER]: r.handoverName });
	// A typed name still answers the way back (newest answer wins, 2026-12-12), but Who collects is a strict
	// dropdown of team names, so it stays blank and Notes carries the name (`collectorNote`).
	if (r.returnHow === 'handover' && filled(r.handoverTyped)) return {};
	return null;
}

/** The collector cells a plan names: a drop-off whose place has a keeper or a named collector, else the collector by name. */
function planCollector(p: StackPlan): SheetLogCells | null {
	if (p.returnHow === 'dropoff' && (filled(p.keeperName) || filled(p.collectorName))) {
		return clean({ [WHO_COLLECTS_HEADER]: VOLUNTEER_DROPS_OFF, [COLLECT_AT_HEADER]: p.returnWhere });
	}
	if (filled(p.collectorName)) return clean({ [WHO_COLLECTS_HEADER]: p.collectorName, [COLLECT_AT_HEADER]: p.returnWhere });
	return null;
}

/**
 * Where a pickup's volunteer gets the sheets, when no place was typed: a drop
 * spot by name; "At the shift" for a member (the organizer who chose it hands
 * them over there, eight-volunteer run 2026-12-07); else the runner's name.
 */
function pickupFrom(p: StackPlan): string | null {
	if (p.giverKind === 'spot') return p.giverName;
	if (p.giverKind === 'member') return p.giverName ? `${AT_SHIFT}, from ${p.giverName}` : AT_SHIFT;
	return p.giverName ? `From ${p.giverName}` : null;
}
const AT_SHIFT = 'At the shift';
/** Handoff location for a drop-off with no address on People. */
export const NO_ADDRESS = 'No address yet. Ask the volunteer.';

/**
 * Handoff location and Delivery instructions for a place (2026-12-09): the
 * place alone in Handoff location, and People's Drop-off instructions in
 * Delivery instructions when the Sheet log has that column. Without it the
 * note follows the place in Handoff location, as before.
 */
function handoffCells(s: Pick<StackFacts, 'instructionsColumn'>, place: string | null, note: string | null): SheetLogCells {
	if (!filled(note)) return clean({ [HANDOFF_HEADER]: place });
	if (s.instructionsColumn) return clean({ [HANDOFF_HEADER]: place, [DELIVERY_INSTRUCTIONS_HEADER]: note });
	if (!filled(place)) return clean({ [HANDOFF_HEADER]: note });
	const at = place!.trim();
	return clean({ [HANDOFF_HEADER]: `${at}${at.endsWith('.') ? '' : '.'} ${note!.trim()}` });
}

const timeOf = (d: Date | null) => d?.getTime() ?? 0;
/** Newest first by when the collector was set, else when the giver was named (PF30). */
const newestCollector = (a: StackPlan, b: StackPlan) =>
	timeOf(b.collectorSetAt ?? b.assignedAt) - timeOf(a.collectorSetAt ?? a.assignedAt);

function clean(cells: Record<string, string | number | null | undefined>): SheetLogCells {
	const out: SheetLogCells = {};
	for (const [h, v] of Object.entries(cells)) if (v !== null && v !== undefined && String(v).trim() !== '') out[h as SheetLogHeader] = String(v).trim();
	return out;
}

/**
 * A stack's Sheet log cells in the workbook's own words (W3, W8).
 *
 * Before a giver is named (2026-12-09, superseding PF5), a stack whose newest
 * answer (a plan, or an "I need more sheets" ask) is a pickup or a drop-off
 * writes the request at once (`answerCells`), so the organizers see the count
 * in the workbook. A stack of own sheets writes nothing until a report has a
 * count (`ownStackCells`); any other answer writes nothing.
 *
 * Once some plan names a giver other than the person's own sheets (W9):
 * Circulator and Sheets name the stack. Who delivers and Handoff location
 * (with Delivery instructions) come from the newest plan with a giver: Who
 * delivers reads "Volunteer picks up" for a pickup, with the place in Handoff
 * location, else the giver's name. Drop-off/pickup scheduled is never written
 * (2026-12-09). Who collects, Collect at and Petition Keeper come from the
 * latest report when it names a collector (a drop spot with a keeper, or a
 * member at a handover), else from the newest plan that names one (PF6, PF30):
 * "Volunteer drops off" with the place for a drop-off, else the collector's
 * name. Petition Keeper is only ever a drop spot's keeper by display name.
 * Collection scheduled is only a collection day the organizer chose. Signatures reported sums the
 * reports on shifts dated on or after Delivered on, leaving out each count W2
 * skipped (W10), and Reported on is the latest of their dates. Pure.
 */
export function stackCells(s: StackFacts): SheetLogCells | null {
	const cells = requestCells(s);
	// A request not yet delivered that switched to own sheets (2026-12-11): the row keeps its other cells, Who delivers
	// included, so the giver can be told, and reads Sheets 0 with the count asked for in Notes.
	if (!s.deliveredOn && (s.askedNotNeeded ?? 0) > 0 && s.plans.some((p) => p.has === 'have')) {
		return { ...(cells ?? clean({ Circulator: s.name })), Sheets: '0', Notes: `Asked for ${s.askedNotNeeded}, not needed: has sheets` };
	}
	return cells;
}

function ownTimeStackCells(s: StackFacts): SheetLogCells | null {
	const r = s.ownTime;
	if (!r) return null;
	const pickup = r.how === 'pickup';
	const by = r.backBy ? shortWeekdayDateWords(r.backBy) : null;
	const collectAt = r.returnHow === 'pickup' && filled(r.returnWhere) ? [r.returnWhere!.trim(), by && `by ${by}`].filter(Boolean).join(', ') : null;
	const way = r.returnHow === 'bring' ? 'bringing them' : 'pick up';
	const planTrimmed = r.planText?.trim() || '';
	const planPart = planTrimmed ? `Plans to collect: ${planTrimmed}${/[.!?]$/.test(planTrimmed) ? '' : '.'}` : null;
	const notes = [
		'Own time.',
		planPart,
		by ? `Back by ${by} (${way}).` : `No return date given (${way}).`,
		filled(r.anythingElse) ? r.anythingElse!.trim() : null
	]
		.filter(Boolean)
		.join(' ');
	return {
		...clean({
			Circulator: s.name,
			Sheets: s.sheets ?? r.count,
			'Who delivers': pickup ? VOLUNTEER_PICKS_UP : null,
			[COLLECT_AT_HEADER]: collectAt,
			Notes: notes,
			[FOR_SHIFT_HEADER]: s.forShiftColumn ? OWN_TIME_FOR_SHIFT : null
		}),
		...(pickup ? {} : handoffCells(s, r.deliverTo ?? NO_ADDRESS, r.deliveryNote))
	};
}

function requestCells(s: StackFacts): SheetLogCells | null {
	const ownTime = ownTimeStackCells(s);
	if (ownTime) return ownTime;
	const given = s.plans.filter(givesSheets).sort((a, b) => timeOf(b.assignedAt) - timeOf(a.assignedAt));
	const giver = given[0];
	if (!giver) {
		const answered = answerCells(s);
		return answered ? withCollector(s, answered) : (ownStackCells(s) ?? pickupStackCells(s));
	}
	const pickup = giver.has === 'pickup';
	const out: SheetLogCells = {
		...clean({
			Circulator: s.name,
			Sheets: s.sheets ?? given.find((p) => p.sheets !== null)?.sheets,
			'Who delivers': pickup ? VOLUNTEER_PICKS_UP : giver.giverName
		}),
		// A pickup names where, or whom, the volunteer gets the sheets from: a drop spot, or the runner or member (2026-12-07).
		...(pickup ? handoffCells(s, giver.pickupAt ?? pickupFrom(giver), null) : handoffCells(s, giver.deliverTo, giver.deliveryNote))
	};
	return withCollector(s, out);
}

/**
 * A request with no giver named (2026-12-09): the stack's newest answer, when
 * it is a pickup or a drop-off, gives Circulator and Sheets (the stack's
 * count, else the answer's). A pickup adds Who delivers "Volunteer picks up"
 * and the place in Handoff location when one was typed; a drop-off adds
 * Handoff location (and Delivery instructions) and never Who delivers, which
 * the organizer types in the workbook. Never Drop-off/pickup scheduled: the
 * organizer's date there confirms the shift (2026-12-09). Null otherwise.
 */
function answerCells(s: StackFacts): SheetLogCells | null {
	const newest = [...s.plans].sort((a, b) => timeOf(b.answeredAt) - timeOf(a.answeredAt))[0];
	if (!newest || newest.giverKind === 'own' || (newest.has !== 'pickup' && newest.has !== 'dropoff')) return null;
	const pickup = newest.has === 'pickup';
	return {
		...clean({
			Circulator: s.name,
			Sheets: s.sheets ?? newest.sheets ?? s.plans.find((p) => p.sheets !== null)?.sheets,
			'Who delivers': pickup ? VOLUNTEER_PICKS_UP : null
		}),
		...(pickup ? handoffCells(s, newest.pickupAt, null) : handoffCells(s, newest.deliverTo, newest.deliveryNote))
	};
}

const latestReport = (reports: StackReport[]) =>
	[...reports].sort(
		(a, b) =>
			(b.reportDate ?? '').localeCompare(a.reportDate ?? '') ||
			(b.reportAt?.getTime() ?? 0) - (a.reportAt?.getTime() ?? 0) ||
			b.shiftDate.localeCompare(a.shiftDate)
	)[0];

/** Latest report that answered a way back, falling back to any report. */
const latestWayReport = (reports: StackReport[]) => {
	const withWay = reports.filter((r) => r.returnHow !== null);
	return latestReport(withWay.length > 0 ? withWay : reports);
};

/** Pickup location and optional time from a report, for Collect at. */
function pickupCollectAt(r: Pick<StackReport, 'returnWhere' | 'returnWhen'>): string | null {
	const parts = [r.returnWhere, r.returnWhen].filter(filled).map((v) => v!.trim());
	return parts.length > 0 ? parts.join(', ') : null;
}

/** Notes text for a volunteer's pickup request from an after-shift report. */
function pickupNote(reportDate: string | null): string {
	return reportDate ? `Volunteer asked for pickup (${reportDate})` : 'Volunteer asked for pickup';
}

/** Notes text for a volunteer's handover or drop-off answer from an after-shift report (2026-12-12). */
function collectorNote(r: StackReport, earlierPickup: boolean): string | null {
	const date = r.reportDate ? ` (${r.reportDate})` : '';
	let base: string | null = null;
	const handTo = filled(r.handoverName) ? r.handoverName : r.handoverTyped;
	if (r.returnHow === 'handover' && filled(handTo)) {
		base = `Volunteer will hand sheets to ${handTo!.trim()}${date}.`;
	} else if (r.returnHow === 'dropoff' && filled(r.keeperName) && filled(r.returnWhere)) {
		base = `Volunteer will drop off sheets at ${r.returnWhere!.trim()}${date}.`;
	}
	if (!base) return null;
	return earlierPickup ? `${base} Earlier pickup request no longer needed.` : base;
}

/** Adds the collector cells (the latest report's, else the newest plan's) and Collection scheduled to a stack's cells. */
function withCollector(s: StackFacts, out: SheetLogCells): SheetLogCells {
	const latest = latestWayReport(s.reports);
	const byPlan = [...s.plans].sort(newestCollector);
	const fromReport = latest ? reportCollector(latest) : null;
	if (fromReport) {
		Object.assign(out, fromReport);
		if (!filled(out.Notes)) {
			const earlierPickup = s.reports.some((r) => r !== latest && r.returnHow === 'pickup');
			const note = collectorNote(latest!, earlierPickup);
			if (note) out.Notes = note;
		}
	} else if (latest?.returnHow === 'pickup') {
		const named = byPlan.find((p) => filled(p.collectorName));
		const namedCollector = named ? planCollector(named) : null;
		if (namedCollector) {
			Object.assign(out, namedCollector);
		} else {
			const at = pickupCollectAt(latest);
			if (at) out[COLLECT_AT_HEADER] = at;
			if (!filled(out.Notes)) out.Notes = pickupNote(latest.reportDate);
		}
	} else {
		const fromPlan = byPlan.map(planCollector).find((c) => c !== null) ?? null;
		if (fromPlan) {
			Object.assign(out, fromPlan);
		} else {
			const pickup = latestReport(s.reports.filter((r) => r.returnHow === 'pickup'));
			if (pickup) {
				const at = pickupCollectAt(pickup);
				if (at) out[COLLECT_AT_HEADER] = at;
				if (!filled(out.Notes)) out.Notes = pickupNote(pickup.reportDate);
			}
		}
	}
	const due = byPlan.find((p) => filled(p.collectOn));
	if (due) out[COLLECTION_HEADER] = due.collectOn!;
	return out;
}

/** The words a volunteer's own stack's row carries in Notes (2026-12-08). */
export const OWN_SHEETS = 'Own sheets';

/**
 * A stack the volunteer already holds (R2, 2026-12-08): no Sheet log row until
 * a report on one of its bookings has a count above 0. Then the row is claimed
 * with Circulator, Notes "Own sheets", and the collector the latest report names.
 */
function ownStackCells(s: StackFacts): SheetLogCells | null {
	const own = s.plans.some((p) => p.has === 'have' || p.giverKind === 'own');
	const signed = s.reports.filter((r) => (r.signatures ?? 0) > 0);
	if (own && signed.length > 0) {
		const out = clean({ Circulator: s.name, Sheets: s.sheets, Notes: OWN_SHEETS });
		const latest = latestReport(signed);
		const collector = reportCollector(latest);
		if (collector) {
			Object.assign(out, collector);
		} else {
			const pickup = latestReport(signed.filter((r) => r.returnHow === 'pickup'));
			if (pickup) {
				const at = pickupCollectAt(pickup);
				if (at) out[COLLECT_AT_HEADER] = at;
			}
		}
		return out;
	}
	return null;
}

/**
 * A stack with no delivery plan (audit case V-3, 2026-12-12): the newest
 * way-back answer wins for the whole row (matching `withCollector`). A pickup
 * carries Collect at and pickup Notes (with Who collects blank); a handover or
 * drop-off collector carries `reportCollector` cells and plain Notes (adding
 * "Earlier pickup request no longer needed." when an earlier report on the row
 * asked for pickup). When the newest way-back answer names neither a pickup nor
 * a collector, falls back to any surviving pickup report on the row.
 */
function pickupStackCells(s: StackFacts): SheetLogCells | null {
	const latest = latestWayReport(s.reports);
	if (!latest) return null;
	const withForShift = (out: SheetLogCells) => {
		if (s.pickupOnly && s.forShiftColumn && filled(s.forShift)) out[FOR_SHIFT_HEADER] = s.forShift!.trim();
		return out;
	};
	if (latest.returnHow === 'pickup') {
		return withForShift(
			clean({
				Circulator: s.name,
				Sheets: s.sheets,
				[COLLECT_AT_HEADER]: pickupCollectAt(latest),
				Notes: pickupNote(latest.reportDate)
			})
		);
	}
	const collector = reportCollector(latest);
	if (collector) {
		const earlierPickup = s.reports.some((r) => r !== latest && r.returnHow === 'pickup');
		return withForShift(
			clean({
				Circulator: s.name,
				Sheets: s.sheets,
				...collector,
				Notes: collectorNote(latest, earlierPickup)
			})
		);
	}
	const pickup = latestReport(s.reports.filter((r) => r.returnHow === 'pickup'));
	if (pickup) {
		return withForShift(
			clean({
				Circulator: s.name,
				Sheets: s.sheets,
				[COLLECT_AT_HEADER]: pickupCollectAt(pickup),
				Notes: pickupNote(pickup.reportDate)
			})
		);
	}
	return null;
}

/** What the team calls a member: the name, else the part of the email before the @ (as `memberName` in Settings; kept here so the writer imports no app module that books). */
const teamName = (m: { name: string | null; email: string }) => m.name?.trim() || m.email.split('@')[0];

/** A cell as an ISO day: an ISO date as written, or a serial as read. Null for blank or text. */
function isoDay(v: string): string | null {
	const t = v.trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
	if (/^\d+(\.\d+)?$/.test(t)) {
		const d = parseDate(Number(t));
		return d.ok ? d.iso : null;
	}
	return null;
}

/** How the Sheet log names people: members and people by display name, never an email; a drop spot's keeper. */
async function namer(t: Db, orgId: string) {
	const scoped = forOrg(t, orgId);
	// `org` has no org_id, so it is read by its id.
	const [group] = await t
		.select({ zone: schema.org.time_zone, spots: schema.org.drop_spots })
		.from(schema.org)
		.where(eq(schema.org.id, orgId));
	const team = await scoped.select(schema.member);
	const people = new Map<string, string | null>();
	const personName = async (key: string) => {
		if (!people.has(key)) {
			const [p] = await scoped.select(schema.person, eq(schema.person.source_key, key));
			people.set(key, p ? (p.name?.trim() ?? null) : null);
		}
		return people.get(key) ?? null;
	};
	/** A member's email, a person key or a typed name, by display name; never an email. */
	const whoIs = async (who: string | null): Promise<string | null> => {
		if (!filled(who)) return null;
		const text = who!.trim();
		const member = team.find((m) => m.email === text.toLowerCase());
		if (member) return teamName(member);
		if (/^(email|phone|name|trial):/.test(text)) return personName(text);
		return text.includes('@') ? text.split('@')[0] : text;
	};
	const keeperOf = (place: string | null): string | null => {
		if (!filled(place)) return null;
		const spot = (group?.spots ?? []).find((s) => norm(s.name) === norm(place!));
		const keeper = spot?.taker ? team.find((m) => m.email === spot.taker) : undefined;
		return keeper ? teamName(keeper) : null;
	};
	/** A plan's giver by display name: the drop spot, else the runner or member; null for own sheets or none. */
	const giverOf = async (p: typeof schema.sheet_plan.$inferSelect) =>
		!p.giver_kind || p.giver_kind === 'own' ? null : p.giver_kind === 'spot' ? p.giver : await whoIs(p.giver);
	return { zone: group?.zone ?? 'America/New_York', team, personName, whoIs, keeperOf, giverOf };
}

/**
 * Whether a stack is pickup-only: no top-up asks, and either all of its plans
 * have `has` null and no giver, or it has no plans and holds a Sheet log row
 * the app created for a pickup (Circulator written by the app, never Who
 * delivers, Handoff location, or Own sheets).
 */
async function isPickupOnlyStack(
	t: Db,
	orgId: string,
	stack: typeof schema.sheet_stack.$inferSelect,
	asks: (typeof schema.sheet_ask.$inferSelect)[],
	plans: (typeof schema.sheet_plan.$inferSelect)[]
): Promise<boolean> {
	if (asks.length > 0) return false;
	if (plans.length > 0) return plans.every((p) => p.has === null && p.giver_kind === null);
	const logId = stack.sheet_log_id?.trim();
	if (!logId) return false;
	if (!filled(await lastAppValue(t, orgId, SHEET_LOG_TAB, logId, 'Circulator'))) return false;
	if (filled(await lastAppValue(t, orgId, SHEET_LOG_TAB, logId, 'Who delivers'))) return false;
	if (filled(await lastAppValue(t, orgId, SHEET_LOG_TAB, logId, HANDOFF_HEADER))) return false;
	const notes = await lastAppValue(t, orgId, SHEET_LOG_TAB, logId, 'Notes');
	if (notes !== null && same(notes, OWN_SHEETS)) return false;
	return true;
}

/** Reads a stack's facts from the records: its person, plans with their names, its bookings' reports and the known Delivered on. */
export async function stackFacts(t: Db, orgId: string, stack: typeof schema.sheet_stack.$inferSelect): Promise<StackFacts> {
	const scoped = forOrg(t, orgId);
	const { zone, team, personName, whoIs, keeperOf, giverOf } = await namer(t, orgId);

	const sp = schema.sheet_plan;
	const rows = await scoped.select(sp, eq(sp.stack_id, stack.id));
	const ch = schema.change;
	const lines = rows.length
		? await scoped.select(ch, and(eq(ch.table_name, 'sheet_plan'), inArray(ch.record_key, rows.map((p) => p.id))))
		: [];
	const collectorSetAt = (id: string) =>
		lines
			.filter((l) => l.record_key === id && JSON.stringify(l.before?.collector ?? null) !== JSON.stringify(l.after?.collector ?? null))
			.map((l) => l.at)
			.sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
	// A drop-off with no address given goes to the address on People, with its drop-off note, so a
	// runner who reads only the Sheet log knows where to go (six-volunteer run, 2026-12-07).
	const [who] = await scoped.select(schema.person, eq(schema.person.source_key, stack.person_key));
	const home = who ? [who.home_address, who.unit].filter(filled).map((v) => v!.trim()).join(', ') || null : null;
	const note = who?.drop_off_instructions?.trim() || null;
	// No address on People: say so, so the runner asks first (eight-volunteer run, 2026-12-07).
	// The place alone; the drop-off note goes to Delivery instructions, or after the place (2026-12-09).
	const homeForDrop = home ?? NO_ADDRESS;
	const plans: StackPlan[] = [];
	for (const p of rows) {
		const typedNote = p.delivery_instructions?.trim() || null;
		plans.push({
			has: p.has,
			sheets: p.sheets,
			giverKind: p.giver_kind,
			giverName: await giverOf(p),
			assignedAt: p.assigned_at,
			deliverTo: p.deliver_to ?? (p.has === 'dropoff' ? homeForDrop : null),
			deliveryNote: p.has === 'dropoff' ? (typedNote ?? (!p.deliver_to ? note : null)) : null,
			pickupAt: p.pickup_at,
			collectorName: await whoIs(p.collector),
			collectorSetAt: collectorSetAt(p.id),
			collectOn: p.collect_on,
			returnHow: p.return_how,
			returnWhere: p.return_where,
			keeperName: p.return_how === 'dropoff' ? keeperOf(p.return_where) : null,
			answeredAt: p.answered_at
		});
	}

	// An own-time request stands alone on its own stack and writes "No shift" in For shift.
	const sa = schema.sheet_ask;
	const asks = await scoped.select(sa, eq(sa.stack_id, stack.id));
	let forShift: string | null = null;
	let ownTime: OwnTimeRequest | null = null;
	if (asks.length > 0) {
		const a = asks[0];
		if (a.return_how) {
			forShift = OWN_TIME_FOR_SHIFT;
			ownTime = {
				count: a.count,
				how: a.how,
				deliverTo: a.how === 'dropoff' ? (a.deliver_to?.trim() || null) : null,
				deliveryNote: a.how === 'dropoff' ? (a.delivery_instructions?.trim() || null) : null,
				planText: a.plan_text?.trim() || null,
				returnHow: a.return_how,
				returnWhere: a.return_how === 'pickup' ? (a.return_where?.trim() || null) : null,
				backBy: a.back_by,
				anythingElse: a.anything_else?.trim() || null
			};
		}
	}

	const pickupOnly = await isPickupOnlyStack(t, orgId, stack, asks, rows);

	const sr = schema.shift_report;
	// The stack's bookings: each plan's, and each booking whose Stack ID names the stack's row (a report linked to
	// the person's open stack, 2026-12-09, or an ID typed in the workbook).
	const linked = stack.sheet_log_id?.trim()
		? (await scoped.select(schema.booking, eq(schema.booking.stack_sheet_id, stack.sheet_log_id.trim()))).map((b) => b.source_key)
		: [];
	const keys = [...new Set([...rows.map((p) => p.booking_key), ...linked])];
	const found = keys.length ? await scoped.select(sr, inArray(sr.booking_key, keys)) : [];
	const reports: StackReport[] = [];
	for (const r of found) {
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, r.shift_key));
		const at = r.finished_at ?? r.started_at;
		const member = r.return_how === 'handover' && r.return_who_key ? team.find((m) => m.id === r.return_who_key) : undefined;
		reports.push({
			bookingKey: r.booking_key,
			shiftDate: shift?.date ?? '',
			signatures: r.signatures,
			reportDate: at ? todayIn(zone, at) : null,
			reportAt: at ?? null,
			w2Skipped: r.w2_skipped,
			returnHow: r.return_how,
			returnWhere: r.return_where,
			returnWhen: r.return_when,
			keeperName: r.return_how === 'dropoff' ? keeperOf(r.return_where) : null,
			handoverName: member ? teamName(member) : null,
			handoverTyped: r.return_how === 'handover' && !member ? r.return_where?.trim() || null : null
		});
	}
	if (pickupOnly && !forShift) {
		const pickupKeys = new Set(reports.filter((r) => r.returnHow === 'pickup').map((r) => r.bookingKey));
		const ownerKey =
			rows.find((p) => pickupKeys.has(p.booking_key))?.booking_key ??
			latestReport(reports.filter((r) => r.returnHow === 'pickup'))?.bookingKey ??
			rows[0]?.booking_key ??
			latestWayReport(reports)?.bookingKey;
		if (ownerKey) {
			const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, ownerKey));
			forShift = b ? rowIdOf(b) : null;
		}
	}

	const deliveredOn = stack.sheet_log_id ? isoDay(await knownCell(t, orgId, SHEET_LOG_TAB, stack.sheet_log_id, 'Delivered on')) : null;
	let askedNotNeeded: number | null = null;
	if (stack.sheet_log_id && !deliveredOn && asks.length === 0 && rows.length > 0) {
		const bookingRows = await scoped.select(
			schema.booking,
			inArray(schema.booking.source_key, rows.map((p) => p.booking_key))
		);
		const liveKeys = new Set(bookingRows.filter((b) => HOLDS_SPOT.includes(b.state)).map((b) => b.source_key));
		const livePlans = rows.filter((p) => liveKeys.has(p.booking_key));
		const anyLiveNeed = livePlans.some((p) => p.has === 'pickup' || p.has === 'dropoff');
		const anyHave = (livePlans.length > 0 ? livePlans : rows).some((p) => p.has === 'have');
		if (!anyLiveNeed && anyHave) {
			const switched = lines
				.filter(
					(l) =>
						!l.undone_at &&
						l.after?.has === 'have' &&
						(l.before?.has === 'pickup' || l.before?.has === 'dropoff') &&
						typeof l.before?.sheets === 'number' &&
						l.before.sheets > 0
				)
				.sort((a, b) => b.at.getTime() - a.at.getTime())[0];
			if (switched) {
				askedNotNeeded = switched.before!.sheets as number;
			} else {
				const noteMatch = /^Asked for (\d+), not needed: has sheets$/.exec(
					await knownCell(t, orgId, SHEET_LOG_TAB, stack.sheet_log_id, 'Notes')
				);
				if (noteMatch) {
					askedNotNeeded = Number(noteMatch[1]);
				} else {
					const lastSheets = await lastAppValue(t, orgId, SHEET_LOG_TAB, stack.sheet_log_id, 'Sheets');
					if (lastSheets && /^\d+$/.test(lastSheets.trim()) && Number(lastSheets.trim()) > 0) {
						askedNotNeeded = Number(lastSheets.trim());
					}
				}
			}
		}
	}
	const instructionsColumn = await sheetLogHas(t, orgId, DELIVERY_INSTRUCTIONS_HEADER);
	const forShiftColumn = await sheetLogHas(t, orgId, FOR_SHIFT_HEADER);
	return { name: (await personName(stack.person_key)) ?? '', sheets: stack.sheets, plans, reports, deliveredOn, instructionsColumn, forShift, forShiftColumn, askedNotNeeded, pickupOnly, ownTime };
}

/** Whether the group's latest good read found a header on the Sheet log, under its name or an old one. */
export async function sheetLogHas(t: Db, orgId: string, header: string): Promise<boolean> {
	const run = await latestGoodRun(t, orgId);
	const columns = run?.columns?.[SHEET_LOG_TAB];
	return !!columns && columnOf(columns, header, SHEET_LOG_TAB) !== undefined;
}

/** Whether any non-computed cell of a Sheet log row holds words the app did not write. */
async function hasTypedCell(t: Db, orgId: string, sheetId: string): Promise<boolean> {
	const computed = new Set<string>(COMPUTED.sheetLog ?? []);
	const headers = [...TABS.sheetLog.headers, ...TABS.sheetLog.optional].filter((h) => !computed.has(h));
	const known = await knownCells(t, orgId, SHEET_LOG_TAB, sheetId, headers);
	for (const h of headers) {
		const v = known[h] ?? '';
		if (!filled(v)) continue;
		const last = await lastAppValue(t, orgId, SHEET_LOG_TAB, sheetId, h);
		if (last === null || !same(v, last)) return true;
	}
	return false;
}

/**
 * Clears app-written Shifts Stack ID cells for a pickup-only stack whose Sheet
 * log row was just cleared and released, then closes the stack (keeping its
 * plan and stack row so Undo of the original pickup report still works).
 */
async function releasePickupStack(t: Db, orgId: string, stackId: string, releasedSheetId: string): Promise<boolean> {
	const scoped = forOrg(t, orgId);
	const plans = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stackId));
	const linked = await scoped.select(schema.booking, eq(schema.booking.stack_sheet_id, releasedSheetId));
	const keys = new Set([...plans.map((p) => p.booking_key), ...linked.map((b) => b.source_key)]);
	let shiftsQueued = false;
	for (const key of keys) {
		if (await clearStackId(t, orgId, key, releasedSheetId)) shiftsQueued = true;
	}
	await scoped.update(
		schema.sheet_stack,
		{ closed_at: new Date() },
		and(eq(schema.sheet_stack.id, stackId), isNull(schema.sheet_stack.closed_at))
	);
	return shiftsQueued;
}

/**
 * Writes a stack's Sheet log cells from the records (W3): reads its facts,
 * works out `stackCells`, and queues them through `queueSheetLog` with every
 * guard. A cell the app wrote that is no longer planned goes back to blank
 * through `clear`, so an Undo or a changed plan writes the earlier value or a
 * blank (W11); a stack whose giver was dropped goes back to the request's
 * own cells (2026-12-09), and a Who delivers the app wrote is cleared, never
 * one typed in the workbook. Null when there is nothing to write. In the caller's transaction; the caller
 * drains after it commits.
 */
export async function syncStack(
	t: Db,
	orgId: string,
	stackId: string
): Promise<(Awaited<ReturnType<typeof queueSheetLog>> & { shiftsQueued?: boolean }) | null> {
	const st = schema.sheet_stack;
	const scoped = forOrg(t, orgId);
	const [stack] = await scoped.select(st, eq(st.id, stackId));
	if (!stack) throw new Error('no such stack');
	const facts = await stackFacts(t, orgId, stack);
	const rawCells = stackCells(facts);
	// A delivered stack whose volunteer later switched to own sheets must keep its delivered Sheet log row untouched.
	if (!rawCells && facts.deliveredOn && facts.plans.some((p) => p.has === 'have')) return null;
	// A row created only for a pickup request is never cleared once anyone typed into it.
	if (!rawCells && facts.pickupOnly && stack.sheet_log_id && (await hasTypedCell(t, orgId, stack.sheet_log_id))) {
		return { sheetId: stack.sheet_log_id, queued: [], skipped: [{ header: null, why: 'typed-by-hand' }] };
	}
	const cells: SheetLogCells = { ...(rawCells ?? {}) };
	let clear = false;
	if (stack.sheet_log_id) {
		for (const h of SHEET_LOG_WRITES) {
			if (PRESS_ONLY.has(h) || h in cells) continue;
			if (filled(await lastAppValue(t, orgId, SHEET_LOG_TAB, stack.sheet_log_id, h))) {
				cells[h] = '';
				clear = true;
			}
		}
	}
	if (Object.keys(cells).length === 0) return null;
	const allowBlankSheets = facts.pickupOnly || rawCells?.Notes === OWN_SHEETS;
	const out = await queueSheetLog(t, orgId, stackId, cells, {
		...(clear ? { clear } : {}),
		...(allowBlankSheets ? { allowBlankSheets: true } : {})
	});
	// Once linked, each booking of the stack carries the row's ID in Shifts Stack ID (R1, 2026-12-08); a booking
	// that no longer holds its spot keeps the ID it had (`queuePlanCells`, 2026-12-10). When the app clears and
	// lets go of a row it created for a pickup, clear its app-written Shifts Stack IDs and close the stack. When
	// another shift on the pickup-only stack still asks for pickup, release only shifts whose report no longer asks.
	let shiftsQueued = false;
	if (out.sheetId) {
		const [after] = await scoped.select(st, eq(st.id, stackId));
		if (clear && !rawCells && facts.pickupOnly && after && !after.sheet_log_id) {
			if (await releasePickupStack(t, orgId, stackId, out.sheetId)) shiftsQueued = true;
		} else {
			const plans = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stackId));
			if (facts.pickupOnly && after?.sheet_log_id && !after.closed_at) {
				const keepsRow = (r: StackReport) => r.returnHow === 'pickup' || reportCollector(r) !== null;
				const keepingBookings = new Set(facts.reports.filter(keepsRow).map((r) => r.bookingKey));
				if (keepingBookings.size > 0) {
					const reportByKey = new Map(facts.reports.map((r) => [r.bookingKey, r]));
					// Release only bookings whose report is gone (undone) or answered a way back that neither asks for
					// pickup nor names a collector; a booking with no way-back answer yet stays linked (2026-12-09).
					const released = (key: string) => {
						const rep = reportByKey.get(key);
						return !rep || (rep.returnHow !== null && !keepsRow(rep));
					};
					const linked = await scoped.select(schema.booking, eq(schema.booking.stack_sheet_id, after.sheet_log_id));
					const allKeys = new Set([...plans.map((p) => p.booking_key), ...linked.map((b) => b.source_key)]);
					for (const key of allKeys) {
						if (released(key) && (await clearStackId(t, orgId, key, after.sheet_log_id))) {
							shiftsQueued = true;
						}
					}
					for (const p of plans) {
						if (!released(p.booking_key) && (await queuePlanCells(t, orgId, p.booking_key)).length > 0) {
							shiftsQueued = true;
						}
					}
				} else {
					for (const p of plans) {
						if ((await queuePlanCells(t, orgId, p.booking_key)).length > 0) shiftsQueued = true;
					}
				}
			} else {
				for (const p of plans) {
					if ((await queuePlanCells(t, orgId, p.booking_key)).length > 0) shiftsQueued = true;
				}
			}
		}
	}
	return shiftsQueued ? { ...out, shiftsQueued } : out;
}

/**
 * After a good synced read: writes each stack that waits for an open row
 * (`stacksWaitingForRow`), one transaction each under the group's lock, so the
 * writes go out once Dom stamps more rows. Answers how many took a row.
 */
export async function syncWaitingStacks(db: Db, orgId: string): Promise<number> {
	let took = 0;
	for (const s of await stacksWaitingForRow(db, orgId)) {
		// One stack that throws must not stop the rest; the log names it, never its cells.
		try {
			const r = await inGroup(db, orgId, (t) => syncStack(t, orgId, s.id));
			if (r?.sheetId) took++;
		} catch (error) {
			console.error(`sheet log stack not written: group ${orgId}, stack ${s.id}, ${error instanceof Error ? error.name : 'error'}`);
		}
	}
	return took;
}

/**
 * Repairs dropped links on a synced read (2026-12-09): each open stack whose
 * link was dropped (its row deleted, or retyped for someone else) is mended
 * without anyone pressing "Link again". A stack still wanted (a plan on a
 * booking that holds its spot, or an open "I need more sheets" ask) is linked
 * again: `syncStack` claims or adds a row and writes its cells, and each
 * booking's Stack ID is written again. A stack no longer wanted is closed,
 * untracked (PF8), and nothing comes back. Answers how many were linked and
 * closed; one stack that throws never stops the rest.
 */
export async function repairDroppedStacks(db: Db, orgId: string, at: Date): Promise<{ linked: number; closed: number }> {
	const out = { linked: 0, closed: 0 };
	if (!(await synced(db, orgId))) return out;
	const st = schema.sheet_stack;
	const dropped = await forOrg(db, orgId).select(st, and(isNotNull(st.unlinked_at), isNull(st.closed_at)));
	for (const s of dropped) {
		try {
			await inGroup(db, orgId, async (t) => {
				const scoped = forOrg(t, orgId);
				const plans = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, s.id));
				const keys = plans.map((p) => p.booking_key);
				const bookings = keys.length > 0 ? await scoped.select(schema.booking, inArray(schema.booking.source_key, keys)) : [];
				const live = bookings.filter((b) => schema.HOLDS_SPOT.includes(b.state));
				const asks = await scoped.select(schema.sheet_ask, and(eq(schema.sheet_ask.stack_id, s.id), isNull(schema.sheet_ask.closed_at)));
				// Bookings a report linked to the stack's last row (no plan, `stack_sheet_id`) belong to it too, while they
				// hold their spot: a cancelled row only names the stack it had, and never keeps it open (2026-12-10).
				const oldId = await lastRowOf(t, orgId, s.id);
				const reported = oldId
					? (await scoped.select(schema.booking, and(eq(schema.booking.person_key, s.person_key), eq(schema.booking.stack_sheet_id, oldId)))).filter(
							(b) => !keys.includes(b.source_key) && schema.HOLDS_SPOT.includes(b.state)
						)
					: [];
				if (live.length === 0 && asks.length === 0 && reported.length === 0) {
					await scoped.update(st, { closed_at: at }, eq(st.id, s.id));
					out.closed++;
					return;
				}
				await scoped.update(st, { unlinked_at: null }, eq(st.id, s.id));
				await syncStack(t, orgId, s.id);
				for (const b of live) await queuePlanCells(t, orgId, b.source_key);
				const [now] = await scoped.select(st, eq(st.id, s.id));
				if (oldId && now?.sheet_log_id) for (const b of reported) await repointStackId(t, orgId, b.source_key, oldId, now.sheet_log_id);
				out.linked++;
			});
		} catch (error) {
			console.error(`sheet log stack not repaired: group ${orgId}, stack ${s.id}, ${error instanceof Error ? error.name : 'error'}`);
		}
	}
	return out;
}

/** The Sheet log row a stack last wrote to, from the write log; null when it never wrote one. */
async function lastRowOf(t: Db, orgId: string, stackId: string): Promise<string | null> {
	const sw = schema.sheet_write;
	const rows = await forOrg(t, orgId).select(sw, and(eq(sw.tab, SHEET_LOG_TAB), eq(sw.record_key, `stack:${stackId}`)));
	return rows.sort((a, b) => b.created_at.getTime() - a.created_at.getTime())[0]?.sheet_id ?? null;
}

// ---- The link check on a synced read (W5, PF3, PF8) ----

/**
 * The Sheet log rows with a write the read that began at `since` cannot show:
 * not landed, or landed after it began (the `reapplyPending` rule). Held and
 * given-up writes do not count.
 */
export async function sheetLogRowsInFlight(t: Db, orgId: string, since: Date): Promise<Set<string>> {
	const sw = schema.sheet_write;
	const rows = await forOrg(t, orgId).select(
		sw,
		and(eq(sw.tab, SHEET_LOG_TAB), isNull(sw.held_at), isNull(sw.given_up_at), or(isNull(sw.written_at), gte(sw.written_at, since)))
	);
	return new Set(rows.map((w) => w.sheet_id));
}

/**
 * In a good synced read's transaction, after the rows are stored: each linked,
 * open stack whose row is gone, or whose Circulator no longer names the stack's
 * person (under the reader's `norm`), loses its link (`releaseLink`), and nothing
 * more is written for it until "Link again". A stack whose row has a write the
 * read cannot show yet is left alone, so a claim racing the read keeps its link
 * (PF3). A stack whose row shows Collected on is closed,
 * untracked (PF8), so the person's next booking starts a new stack. Answers the
 * stacks let go.
 */
export async function checkStackLinks(t: Db, orgId: string, at: Date): Promise<string[]> {
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return [];
	const scoped = forOrg(t, orgId);
	const st = schema.sheet_stack;
	const linked = await scoped.select(st, and(isNotNull(st.sheet_log_id), isNull(st.closed_at)));
	if (linked.length === 0) return [];
	const flying = await sheetLogRowsInFlight(t, orgId, at);
	const sr = schema.sheet_request;
	const requests = await scoped.select(sr, isNotNull(sr.sheet_id));
	const released: string[] = [];
	for (const s of linked) {
		const sheetId = s.sheet_log_id!;
		if (flying.has(sheetId)) continue;
		const [person] = await scoped.select(schema.person, eq(schema.person.source_key, s.person_key));
		const name = person?.name ?? '';
		const mine = requests.find((r) => r.sheet_id === sheetId && r.person_key === s.person_key && names(r.volunteer, name));
		if (!mine) {
			await releaseLink(t, orgId, sheetId, at);
			released.push(s.id);
			continue;
		}
		if (await finished(t, orgId, mine.source_key)) {
			await scoped.update(st, { closed_at: at }, eq(st.id, s.id));
			await scoped.update(schema.sheet_ask, { closed_at: at }, and(eq(schema.sheet_ask.stack_id, s.id), isNull(schema.sheet_ask.closed_at)));
		}
	}
	return released;
}

// ---- The workbook's giver and collector (S14, W11) ----

/**
 * Each person's open Sheet log row, as read: the row their open linked stack
 * holds, else their newest row with no Collected on.
 */
/** Rows a caller already read (the Pipeline reads each table once), so these helpers need not read them again. */
export type SheetLogRead = {
	requests: (typeof schema.sheet_request.$inferSelect)[];
	handoffs: (typeof schema.handoff.$inferSelect)[];
	stacks: (typeof schema.sheet_stack.$inferSelect)[];
	plans: (typeof schema.sheet_plan.$inferSelect)[];
	bookings: (typeof schema.booking.$inferSelect)[];
};

async function openRows(db: Db, orgId: string, pre?: SheetLogRead): Promise<Map<string, typeof schema.sheet_request.$inferSelect>> {
	const scoped = forOrg(db, orgId);
	const requests = [...(pre ? pre.requests : await scoped.select(schema.sheet_request))].sort((a, b) => b.source_row - a.source_row);
	const done = new Set((pre ? pre.handoffs : await scoped.select(schema.handoff)).map((h) => h.source_key));
	const st = schema.sheet_stack;
	const allStacks = pre ? pre.stacks : await scoped.select(st);
	const askStackIds = new Set((await scoped.select(schema.sheet_ask)).map((a) => a.stack_id).filter((id): id is string => !!id));
	const askSheetIds = new Set(allStacks.filter((s) => askStackIds.has(s.id) && s.sheet_log_id).map((s) => s.sheet_log_id!));
	const stacks = allStacks.filter((s) => s.sheet_log_id !== null && s.closed_at === null && !askStackIds.has(s.id));
	const out = new Map<string, typeof schema.sheet_request.$inferSelect>();
	for (const s of stacks) {
		const r = requests.find((q) => q.sheet_id === s.sheet_log_id && q.person_key === s.person_key);
		if (r && !out.has(s.person_key)) out.set(s.person_key, r);
	}
	for (const r of requests) {
		if (r.sheet_id && askSheetIds.has(r.sheet_id)) continue;
		if (out.has(r.person_key) || done.has(`${r.source_key}:back`) || done.has(`${r.source_key}:keeper`)) continue;
		out.set(r.person_key, r);
	}
	return out;
}

/** The stacks that hold a Sheet log row and have a plan that names a giver, by row ID. */
async function assignedRows(db: Db, orgId: string, pre?: SheetLogRead): Promise<Set<string>> {
	const scoped = forOrg(db, orgId);
	const st = schema.sheet_stack;
	const sp = schema.sheet_plan;
	const stacks = pre ? pre.stacks.filter((s) => s.sheet_log_id !== null) : await scoped.select(st, isNotNull(st.sheet_log_id));
	const plans = pre ? pre.plans.filter((p) => p.assigned_at !== null && p.stack_id !== null) : await scoped.select(sp, and(isNotNull(sp.assigned_at), isNotNull(sp.stack_id)));
	const given = new Set(plans.filter((p) => p.giver_kind && p.giver_kind !== 'own').map((p) => p.stack_id));
	return new Set(stacks.filter((s) => given.has(s.id)).map((s) => s.sheet_log_id!));
}

/**
 * The giver the workbook names for each booking (S14): Who delivers on the
 * person's open Sheet log row. A Who
 * delivers still holding the app's last value for a row whose stack has no plan
 * naming a giver is not a giver (W11): a reverse still waiting to go out does
 * not put the person back at stop 3.
 */
export async function workbookGivers(db: Db, orgId: string, pre?: SheetLogRead): Promise<Map<string, string>> {
	const rows = await openRows(db, orgId, pre);
	const typed = [...rows.values()].some((r) => filled(r.who_delivers));
	const assigned = typed ? await assignedRows(db, orgId, pre) : new Set<string>();
	// One read for every row's last app value, not one per row (the page-speed item of the final review).
	const lastWritten = typed ? await lastAppValues(db, orgId, SHEET_LOG_TAB, 'Who delivers') : new Map<string, string>();
	const fromRow = new Map<string, string>();
	for (const [personKey, r] of rows) {
		if (!filled(r.who_delivers)) continue;
		if (r.sheet_id && !assigned.has(r.sheet_id)) {
			const last = lastWritten.get(r.sheet_id) ?? null;
			if (last !== null && same(r.who_delivers, last)) continue;
		}
		fromRow.set(personKey, r.who_delivers!.trim());
	}
	const out = new Map<string, string>();
	for (const b of pre ? pre.bookings : await forOrg(db, orgId).select(schema.booking)) {
		// Only the Sheet log names a giver.
		const giver = fromRow.get(b.person_key) ?? null;
		if (giver) out.set(b.source_key, giver);
	}
	return out;
}

/** The collector the workbook names for each person: Who collects on their open Sheet log row. */
export async function workbookCollectors(db: Db, orgId: string, pre?: SheetLogRead): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	for (const [personKey, r] of await openRows(db, orgId, pre)) if (filled(r.who_picks_up)) out.set(personKey, r.who_picks_up!.trim());
	return out;
}

const DATE_HEADERS = new Set<string>([COLLECTION_HEADER]);

/**
 * The Sheet log cells of each linked stack that hold other words than the
 * app's last value (W3, S14): "The Sheet log has other words for Rowan's
 * stack: Who delivers reads Morgan, the app planned Alex." A date read as a
 * serial shows as its ISO day. Circulator is the link check's, and the "on"
 * columns are never planned, so neither is listed.
 */
export async function sheetLogDiffers(
	db: Db,
	orgId: string,
	only: { personKey?: string; headers?: readonly SheetLogHeader[] } = {}
): Promise<{ stackId: string; personKey: string; header: SheetLogHeader; app: string; workbook: string }[]> {
	const st = schema.sheet_stack;
	const where = only.personKey ? and(isNotNull(st.sheet_log_id), eq(st.person_key, only.personKey)) : isNotNull(st.sheet_log_id);
	const stacks = (await forOrg(db, orgId).select(st, where)).sort((a, b) => a.opened_at.getTime() - b.opened_at.getTime());
	const headers = SHEET_LOG_WRITES.filter(
		(h) => h !== 'Circulator' && !PRESS_ONLY.has(h) && (only.headers ? only.headers.includes(h) : h !== 'Sheets')
	);
	const out: { stackId: string; personKey: string; header: SheetLogHeader; app: string; workbook: string }[] = [];
	for (const s of stacks) {
		const known = await knownCells(db, orgId, SHEET_LOG_TAB, s.sheet_log_id!, headers);
		for (const header of headers) {
			const workbook = known[header] ?? '';
			if (!filled(workbook)) continue;
			const app = await lastAppValue(db, orgId, SHEET_LOG_TAB, s.sheet_log_id!, header);
			if (app === null || same(workbook, app)) continue;
			const shown = DATE_HEADERS.has(header) ? (isoDay(workbook) ?? workbook.trim()) : workbook.trim();
			out.push({ stackId: s.id, personKey: s.person_key, header, app, workbook: shown });
		}
	}
	return out;
}

// ---- Keeping the Sheet log honest after edits, cancels and Undo (W5, W11, W12) ----

/** The skips that leave Dennis's words on the Sheet log: a cell typed by hand, a frozen one, Circulator or Sheets once delivered. */
const KEPT: readonly SheetLogSkip['why'][] = ['typed-by-hand', 'frozen', 'on-filled'];
const keptAny = (r: Awaited<ReturnType<typeof queueSheetLog>> | null) => !!r?.skipped.some((s) => KEPT.includes(s.why));

/** The flash of an Undo whose reverse the guards refused (W11). */
export const KEPT_WORDS = "Undone. The Sheet log kept Dennis's words.";
/** Refusal for booking or person Undo in a synced group (W-10, W-23). */
export const SYNCED_UNDO_REFUSED = 'Change bookings and people in the workbook instead.';
const SYNCED_REFUSED_TABLES = new Set(['booking', 'person']);

export type SheetLogResult = { ok: true; words: string; change: string; queued: boolean } | { ok: false; why: string };

const NOT_SYNCED = 'Change it in the workbook.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether the group writes its workbook. `org` has no org_id, so it is read by its id. */
async function synced(t: Db, orgId: string): Promise<boolean> {
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	return !!group && writesWorkbook(group.mode);
}

async function firstNameOf(t: Db, orgId: string, personKey: string): Promise<string> {
	const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, personKey));
	return firstOf(p?.name) || 'Someone';
}

/**
 * "Link again" (W5): an organizer clears a dropped link's `unlinked_at` and the
 * stack is written again through `syncStack`, which links the person's open
 * row or claims the lowest open one, with every guard. One history line, with
 * Undo, holds the stack as it was and as it became (the link itself is system
 * state, PF10). The caller drains after it commits.
 */
export async function linkAgain(db: Db, orgId: string, by: string, stackId: string): Promise<SheetLogResult> {
	return inGroup(db, orgId, async (t): Promise<SheetLogResult> => {
		if (!(await synced(t, orgId))) return { ok: false, why: NOT_SYNCED };
		const scoped = forOrg(t, orgId);
		const st = schema.sheet_stack;
		// A stack id is a uuid; anything else posted names no stack.
		const [before] = UUID.test(stackId) ? await scoped.select(st, eq(st.id, stackId)) : [];
		if (!before) return { ok: false, why: 'That stack is not on the record.' };
		if (!before.unlinked_at) return { ok: false, why: 'That stack is linked already.' };
		await scoped.update(st, { unlinked_at: null }, eq(st.id, stackId));
		const r = await syncStack(t, orgId, stackId);
		const words = `Linked ${await firstNameOf(t, orgId, before.person_key)}'s stack on the Sheet log again.`;
		// Only the field the press set: the link the read, the drain or `syncStack` sets later never blocks its Undo (PF10).
		const change = await logChange(t, orgId, {
			by,
			words,
			table: 'sheet_stack',
			key: stackId,
			before: { unlinked_at: before.unlinked_at },
			after: { unlinked_at: null }
		});
		return { ok: true, words, change, queued: (r?.queued.length ?? 0) > 0 };
	});
}

/**
 * The keys of a cancelled or moved booking's stack (W12). The booking's plan
 * leaves the stack, tracked with Undo. With `clear`, the stack is written again
 * with nothing planned for that booking (`syncStack`), so the app's cells for it
 * go back to the other plans' values or to blank, guarded: a cell Dennis typed
 * or a frozen one stays.
 */
async function leaveStack(db: Db, orgId: string, by: string, bookingKey: string, clear: boolean): Promise<SheetLogResult> {
	return inGroup(db, orgId, async (t): Promise<SheetLogResult> => {
		if (!(await synced(t, orgId))) return { ok: false, why: NOT_SYNCED };
		const [plan] = await forOrg(t, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookingKey));
		if (!plan?.stack_id) return { ok: false, why: 'That stack is not planned on the Sheet log any more.' };
		const first = await firstNameOf(t, orgId, plan.person_key);
		const said = clear ? `Cleared the app's cells for ${first}'s stack on the Sheet log.` : `Kept ${first}'s stack on the Sheet log as it is.`;
		const done = await updateTracked(t, orgId, { by, words: said }, 'sheet_plan', plan.id, { stack_id: null });
		const r = clear ? await syncStack(t, orgId, plan.stack_id) : null;
		// Only a cell typed by hand is Dennis's words; a frozen cell still holds the app's own value.
		const words = r?.skipped.some((s) => s.why === 'typed-by-hand') ? `${said} The Sheet log kept Dennis's words.` : said;
		return { ok: true, words, change: done!.change, queued: (r?.queued.length ?? 0) > 0 };
	});
}

/** "Clear the app's cells" (W12): the plan leaves the stack and the app's cells for it are cleared, guarded. */
export const clearStackCells = (db: Db, orgId: string, by: string, bookingKey: string) => leaveStack(db, orgId, by, bookingKey, true);

/** "Keep it" (W12): the plan leaves the stack and the Sheet log row stays as it is. */
export const keepStack = (db: Db, orgId: string, by: string, bookingKey: string) => leaveStack(db, orgId, by, bookingKey, false);

/** The stacks a set of history lines touched: by a stack line, a plan line (either side), or a report line's booking. */
async function stacksOf(t: Db, orgId: string, lines: ChangeRow[]): Promise<string[]> {
	const ids = new Set<string>();
	const add = (v: unknown) => {
		if (typeof v === 'string' && v) ids.add(v);
	};
	const bookings = new Set<string>();
	for (const l of lines) {
		if (l.table_name === 'sheet_stack') add(l.record_key);
		else if (l.table_name === 'sheet_plan' || l.table_name === 'sheet_ask') {
			add(l.before?.stack_id);
			add(l.after?.stack_id);
		} else if (l.table_name === 'shift_report') {
			for (const row of [l.before, l.after]) if (typeof row?.booking_key === 'string') bookings.add(row.booking_key);
		}
	}
	if (bookings.size > 0) {
		const scoped = forOrg(t, orgId);
		const keys = [...bookings];
		const [plans, bookingRows] = await Promise.all([
			scoped.select(schema.sheet_plan, inArray(schema.sheet_plan.booking_key, keys)),
			scoped.select(schema.booking, inArray(schema.booking.source_key, keys))
		]);
		for (const p of plans) add(p.stack_id);
		const sheetIds = bookingRows.map((b) => (b.stack_sheet_id ?? '').trim()).filter((id) => id !== '');
		if (sheetIds.length > 0) {
			const st = schema.sheet_stack;
			for (const s of await scoped.select(st, and(inArray(st.sheet_log_id, sheetIds), isNull(st.closed_at), isNull(st.unlinked_at)))) add(s.id);
		}
	}
	return [...ids];
}

/**
 * The stacks of the reports a line's batch names, read before the Undo: a
 * finished report's line holds only its id and finish time (Task 9), and the
 * Undo removes the report, so its booking is read while the report is there.
 */
async function reportStacks(db: Db, orgId: string, changeId: string): Promise<string[]> {
	if (!UUID.test(changeId)) return [];
	const scoped = forOrg(db, orgId);
	const ch = schema.change;
	const [line] = await scoped.select(ch, eq(ch.id, changeId));
	if (!line) return [];
	const lines = line.batch ? await scoped.select(ch, eq(ch.batch, line.batch)) : [line];
	const ids = lines.filter((l) => l.table_name === 'shift_report' && !l.undoes).map((l) => l.record_key).filter((k) => UUID.test(k));
	if (ids.length === 0) return [];
	const reports = await scoped.select(schema.shift_report, inArray(schema.shift_report.id, ids));
	if (reports.length === 0) return [];
	const bookingKeys = reports.map((r) => r.booking_key);
	const [plans, bookings] = await Promise.all([
		scoped.select(schema.sheet_plan, inArray(schema.sheet_plan.booking_key, bookingKeys)),
		scoped.select(schema.booking, inArray(schema.booking.source_key, bookingKeys))
	]);
	const stackIds = new Set(plans.map((p) => p.stack_id).filter((s): s is string => !!s));
	const sheetIds = bookings.map((b) => (b.stack_sheet_id ?? '').trim()).filter((id) => id !== '');
	if (sheetIds.length > 0) {
		const st = schema.sheet_stack;
		for (const s of await scoped.select(st, and(inArray(st.sheet_log_id, sheetIds), isNull(st.closed_at), isNull(st.unlinked_at)))) {
			stackIds.add(s.id);
		}
	}
	return [...stackIds];
}

type LinkedBefore = {
	stack: typeof schema.sheet_stack.$inferSelect;
	pickupOnly: boolean;
	bookingKeys: string[];
};

/** The stacks a line's batch touches that hold a Sheet log row, read before the Undo, which may remove them. */
async function linkedStacks(db: Db, orgId: string, changeId: string): Promise<Map<string, LinkedBefore>> {
	const out = new Map<string, LinkedBefore>();
	if (!UUID.test(changeId)) return out;
	const scoped = forOrg(db, orgId);
	const ch = schema.change;
	const [line] = await scoped.select(ch, eq(ch.id, changeId));
	if (!line) return out;
	const lines = line.batch ? await scoped.select(ch, eq(ch.batch, line.batch)) : [line];
	const ids = (await stacksOf(db, orgId, lines)).filter((k) => UUID.test(k));
	if (ids.length === 0) return out;
	const st = schema.sheet_stack;
	const stacks = await scoped.select(st, and(inArray(st.id, ids), isNotNull(st.sheet_log_id)));
	for (const s of stacks) {
		const [asks, plans, linked] = await Promise.all([
			scoped.select(schema.sheet_ask, eq(schema.sheet_ask.stack_id, s.id)),
			scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, s.id)),
			scoped.select(schema.booking, eq(schema.booking.stack_sheet_id, s.sheet_log_id!))
		]);
		const pickupOnly = await isPickupOnlyStack(db, orgId, s, asks, plans);
		const bookingKeys = [...new Set([...plans.map((p) => p.booking_key), ...linked.map((b) => b.source_key)])];
		out.set(s.id, { stack: s, pickupOnly, bookingKeys });
	}
	return out;
}

/** Blanks every cell the app last wrote on a removed stack's row, with every guard (`queueRow`). */
async function clearGone(t: Db, orgId: string, stack: typeof schema.sheet_stack.$inferSelect) {
	const cells: SheetLogCells = {};
	for (const h of SHEET_LOG_WRITES) {
		if (PRESS_ONLY.has(h)) continue;
		if (filled(await lastAppValue(t, orgId, SHEET_LOG_TAB, stack.sheet_log_id!, h))) cells[h] = '';
	}
	if (Object.keys(cells).length === 0) return null;
	return queueRow(t, orgId, stack, cells, { clear: true });
}

/**
 * Undo in a group that writes its workbook (W11, PF21): `undo` with a hook, run
 * inside its transaction, that writes each stack the undone lines touched
 * (`sheet_plan`, `sheet_stack`, `shift_report`) through `syncStack`, so the
 * earlier app values or blanks go out with every guard. When a guard keeps a
 * cell (typed by hand, frozen, or Circulator and Sheets once delivered), the
 * Undo still reverts the app, its own line is marked `sheet_log_kept`, and the
 * words are "Undone. The Sheet log kept Dennis's words." In moved and mirror it
 * is plain `undo`. The caller drains after it commits.
 */
export async function undoWithSheetLog(db: Db, orgId: string, changeId: string, by: string): Promise<UndoResult> {
	const fromReports = await reportStacks(db, orgId, changeId);
	const linkedBefore = await linkedStacks(db, orgId, changeId);
	let kept = false;
	const result = await undo(
		db,
		orgId,
		changeId,
		by,
		async (t, lines) => {
			kept = false;
			if (!(await synced(t, orgId))) return;
			const st = schema.sheet_stack;
			for (const id of new Set([...(await stacksOf(t, orgId, lines)), ...fromReports])) {
				const [stack] = await forOrg(t, orgId).select(st, eq(st.id, id));
				if (!stack) {
					// The Undo removed a stack that already holds a row (a first answer, 2026-12-09): clear what the app wrote there.
					const gone = linkedBefore.get(id);
					if (!gone) continue;
					const sheetId = gone.stack.sheet_log_id!;
					if (gone.pickupOnly) {
						const scoped = forOrg(t, orgId);
						const allReports =
							gone.bookingKeys.length > 0
								? await scoped.select(schema.shift_report, inArray(schema.shift_report.booking_key, gone.bookingKeys))
								: [];
						const { team, keeperOf } = await namer(t, orgId);
						const keepsPickupRow = (r: typeof schema.shift_report.$inferSelect) =>
							r.return_how === 'pickup' ||
							(r.return_how === 'handover' && !!r.return_who_key && team.some((m) => m.id === r.return_who_key)) ||
							(r.return_how === 'dropoff' && filled(keeperOf(r.return_where)));
						const surviving = allReports.filter(keepsPickupRow);
						if (surviving.length > 0) {
							if (!gone.stack.closed_at) {
								const reportByKey = new Map(allReports.map((r) => [r.booking_key, r]));
								for (const key of gone.bookingKeys) {
									const rep = reportByKey.get(key);
									if (!rep || (rep.return_how !== null && !keepsPickupRow(rep))) {
										await clearStackId(t, orgId, key, sheetId);
									}
								}
							}
							const first = await firstNameOf(t, orgId, gone.stack.person_key);
							let batch: string | undefined;
							if (surviving.length === 1) {
								const repLines = await scoped.select(
									schema.change,
									and(
										eq(schema.change.table_name, 'shift_report'),
										eq(schema.change.record_key, surviving[0].id),
										isNull(schema.change.undoes),
										isNull(schema.change.undone_at)
									)
								);
								const finishing = repLines.filter((l) => l.after?.finished_at != null);
								const repLine = (finishing.length > 0 ? finishing : repLines).sort(
									(a, b) => b.at.getTime() - a.at.getTime() || b.id.localeCompare(a.id)
								)[0];
								if (repLine?.batch) batch = repLine.batch;
							}
							const made = await insertTracked(
								t,
								orgId,
								{ by, ...(batch ? { batch } : {}), words: `A stack of sheets for ${first}.` },
								'sheet_stack',
								{
									person_key: gone.stack.person_key,
									sheet_log_id: sheetId,
									sheets: gone.stack.sheets,
									opened_at: gone.stack.opened_at,
									...(gone.stack.closed_at ? { closed_at: gone.stack.closed_at } : {})
								}
							);
							const keptStack = made.row as typeof schema.sheet_stack.$inferSelect;
							if (keptAny(await syncStack(t, orgId, keptStack.id))) kept = true;
							continue;
						}
						if (await hasTypedCell(t, orgId, sheetId)) {
							kept = true;
							continue;
						}
						if (keptAny(await clearGone(t, orgId, gone.stack))) kept = true;
						if (await holdsNothingElse(t, orgId, sheetId)) {
							for (const key of gone.bookingKeys) await clearStackId(t, orgId, key, sheetId);
						}
						continue;
					}
					if (keptAny(await clearGone(t, orgId, gone.stack))) kept = true;
					continue;
				}
				if (keptAny(await syncStack(t, orgId, id))) kept = true;
			}
			if (kept) await forOrg(t, orgId).update(schema.change, { sheet_log_kept: true }, eq(schema.change.undoes, changeId));
			// An undone plan puts its words back on Shifts too (W14).
			const planBookings = new Set<string>();
			for (const l of lines) {
				if (l.table_name !== 'sheet_plan') continue;
				for (const row of [l.before, l.after]) if (typeof row?.booking_key === 'string') planBookings.add(row.booking_key);
			}
			for (const key of planBookings) await queuePlanCells(t, orgId, key);
		},
		async (t, lines) => {
			if (!(await synced(t, orgId))) return null;
			const blocked = lines.some(
				(l) => !l.undone_at && (l.before || l.after) && SYNCED_REFUSED_TABLES.has(l.table_name)
			);
			return blocked ? SYNCED_UNDO_REFUSED : null;
		}
	);
	return result.ok && kept ? { ok: true, words: KEPT_WORDS } : result;
}

/** Captures booking keys for shift_report lines in a batch before Undo deletes them. */
async function reportBookingsOf(db: Db, orgId: string, changeId: string): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	if (!UUID.test(changeId)) return out;
	const scoped = forOrg(db, orgId);
	const [line] = await scoped.select(schema.change, eq(schema.change.id, changeId));
	if (!line) return out;
	const lines = line.batch ? await scoped.select(schema.change, eq(schema.change.batch, line.batch)) : [line];
	const ids = lines.filter((l) => l.table_name === 'shift_report' && !l.undoes).map((l) => l.record_key).filter((k) => UUID.test(k));
	if (ids.length === 0) return out;
	for (const r of await scoped.select(schema.shift_report, inArray(schema.shift_report.id, ids))) {
		out.set(r.id, r.booking_key);
	}
	return out;
}

/** Finds a stack row holding `sheetId`, either live in DB or from `linkedBefore`. */
async function findStackBySheetId(
	t: Db,
	orgId: string,
	sheetId: string,
	linkedBefore: Map<string, LinkedBefore>
): Promise<typeof schema.sheet_stack.$inferSelect | null> {
	const [live] = await forOrg(t, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.sheet_log_id, sheetId));
	if (live) return live;
	for (const item of linkedBefore.values()) {
		if (item.stack.sheet_log_id === sheetId) return item.stack;
	}
	return null;
}

type PlannedPressRestore = {
	stack: typeof schema.sheet_stack.$inferSelect;
	header: QueueSheetLogHeader;
	value: string;
	opts: QueueSheetLogOpts;
};

type PlannedShiftRestore = {
	sheetId: string;
	bookingKey: string;
	cells: Cells;
	expect: Cells;
};

/**
 * Undo for `/next` saves (bookings, reports, and Sheet log cells): reverses
 * (a) Sheet log press and plan cells (`Delivered on`, `Collected on`, `Runner
 * has sheets on`, `Signatures counted`, `Blank sheets handoff date`, plus
 * planned columns), (b) Shifts report cells (`Status`, `Signatures reported`),
 * and (c) `book` / `cancelBooking` — each ONLY while the workbook cell still
 * holds the app's last value, refusing in plain words otherwise, all or
 * nothing. Refuses undoing `cancelBooking` when another volunteer took the spot
 * since, and refuses undoing `book` once the volunteer confirmed or reported on
 * the shift. Leaves `undoWithSheetLog` untouched for existing callers.
 */
const EMAILS_REPORT_DAYS = 5;
const HELD_SHIFT_STATUSES = new Set(['tentative', 'confirmed, sheets scheduled', 'confirmed with sheets']);

function hasEmailChip(cell: string, chip: string): boolean {
	const want = norm(chip);
	return cell
		.split(',')
		.map((part) => norm(part))
		.some((part) => part === want);
}

/**
 * Matches `emailsReportDue` / `emailsPlan` in `apps-script/emails/Core.js`.
 * True when putting a held Status back on Shifts could cause the workbook's
 * script to email "How did it go?" (or another shift email on a shift that has
 * not started yet). Returns true whenever unsure.
 */
async function couldStartAfterShiftEmail(
	t: Db,
	orgId: string,
	timeZone: string,
	shiftKey: string,
	sheetId: string,
	targetStatus: string,
	now: Date
): Promise<boolean> {
	if (!HELD_SHIFT_STATUSES.has(norm(targetStatus))) return false;
	const [shift] = await forOrg(t, orgId).select(schema.shift, eq(schema.shift.source_key, shiftKey));
	if (!shift?.date) return true;
	const today = todayIn(timeZone, now);
	if (beforeReportsFrom(shift.date, today)) return false;
	const ago = daysBetween(shift.date, today);
	if (ago > EMAILS_REPORT_DAYS) return false;
	if (ago < 0) return true;
	const sent = await knownCell(t, orgId, 'Shifts', sheetId, EMAILS_SENT_HEADER);
	if (!hasEmailChip(sent, 'After-shift')) return true;
	if (ago > 0) return false;
	if (hasEmailChip(sent, 'Confirmation')) return false;
	if (!shift.start_time) return true;
	return zonedInstant(shift.date, shift.start_time, timeZone) > now;
}

export async function undoNextWithSheetLog(
	db: Db,
	orgId: string,
	changeId: string,
	by: string,
	now: Date = new Date()
): Promise<UndoResult> {
	const fromReports = await reportStacks(db, orgId, changeId);
	const reportBookings = await reportBookingsOf(db, orgId, changeId);
	const linkedBefore = await linkedStacks(db, orgId, changeId);

	const plannedPress: PlannedPressRestore[] = [];
	const deleteWriteIds: string[] = [];
	const plannedShifts: PlannedShiftRestore[] = [];
	const reportRestoreKeys: string[] = [];

	return undo(
		db,
		orgId,
		changeId,
		by,
		async (t, lines) => {
			const scoped = forOrg(t, orgId);
			const sw = schema.sheet_write;

			// Restore booking report fields updated untracked alongside shift_report.
			for (const bookingKey of reportRestoreKeys) {
				const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
				if (!b) continue;
				const [rep] = await scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, bookingKey));
				if (!rep) {
					await scoped.update(
						schema.booking,
						{ attendance: null, after_done: false, with_circulator: null },
						eq(schema.booking.source_key, bookingKey)
					);
				} else {
					await scoped.update(
						schema.booking,
						{
							attendance: rep.went === 'no' ? 'no-show' : 'showed',
							after_done: rep.finished_at !== null,
							with_circulator: rep.w2_skipped ? b.with_circulator : (rep.signatures ?? null)
						},
						eq(schema.booking.source_key, bookingKey)
					);
				}
			}

			if (!(await synced(t, orgId))) return;

			if (deleteWriteIds.length > 0) {
				await scoped.delete(sw, inArray(sw.id, [...new Set(deleteWriteIds)]));
			}
			for (const s of plannedShifts) {
				if (!(await replaceUntried(t, orgId, { tab: 'Shifts', sheetId: s.sheetId, cells: s.cells, expect: s.expect }))) {
					await queueWrite(t, orgId, {
						tab: 'Shifts',
						sheetId: s.sheetId,
						kind: 'update',
						cells: s.cells,
						expect: s.expect,
						recordKey: s.bookingKey
					});
				}
			}

			// Clear press-only Sheet log cells first so freezing "on" columns unfreeze before stack sync/clearGone.
			for (const p of plannedPress) {
				await queueRow(t, orgId, p.stack, { [p.header]: p.value }, p.opts);
			}

			const st = schema.sheet_stack;
			for (const id of new Set([...(await stacksOf(t, orgId, lines)), ...fromReports])) {
				const [stack] = await scoped.select(st, eq(st.id, id));
				if (!stack) {
					const gone = linkedBefore.get(id);
					if (!gone) continue;
					await clearGone(t, orgId, gone.stack);
					const sheetId = gone.stack.sheet_log_id!;
					if (await holdsNothingElse(t, orgId, sheetId)) {
						for (const key of gone.bookingKeys) await clearStackId(t, orgId, key, sheetId);
					}
					continue;
				}
				await syncStack(t, orgId, id);
			}

			const planBookings = new Set<string>();
			for (const l of lines) {
				if (l.table_name !== 'sheet_plan') continue;
				for (const row of [l.before, l.after]) if (typeof row?.booking_key === 'string') planBookings.add(row.booking_key);
			}
			for (const key of planBookings) await queuePlanCells(t, orgId, key);
		},
		async (t, lines): Promise<string | null> => {
			plannedPress.length = 0;
			deleteWriteIds.length = 0;
			plannedShifts.length = 0;
			reportRestoreKeys.length = 0;

			const scoped = forOrg(t, orgId);
			const sw = schema.sheet_write;
			const [group] = await t
				.select({ mode: schema.org.mode, time_zone: schema.org.time_zone })
				.from(schema.org)
				.where(eq(schema.org.id, orgId));
			const isSynced = !!group && writesWorkbook(group.mode);
			const orgTimeZone = group?.time_zone || 'America/New_York';

			if (isSynced && lines.some((l) => !l.undone_at && l.table_name === 'person')) {
				return 'Not undone. Undo person changes through the people undo handler.';
			}

			// ---- (c) Booking guards (both moved and synced) ----
			for (const l of lines) {
				if (l.table_name !== 'booking') continue;
				if (!l.before && l.after) {
					// Undoing `book`: never remove a booking the volunteer has since confirmed or reported on.
					const [current] = await scoped.select(schema.booking, eq(schema.booking.source_key, l.record_key));
					if (current) {
						if (current.state === 'confirmed' && l.after.state !== 'confirmed') {
							return 'Not undone. The volunteer confirmed that shift since booking.';
						}
						const [rep] = await scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, l.record_key));
						if (current.attendance !== null || current.after_done || current.with_circulator !== null || rep) {
							return 'Not undone. A Signature Report has already been entered for that shift.';
						}
					}
					if (!isSynced) continue;
					const sheetId =
						(typeof l.after.sheet_id === 'string' && l.after.sheet_id) ||
						(l.record_key.startsWith('row:') ? l.record_key.slice('row:'.length) : null);
					if (!sheetId) continue;
					const mine = await scoped.select(
						sw,
						and(eq(sw.tab, 'Shifts'), eq(sw.sheet_id, sheetId), eq(sw.record_key, l.record_key), isNull(sw.held_at), isNull(sw.given_up_at))
					);
					if (mine.length > 0 && mine.every((w) => !w.written_at && w.tries === 0 && !w.next_try_at)) {
						for (const w of mine) deleteWriteIds.push(w.id);
					} else {
						const known = await knownCells(t, orgId, 'Shifts', sheetId, ['Volunteer', 'Status', EMAILS_SENT_HEADER]);
						const lastVol = await lastAppValue(t, orgId, 'Shifts', sheetId, 'Volunteer');
						const lastStat = await lastAppValue(t, orgId, 'Shifts', sheetId, 'Status');
						if (lastVol === null || !same(known.Volunteer ?? '', lastVol) || lastStat === null || !same(known.Status ?? '', lastStat)) {
							return 'Not undone. The Shifts row changed in the workbook since, so the app cannot clear the booking.';
						}
						if (filled(known[EMAILS_SENT_HEADER]) || filled(current?.emails_sent)) {
							return 'Not undone. An email already went out for the booking, so cancel the shift instead.';
						}
						plannedShifts.push({
							sheetId,
							bookingKey: l.record_key,
							cells: { Volunteer: '', Status: '' },
							expect: {
								Volunteer: known.Volunteer ?? '',
								Status: known.Status ?? '',
								...(EMAILS_SENT_HEADER in known ? { [EMAILS_SENT_HEADER]: '' } : {})
							}
						});
					}
				} else if (l.before && l.after && l.before.state !== 'cancelled' && l.after.state === 'cancelled') {
					// Undoing `cancelBooking`: refuse when someone else has taken the spot since.
					const [current] = await scoped.select(schema.booking, eq(schema.booking.source_key, l.record_key));
					const shiftKey =
						current?.shift_key ||
						(typeof l.before.shift_key === 'string' && l.before.shift_key) ||
						(typeof l.after.shift_key === 'string' && l.after.shift_key) ||
						'';
					const personKey =
						current?.person_key ||
						(typeof l.before.person_key === 'string' && l.before.person_key) ||
						(typeof l.after.person_key === 'string' && l.after.person_key) ||
						'';
					const sheetId =
						(current ? rowIdOf(current) : null) ||
						(typeof l.after.sheet_id === 'string' && l.after.sheet_id) ||
						(typeof l.before.sheet_id === 'string' && l.before.sheet_id) ||
						(l.record_key.startsWith('row:') ? l.record_key.slice('row:'.length) : null);
					const [shift] = shiftKey ? await scoped.select(schema.shift, eq(schema.shift.source_key, shiftKey)) : [];
					if (shift) {
						const onShift = (await scoped.select(schema.booking, eq(schema.booking.shift_key, shiftKey))).filter(
							(b) => HOLDS_SPOT.includes(b.state) && b.source_key !== l.record_key
						);
						if (onShift.some((b) => b.person_key === personKey)) {
							return 'Not undone. The volunteer is already booked on that shift again.';
						}
						if (onShift.length >= shift.spots || (sheetId && onShift.some((b) => rowIdOf(b) === sheetId))) {
							return 'Not undone. Another volunteer already took that spot.';
						}
					}
					if (!isSynced) continue;
					if (!sheetId) continue;
					const allShiftWrites = await scoped.select(
						sw,
						and(eq(sw.tab, 'Shifts'), isNull(sw.held_at), isNull(sw.given_up_at))
					);
					const matchingCancel = allShiftWrites.filter(
						(w) =>
							(w.kind === 'update' && w.sheet_id === sheetId && w.cells.Status === 'Cancelled') ||
							(w.kind === 'append' && w.expect?.[ID_HEADER] === sheetId && w.expect?.Status === 'Cancelled')
					);
					if (matchingCancel.length === 0 || matchingCancel.some((w) => w.written_at !== null)) {
						return 'Not undone. The cancellation already reached the workbook, so book the open shift again instead.';
					}
					const knownStatus = await knownCell(t, orgId, 'Shifts', sheetId, 'Status');
					const lastStatus = await lastAppValue(t, orgId, 'Shifts', sheetId, 'Status');
					if (lastStatus === null || !same(knownStatus, lastStatus)) {
						return 'Not undone. Status on Shifts changed in the workbook since, so the app cannot put the booking back.';
					}
					for (const w of matchingCancel) deleteWriteIds.push(w.id);
				}
			}

			// ---- (b) Shift report guards ----
			const reportKeys = new Set<string>();
			for (const l of lines) {
				if (l.table_name !== 'shift_report') continue;
				const key =
					(typeof l.before?.booking_key === 'string' && l.before.booking_key) ||
					(typeof l.after?.booking_key === 'string' && l.after.booking_key) ||
					reportBookings.get(l.record_key) ||
					null;
				if (key) reportKeys.add(key);
			}
			for (const bookingKey of reportKeys) {
				reportRestoreKeys.push(bookingKey);
				if (!isSynced) continue;
				const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
				const sheetId = b ? rowIdOf(b) : null;
				if (!b || !sheetId) continue;
				const repLine = lines.find(
					(l) =>
						l.table_name === 'shift_report' &&
						((l.before?.booking_key ?? l.after?.booking_key ?? reportBookings.get(l.record_key)) === bookingKey)
				);
				const prevBefore = repLine?.before ?? null;
				const prevStatus = prevBefore ? (prevBefore.went === 'no' ? 'No-show' : 'Went') : null;
				const prevCount =
					prevBefore && prevBefore.signatures !== null && prevBefore.signatures !== undefined
						? String(prevBefore.signatures)
						: '';

				const writes = (
					await scoped.select(
						sw,
						and(eq(sw.tab, 'Shifts'), eq(sw.sheet_id, sheetId), isNull(sw.held_at), isNull(sw.given_up_at))
					)
				).sort((a, b2) => b2.created_at.getTime() - a.created_at.getTime());
				const statusWrite = writes.find((w) => w.cells.Status === 'Went' || w.cells.Status === 'No-show');
				const countWrite = writes.find((w) => 'Signatures reported' in w.cells);
				if (!statusWrite && !countWrite) continue;

				if (
					statusWrite &&
					(!countWrite || countWrite.id === statusWrite.id) &&
					!statusWrite.written_at &&
					statusWrite.tries === 0 &&
					!statusWrite.next_try_at &&
					Object.keys(statusWrite.cells).every((h) => h === 'Status' || h === 'Signatures reported')
				) {
					deleteWriteIds.push(statusWrite.id);
					continue;
				}
				const send: Cells = {};
				const expect: Cells = {};
				if (statusWrite) {
					const known = await knownCell(t, orgId, 'Shifts', sheetId, 'Status');
					const last = await lastAppValue(t, orgId, 'Shifts', sheetId, 'Status');
					const target = prevStatus ?? statusWrite.expect?.Status ?? 'Tentative';
					if (last === null || !same(known, last)) {
						return 'Not undone. Status on Shifts changed in the workbook since, so the app cannot put the old value back.';
					}
					if (!same(known, target)) {
						if (
							!mayEmail() &&
							(await couldStartAfterShiftEmail(t, orgId, orgTimeZone, b.shift_key, sheetId, target, now))
						) {
							return 'Not undone. Putting the old Status back on Shifts could start a "How did it go?" email while emails are switched off for the new look, so change Status in the spreadsheet instead.';
						}
						send.Status = target;
						expect.Status = known;
					}
				}
				if (countWrite) {
					const known = await knownCell(t, orgId, 'Shifts', sheetId, 'Signatures reported');
					const last = await lastAppValue(t, orgId, 'Shifts', sheetId, 'Signatures reported');
					if (known.trim() !== '' && (last === null || !same(known, last))) {
						return 'Not undone. Signatures reported on Shifts changed in the workbook since, so the app cannot put the old value back.';
					}
					if (!same(known, prevCount)) {
						send['Signatures reported'] = prevCount;
						expect['Signatures reported'] = known;
					}
				}
				if (Object.keys(send).length > 0) {
					plannedShifts.push({ sheetId, bookingKey, cells: send, expect });
				}
			}

			if (!isSynced) return null;

			// ---- (a) Sheet log press and plan guards (all or nothing) ----
			const clearingOn = new Set<string>();
			const checkSheetLogCell = async (
				sheetId: string,
				header: QueueSheetLogHeader,
				targetValue: string
			): Promise<string | null> => {
				const known = await knownCell(t, orgId, SHEET_LOG_TAB, sheetId, header);
				if (same(known, targetValue)) return null;
				const on = FREEZES[header];
				if (on && !clearingOn.has(`${sheetId}\n${on}`)) {
					const knownOn = await knownCell(t, orgId, SHEET_LOG_TAB, sheetId, on);
					if (filled(knownOn)) {
						return `Not undone. ${on} is already filled on the Sheet log, so the app cannot change ${header}.`;
					}
				}
				if (filled(known)) {
					const last = await lastAppValue(t, orgId, SHEET_LOG_TAB, sheetId, header);
					if (last === null || !same(known, last)) {
						return `Not undone. ${header} on the Sheet log changed in the workbook since, so the app cannot put the old value back.`;
					}
				}
				return null;
			};

			// First pass: identify press-only Sheet log cells being reversed in this batch.
			for (const l of lines) {
				if (l.table_name === 'handoff') {
					const m = /^sheetlog:(.+):(out|back)$/.exec(l.record_key);
					if (!m) continue;
					const [, sheetId, kind] = m;
					const stack = await findStackBySheetId(t, orgId, sheetId, linkedBefore);
					if (!stack) continue;
					if (kind === 'out' && !l.before && l.after) {
						const why = await checkSheetLogCell(sheetId, 'Delivered on', '');
						if (why) return why;
						clearingOn.add(`${sheetId}\nDelivered on`);
						plannedPress.push({ stack, header: 'Delivered on', value: '', opts: { clear: true } });
					} else if (kind === 'out' && l.before && l.after && l.before.date !== l.after.date) {
						const prev = typeof l.before.date === 'string' ? l.before.date : '';
						const why = await checkSheetLogCell(sheetId, 'Delivered on', prev);
						if (why) return why;
						if (prev === '') clearingOn.add(`${sheetId}\nDelivered on`);
						plannedPress.push({ stack, header: 'Delivered on', value: prev, opts: { clear: prev === '' } });
					} else if (kind === 'back' && !l.before && l.after) {
						const why = await checkSheetLogCell(sheetId, COLLECTED_HEADER, '');
						if (why) return why;
						clearingOn.add(`${sheetId}\n${COLLECTED_HEADER}`);
						plannedPress.push({ stack, header: COLLECTED_HEADER, value: '', opts: { clear: true } });
					} else if (kind === 'back' && l.before && l.after) {
						if (l.before.date !== l.after.date) {
							const prev = typeof l.before.date === 'string' ? l.before.date : '';
							const why = await checkSheetLogCell(sheetId, COLLECTED_HEADER, prev);
							if (why) return why;
							if (prev === '') clearingOn.add(`${sheetId}\n${COLLECTED_HEADER}`);
							plannedPress.push({ stack, header: COLLECTED_HEADER, value: prev, opts: { clear: prev === '' } });
						}
						if (l.before.signatures !== l.after.signatures) {
							const prev = l.before.signatures !== null && l.before.signatures !== undefined ? String(l.before.signatures) : '';
							const why = await checkSheetLogCell(sheetId, 'Signatures counted', prev);
							if (why) return why;
							plannedPress.push({ stack, header: 'Signatures counted', value: prev, opts: { clear: prev === '', allowCount: true } });
						}
					}
				}
			}

			// Second pass: check Blank sheets handoff date and any planned Sheet log cells touched by the batch.
			for (const l of lines) {
				if (l.table_name === 'sheet_plan') {
					const prevDay = typeof l.before?.giver_day === 'string' ? l.before.giver_day : '';
					const nextDay = typeof l.after?.giver_day === 'string' ? l.after.giver_day : '';
					const stackId =
						(typeof l.before?.stack_id === 'string' && l.before.stack_id) ||
						(typeof l.after?.stack_id === 'string' && l.after.stack_id) ||
						null;
					if (!stackId) continue;
					const [live] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, stackId));
					const stack = live ?? linkedBefore.get(stackId)?.stack ?? null;
					const sheetId = stack?.sheet_log_id?.trim() || null;
					if (!stack || !sheetId) continue;

					if (prevDay !== nextDay) {
						const lastSched = await lastAppValue(t, orgId, SHEET_LOG_TAB, sheetId, BLANK_HANDOFF_DATE_HEADER);
						if (filled(lastSched)) {
							const why = await checkSheetLogCell(sheetId, BLANK_HANDOFF_DATE_HEADER, prevDay);
							if (why) return why;
							plannedPress.push({
								stack,
								header: BLANK_HANDOFF_DATE_HEADER,
								value: prevDay,
								opts: { clear: prevDay === '', allowScheduled: true }
							});
						}
					}

					// Check planned Sheet log headers on the row: if a cell the app wrote was edited by hand since, refuse all-or-nothing.
					const plannedHeaders: SheetLogHeader[] = [
						'Who delivers',
						HANDOFF_HEADER,
						WHO_COLLECTS_HEADER,
						COLLECTION_HEADER,
						COLLECT_AT_HEADER
					];
					for (const header of plannedHeaders) {
						const last = await lastAppValue(t, orgId, SHEET_LOG_TAB, sheetId, header);
						if (!last || !filled(last)) continue;
						const known = await knownCell(t, orgId, SHEET_LOG_TAB, sheetId, header);
						if (filled(known) && !same(known, last)) {
							return `Not undone. ${header} on the Sheet log changed in the workbook since, so the app cannot put the old value back.`;
						}
					}
				}
			}

			// If a stack insert is being undone (stack removed), ensure every app-written cell `clearGone` will clear still holds the app's last value.
			for (const l of lines) {
				if (l.table_name === 'sheet_stack' && !l.before && l.after) {
					const gone = linkedBefore.get(l.record_key);
					const sheetId = gone?.stack.sheet_log_id?.trim() || null;
					if (!sheetId) continue;
					for (const h of SHEET_LOG_WRITES) {
						if (PRESS_ONLY.has(h)) continue;
						const last = await lastAppValue(t, orgId, SHEET_LOG_TAB, sheetId, h);
						if (!filled(last)) continue;
						const why = await checkSheetLogCell(sheetId, h, '');
						if (why) return why;
					}
				}
			}

			return null;
		}
	);
}

/** Open stacks whose link was dropped and not linked again (W5), for Updates. Empty unless the group writes its workbook. */
export async function droppedStacks(db: Db, orgId: string): Promise<{ stackId: string; personKey: string; at: Date }[]> {
	if (!(await synced(db, orgId))) return [];
	const st = schema.sheet_stack;
	const rows = await forOrg(db, orgId).select(st, and(isNotNull(st.unlinked_at), isNull(st.closed_at)));
	return rows.map((s) => ({ stackId: s.id, personKey: s.person_key, at: s.unlinked_at! }));
}

export type CancelledStack = {
	bookingKey: string;
	personKey: string;
	stackId: string;
	/** `cancelled` for a booking that no longer holds its spot, `moved` for one moved away, `late` for a delivery run on or after a shift still ahead (or another giver after it). */
	why: 'cancelled' | 'moved' | 'late';
	shiftDate: string | null;
	giverDay: string | null;
	sheets: number | null;
	/** The plan's giver as Updates says it: a drop spot by its name, a person by first name; null for own sheets or none. */
	giver: string | null;
};

/**
 * Plans still on a stack that holds a Sheet log row whose booking no longer
 * holds its spot (cancelled, moved), or whose delivery run falls on or after
 * a shift still ahead (the shift moved): the Sheet log is never cleared by itself, so
 * Updates offers "Clear the app's cells" or "Keep it" (W12). Empty unless the
 * group writes its workbook.
 */
export async function cancelledOnLog(db: Db, orgId: string): Promise<CancelledStack[]> {
	if (!(await synced(db, orgId))) return [];
	const scoped = forOrg(db, orgId);
	const sp = schema.sheet_plan;
	const st = schema.sheet_stack;
	const plans = await scoped.select(sp, isNotNull(sp.stack_id));
	if (plans.length === 0) return [];
	const stacks = new Map((await scoped.select(st, and(isNotNull(st.sheet_log_id), isNull(st.closed_at)))).map((s) => [s.id, s]));
	const bookings = new Map(
		(await scoped.select(schema.booking, inArray(schema.booking.source_key, plans.map((p) => p.booking_key)))).map((b) => [b.source_key, b])
	);
	const names = await namer(db, orgId);
	const today = todayIn(names.zone);
	const out: CancelledStack[] = [];
	for (const p of plans) {
		const stack = stacks.get(p.stack_id!);
		const b = bookings.get(p.booking_key);
		if (!stack || !b) continue;
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, b.shift_key));
		const shiftDate = shift?.date ?? null;
		const holds = schema.HOLDS_SPOT.includes(b.state);
		// Late: a delivery run on or after the shift day (W12), or any other giver
		// after it. A pickup, a drop spot or a member handing sheets over at the
		// shift is planned for the shift day itself, which is normal (S16). Once
		// the shift is past, the item has nothing left to warn about.
		const day = p.giver_day;
		const lateDay = filled(day) && shiftDate !== null && (day! > shiftDate || (day === shiftDate && p.giver_kind === 'runner'));
		const late = holds && lateDay && shiftDate! >= today;
		if (holds && !late) continue;
		out.push({
			bookingKey: p.booking_key,
			personKey: p.person_key,
			stackId: stack.id,
			why: !holds ? (b.state === 'moved' ? 'moved' : 'cancelled') : 'late',
			shiftDate,
			giverDay: p.giver_day,
			sheets: stack.sheets ?? p.sheets,
			giver: p.giver_kind === 'spot' ? p.giver : firstOf(await names.giverOf(p)) || null
		});
	}
	return out;
}

/** The Undo lines since `since` whose reverse the guards refused (W11), for Updates. Empty unless the group writes its workbook. */
export async function keptUndos(db: Db, orgId: string, since: Date): Promise<ChangeRow[]> {
	if (!(await synced(db, orgId))) return [];
	const ch = schema.change;
	return forOrg(db, orgId).select(ch, and(eq(ch.sheet_log_kept, true), gte(ch.at, since)));
}

export type AmbiguousPickup = {
	bookingKey: string;
	personKey: string;
	openCount: number;
	at: Date;
};

/**
 * Pickup requests from after-shift reports whose booking has no stack and no
 * Stack ID while the volunteer has two or more open Sheet log rows (audit case
 * V-3): the app never guesses which row to write to, so Updates lists them for
 * the organizer. Empty unless the group writes its workbook.
 */
export async function ambiguousPickups(db: Db, orgId: string): Promise<AmbiguousPickup[]> {
	if (!(await synced(db, orgId))) return [];
	const scoped = forOrg(db, orgId);
	const pickups = await scoped.select(schema.shift_report, eq(schema.shift_report.return_how, 'pickup'));
	if (pickups.length === 0) return [];
	const keys = pickups.map((r) => r.booking_key);
	const [bookings, plans] = await Promise.all([
		scoped.select(schema.booking, inArray(schema.booking.source_key, keys)),
		scoped.select(schema.sheet_plan, inArray(schema.sheet_plan.booking_key, keys))
	]);
	const bookingOf = new Map(bookings.map((b) => [b.source_key, b]));
	const planOf = new Map(plans.map((p) => [p.booking_key, p]));
	const openCountByPerson = new Map<string, number>();
	const out: AmbiguousPickup[] = [];
	for (const r of pickups) {
		const b = bookingOf.get(r.booking_key);
		if (!b || !HOLDS_SPOT.includes(b.state)) continue;
		if (filled(b.retriever) || b.in_field_hands !== null || b.validated !== null) continue;
		if (planOf.get(r.booking_key)?.stack_id || filled(b.stack_sheet_id)) continue;
		let count = openCountByPerson.get(r.person_key);
		if (count === undefined) {
			count = (await openSheetLogRows(db, orgId, r.person_key)).length;
			openCountByPerson.set(r.person_key, count);
		}
		if (count < 2) continue;
		out.push({
			bookingKey: r.booking_key,
			personKey: r.person_key,
			openCount: count,
			at: r.finished_at ?? r.started_at ?? new Date()
		});
	}
	return out;
}
