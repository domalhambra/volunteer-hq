import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT, type ReturnHow, type SheetHas } from '../db/schema';
import { forOrg } from '../db/scope';
import { shortDateWords, shortName, todayIn } from '../../schedule/dates';
import { returnDefault, returnLine, sheetLine } from '../../schedule/sheets';
import { syncStack } from '../sync/sheetLog';
import type { Writer } from '../sync/outbox';
import { flush } from './book';
import { deleteTracked, inGroup, insertTracked, newBatch, updateTracked } from './history';
import { appEdits, writesWorkbook, type Mode } from './mode';

export type SheetPlanRow = typeof schema.sheet_plan.$inferSelect;
type StackRow = typeof schema.sheet_stack.$inferSelect;
type Booking = typeof schema.booking.$inferSelect;
type Person = typeof schema.person.$inferSelect;

export type PlanResult = { ok: true; words: string; change: string } | { ok: false; why: string };

export type SheetAnswer = {
	has: SheetHas;
	sheets: number | null;
	deliverTo: string | null;
	wantBy: string | null;
	pickupAt: string | null;
	/** Only the sign-up page, for a person matched by email or phone (S18, PF14): a drop-off saves with no address. */
	addressLater?: true;
};

/** For tests and callers that send the workbook writes themselves. */
type Options = { now?: Date; writer?: Writer };

const VOLUNTEER_PICKS_UP = 'Volunteer picks up';
const blank = (v: string | null | undefined) => (v ?? '').trim() === '';
const text = (v: string | null | undefined) => (blank(v) ? null : v!.trim());

/** The address on People, with the unit, or null. */
const homeOf = (p: Person) => [p.home_address, p.unit].map(text).filter(Boolean).join(', ') || null;

/**
 * The bookings a save is for, all one person's, each holding a spot in this
 * group; with the group and the person. A refusal otherwise.
 */
async function bookingsFor(
	t: Db,
	orgId: string,
	bookingKeys: string[]
): Promise<{ ok: true; group: typeof schema.org.$inferSelect; bookings: Booking[]; person: Person } | { ok: false; why: string }> {
	// `org` has no org_id, so it is read by its id.
	const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || group.mode === 'mirror') return { ok: false, why: 'Change it in the workbook.' };
	const keys = [...new Set(bookingKeys.filter((k) => !blank(k)))];
	if (keys.length === 0) return { ok: false, why: 'Choose a shift first.' };
	const scoped = forOrg(t, orgId);
	const bookings = await scoped.select(schema.booking, inArray(schema.booking.source_key, keys));
	if (bookings.length !== keys.length || bookings.some((b) => !HOLDS_SPOT.includes(b.state))) {
		return { ok: false, why: 'That shift is not one of the bookings on your list.' };
	}
	const personKey = bookings[0].person_key;
	if (bookings.some((b) => b.person_key !== personKey)) return { ok: false, why: 'Those shifts are not all one person\'s.' };
	const [person] = await scoped.select(schema.person, eq(schema.person.source_key, personKey));
	if (!person) return { ok: false, why: 'That person is not on your list.' };
	bookings.sort((a, b) => keys.indexOf(a.source_key) - keys.indexOf(b.source_key));
	return { ok: true, group, bookings, person };
}

/** The person's open stack (no `closed_at`, PF8), the newest when there are several. */
async function openStack(t: Db, orgId: string, personKey: string): Promise<StackRow | null> {
	const st = schema.sheet_stack;
	const open = await forOrg(t, orgId).select(st, and(eq(st.person_key, personKey), isNull(st.closed_at)));
	return open.sort((a, b) => b.opened_at.getTime() - a.opened_at.getTime())[0] ?? null;
}

/** Writes each stack's Sheet log cells in a synced group (PF5: nothing until a giver is named). Answers whether anything was queued. */
async function syncStacks(t: Db, orgId: string, mode: Mode, stackIds: (string | null)[]): Promise<boolean> {
	if (!writesWorkbook(mode)) return false;
	let queued = false;
	for (const id of new Set(stackIds.filter((s): s is string => !!s))) {
		const r = await syncStack(t, orgId, id);
		if (r && r.queued.length > 0) queued = true;
	}
	return queued;
}

/**
 * Saves one sheets answer on each booking taken together (5.3): one
 * `sheet_plan` per booking, inserted or replaced, with the way back filled in
 * from how the sheets come (P3) when the plan has none, all on one stack: the
 * person's open stack, else a new one with the count (W4, PF8). In a moved
 * group a pickup or drop-off joins the waiting list once (the person's
 * undelivered request, else a new `app:plan:` one), and a drop-off makes an
 * open delivery run with no runner for the day wanted when the person has none
 * (C4). In a synced group each save writes its stack through `syncStack`,
 * which writes nothing until a giver is named (PF5). Every tracked write
 * shares one batch, so one Undo reverses the whole answer (PF9). No handoff is
 * ever written here (P1).
 */
export async function saveSheetPlan(db: Db, orgId: string, by: string, bookingKeys: string[], a: SheetAnswer, opts: Options = {}): Promise<PlanResult> {
	const now = opts.now ?? new Date();
	const sent = { queued: false };
	const result = await inGroup(db, orgId, async (t): Promise<PlanResult> => {
		const found = await bookingsFor(t, orgId, bookingKeys);
		if (!found.ok) return found;
		const { group, bookings, person } = found;
		if (a.has === 'print' && !group.print_own) return { ok: false, why: 'This group does not print its own sheets.' };
		if (a.sheets !== null && (!Number.isInteger(a.sheets) || a.sheets < 0)) return { ok: false, why: 'Type a number of sheets.' };
		const deliverTo = a.has === 'dropoff' ? text(a.deliverTo) : null;
		if (a.has === 'dropoff' && !deliverTo && !a.addressLater) return { ok: false, why: 'We need an address to bring them to.' };
		const pickupAt = a.has === 'pickup' ? text(a.pickupAt) : null;

		const scoped = forOrg(t, orgId);
		const who = { by, batch: newBatch() };
		const short = shortName(person.name);
		const today = todayIn(group.time_zone, now);
		let first: string | null = null;
		const note = (change: string) => (first ??= change);

		let stack = await openStack(t, orgId, person.source_key);
		if (!stack) {
			const made = await insertTracked(t, orgId, { ...who, words: `A stack of sheets for ${short}.` }, 'sheet_stack', {
				person_key: person.source_key,
				sheets: a.sheets,
				opened_at: now
			});
			stack = made.row as StackRow;
			note(made.change);
		} else if (stack.sheets !== a.sheets && !stack.sheet_log_id) {
			// A re-answer for the stack's own bookings sets its count; another booking joining keeps it (W4).
			const onStack = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stack.id));
			const keys = new Set(bookings.map((b) => b.source_key));
			if (onStack.length > 0 && onStack.every((p) => keys.has(p.booking_key))) {
				const upd = await updateTracked(t, orgId, { ...who, words: `The stack of sheets for ${short} is now ${a.sheets ?? 'no count'}.` }, 'sheet_stack', stack.id, {
					sheets: a.sheets
				});
				if (upd) note(upd.change);
			}
		}

		const shifts = await scoped.select(schema.shift, inArray(schema.shift.source_key, bookings.map((b) => b.shift_key)));
		const wanted: string[] = [];
		let words = '';
		for (const b of bookings) {
			const shiftDate = shifts.find((s) => s.source_key === b.shift_key)?.date ?? null;
			const wantBy = a.has === 'dropoff' ? (text(a.wantBy) ?? shiftDate) : null;
			if (wantBy) wanted.push(wantBy);
			const fields = {
				has: a.has,
				sheets: a.sheets,
				deliver_to: deliverTo,
				want_by: wantBy,
				pickup_at: pickupAt,
				answered_at: now,
				answered_by: by,
				stack_id: stack.id
			};
			const [had] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, b.source_key));
			// The way back already chosen stays; otherwise it follows how the sheets come (P3).
			const way = had?.return_how ? null : returnDefault({ has: a.has, deliver_to: deliverTo, pickup_at: pickupAt }, homeOf(person));
			const back = way ? { return_how: way.how, return_where: way.where } : {};
			const line = sheetLine({ ...fields, giver_day: had?.giver_day ?? null, return_how: null, return_where: null }, today);
			words = `Sheets for ${short}: ${line}.`;
			if (had) {
				const upd = await updateTracked(t, orgId, { ...who, words }, 'sheet_plan', had.id, { ...fields, ...back });
				if (upd) note(upd.change);
			} else {
				const made = await insertTracked(t, orgId, { ...who, words }, 'sheet_plan', {
					...fields,
					...back,
					booking_key: b.source_key,
					person_key: person.source_key,
					shift_key: b.shift_key
				});
				note(made.change);
			}
		}

		const date = [...wanted].sort()[0] ?? today;
		if (appEdits(group.mode)) {
			const requests = await scoped.select(schema.sheet_request, eq(schema.sheet_request.person_key, person.source_key));
			const runs = await scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, person.source_key));
			// Only the app's own waiting-list request and a run still waiting for a runner follow a re-answer.
			const ownRequests = requests.filter((r) => !r.delivered && r.source_key.startsWith('app:plan:'));
			const openRuns = runs.filter((r) => r.kind === 'delivery' && !r.done_at && !r.runner);
			// Another booking's plan that still needs the paper keeps the request or the run.
			const keys = new Set(bookings.map((b) => b.source_key));
			const others = (await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.person_key, person.source_key))).filter((p) => !keys.has(p.booking_key));
			const keepRun = others.some((p) => p.has === 'dropoff');
			const keepRequest = others.some((p) => p.has === 'dropoff' || p.has === 'pickup');
			const changed = (row: Record<string, unknown>, set: Record<string, unknown>) => Object.entries(set).some(([k, v]) => row[k] !== v);
			if (a.has === 'pickup' || a.has === 'dropoff') {
				const set = {
					home_address: a.has === 'dropoff' ? deliverTo : pickupAt,
					sheets_needed: a.sheets,
					who_delivers: a.has === 'pickup' ? VOLUNTEER_PICKS_UP : null
				};
				for (const r of ownRequests.filter((r) => changed(r, set))) {
					const upd = await updateTracked(t, orgId, { ...who, words: `${short}'s request for sheets is changed.` }, 'sheet_request', r.source_key, set);
					if (upd) note(upd.change);
				}
			} else if (!keepRequest) {
				for (const r of ownRequests) {
					const gone = await deleteTracked(t, orgId, { ...who, words: `${short} is off the list waiting for sheets.` }, 'sheet_request', r.source_key);
					if (gone) note(gone);
				}
			}
			if (a.has === 'dropoff') {
				const set = { where_text: deliverTo, sheets: a.sheets, date };
				for (const r of openRuns.filter((r) => changed(r, set))) {
					const upd = await updateTracked(t, orgId, { ...who, words: `Drop-off for ${short} by ${shortDateWords(date)}: no runner yet.` }, 'sheet_run', r.id, set);
					if (upd) note(upd.change);
				}
			} else if (!keepRun) {
				for (const r of openRuns) {
					const gone = await deleteTracked(t, orgId, { ...who, words: `The drop-off for ${short} is off the plan.` }, 'sheet_run', r.id);
					if (gone) note(gone);
				}
			}
		}

		if (appEdits(group.mode) && (a.has === 'pickup' || a.has === 'dropoff')) {
			const requests = await scoped.select(schema.sheet_request, eq(schema.sheet_request.person_key, person.source_key));
			if (!requests.some((r) => !r.delivered)) {
				// A delivered `app:plan:` request keeps its key, so a later one takes a fresh suffix.
				const base = `app:plan:${person.source_key}`;
				const taken = new Set(requests.map((r) => r.source_key));
				let key = base;
				for (let n = 2; taken.has(key); n++) key = `${base}:${n}`;
				const made = await insertTracked(t, orgId, { ...who, words: `${short} joins the list waiting for sheets.` }, 'sheet_request', {
					source_key: key,
					source_row: 0,
					person_key: person.source_key,
					date_asked: today,
					volunteer: person.name,
					home_address: a.has === 'dropoff' ? deliverTo : pickupAt,
					sheets_needed: a.sheets,
					who_delivers: a.has === 'pickup' ? VOLUNTEER_PICKS_UP : null,
					delivered: false
				});
				note(made.change);
			}
			if (a.has === 'dropoff') {
				const runs = await scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, person.source_key));
				if (!runs.some((r) => r.kind === 'delivery' && !r.done_at)) {
					const made = await insertTracked(t, orgId, { ...who, words: `Drop-off for ${short} by ${shortDateWords(date)}: no runner yet.` }, 'sheet_run', {
						kind: 'delivery',
						person_key: person.source_key,
						runner: null,
						runner_key: null,
						date,
						where_text: deliverTo,
						sheets: a.sheets,
						runner_knows: false
					});
					note(made.change);
				}
			}
		}

		if (await syncStacks(t, orgId, group.mode, [stack.id])) sent.queued = true;
		// Every save writes at least one plan line (an identical save too), so Undo always has a line.
		if (!first) throw new Error('a sheets answer wrote no history line');
		return { ok: true, words: `Saved. ${words}`, change: first };
	});
	if (sent.queued) await flush(db, orgId, now, opts.writer);
	return result;
}

/**
 * Saves the way back on each booking's plan (S3). A pickup with no address
 * given takes the one on People, and refuses when there is none. One batch per
 * save (PF9); in a synced group each plan's stack is written (PF5).
 */
export async function saveReturn(
	db: Db,
	orgId: string,
	by: string,
	bookingKeys: string[],
	r: { how: ReturnHow; where: string | null },
	opts: Options = {}
): Promise<PlanResult> {
	const now = opts.now ?? new Date();
	const sent = { queued: false };
	const result = await inGroup(db, orgId, async (t): Promise<PlanResult> => {
		const found = await bookingsFor(t, orgId, bookingKeys);
		if (!found.ok) return found;
		const { group, bookings, person } = found;
		const scoped = forOrg(t, orgId);
		const plans = await scoped.select(schema.sheet_plan, inArray(schema.sheet_plan.booking_key, bookings.map((b) => b.source_key)));
		if (plans.length !== bookings.length) return { ok: false, why: 'Answer the sheets question first.' };
		let where = r.how === 'pickup' || r.how === 'dropoff' ? text(r.where) : null;
		if (r.how === 'pickup' && !where) where = homeOf(person);
		if (r.how === 'pickup' && !where) return { ok: false, why: 'We need an address to come to.' };

		const who = { by, batch: newBatch() };
		const words = `Way back for ${shortName(person.name)}: ${returnLine(r.how, where)}.`;
		let first: string | null = null;
		for (const p of plans) {
			const upd = await updateTracked(t, orgId, { ...who, words }, 'sheet_plan', p.id, { return_how: r.how, return_where: where });
			if (upd) first ??= upd.change;
		}
		if (await syncStacks(t, orgId, group.mode, plans.map((p) => p.stack_id))) sent.queued = true;
		if (!first) throw new Error('a way back wrote no history line');
		return { ok: true, words: `Saved. ${words}`, change: first };
	});
	if (sent.queued) await flush(db, orgId, now, opts.writer);
	return result;
}

/** A person's plans, oldest answer first. */
export async function plansFor(db: Db, orgId: string, personKey: string): Promise<SheetPlanRow[]> {
	const rows = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.person_key, personKey));
	return rows.sort((a, b) => a.answered_at.getTime() - b.answered_at.getTime() || a.shift_key.localeCompare(b.shift_key));
}

/** A booking's plan, or null. */
export async function planFor(db: Db, orgId: string, bookingKey: string): Promise<SheetPlanRow | null> {
	const [row] = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookingKey));
	return row ?? null;
}

/** The stack a booking's plan is on, or null. */
export async function stackOf(db: Db, orgId: string, bookingKey: string): Promise<StackRow | null> {
	const plan = await planFor(db, orgId, bookingKey);
	if (!plan?.stack_id) return null;
	const [row] = await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id));
	return row ?? null;
}

/**
 * Moves a booking's plan and report to its new key, in the caller's
 * transaction, as a re-key moves the rest of the booking (11). System state,
 * not tracked. A row already under the new key is left as it is, so nothing is
 * copied over it.
 */
export async function moveBookingKey(t: Db, orgId: string, from: string, to: string): Promise<void> {
	if (from === to) return;
	const scoped = forOrg(t, orgId);
	for (const table of [schema.sheet_plan, schema.shift_report] as const) {
		const there = await scoped.select(table, eq(table.booking_key, to));
		if (there.length > 0) continue;
		await scoped.update(table, { booking_key: to }, eq(table.booking_key, from));
	}
}
