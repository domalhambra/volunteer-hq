import { and, eq, isNull } from 'drizzle-orm';
import { shiftEnd } from '../../workbook/cells';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, shortName, todayIn, whenPhrase, zonedInstant } from '../../schedule/dates';
import { deleteTracked, inGroup, insertTracked, newBatch, updateTracked } from './history';
import { HANDOFF_KINDS, callOffPickup, firstName, retrieverOf, takeReceipt } from './petition';
import { sheetsOutFrom } from '../../schedule/handoffs';
import { returnLine } from '../../schedule/sheets';
import { shiftsBetween } from './schedule';
import { flush } from './book';
import { queueOwnRow } from '../sync/outbox';

type Booking = typeof schema.booking.$inferSelect;
type Report = typeof schema.shift_report.$inferSelect;

/**
 * The volunteer's report above a person's card on `/after` (8.5): "Finley's
 * signature collection report: went, 34 signatures, pick up from 12 Sample
 * St NE after 5 pm". Only what the report says, in order: went or not, the
 * count, the way back with the time as typed.
 */
export function reportSummary(name: string | null, r: Pick<Report, 'went' | 'signatures' | 'return_how' | 'return_where' | 'return_when'>): string {
	const parts: string[] = [r.went === 'no' ? 'did not go' : 'went'];
	if (r.went !== 'no') {
		if (r.signatures !== null) parts.push(`${r.signatures} ${r.signatures === 1 ? 'signature' : 'signatures'}`);
		const way =
			r.return_how === 'handover' && r.return_where
				? `hands them to ${r.return_where}`
				: r.return_how === 'keep'
					? 'keeps them for a later shift'
					: returnLine(r.return_how, r.return_where)?.replace(/^After: /, '');
		if (way) parts.push([way, r.return_when?.trim() ? whenPhrase(r.return_when) : null].filter(Boolean).join(' '));
	}
	return `${firstName(name)}'s signature collection report: ${parts.join(', ')}`;
}

export type AfterEntry = {
	bookingKey: string;
	attendance: 'showed' | 'late' | 'no-show' | null;
	plusOne: boolean;
	signatures: number | null;
	/**
	 * Where the sheets are now: still with them, handed to the organizer, or left at a drop spot.
	 * Undefined means the question was never asked (the petition is off): the handoff stays as it is.
	 */
	sheets?: 'kept' | 'handed' | 'dropped' | null;
	dropWhere: string | null;
};

/** The handoff an after-record writes for one booking. One per booking, so saving again changes it. */
export const afterHandoffKey = (bookingKey: string) => `app:after:${bookingKey}`;

/**
 * Saves who showed up, came late or didn't show, with +1 and signatures (screen 24).
 * Sheets handed to the organizer write a "Picked up" handoff; sheets left at a
 * drop spot write "Left at a drop spot" with where. Both carry the sheets the
 * person held, and both are the organizer confirming receipt (8.5, C1): the
 * first time, `takeReceipt` sets the Retriever, moves the count to In field
 * hands and closes the stack (PF8). Saving again with the sheets still with them takes that handoff off,
 * and the receipt with it; a sheets question that was never asked leaves it
 * as it is. The note goes on the shift: an empty note clears it, a null note
 * leaves it. One batch (PF9).
 */
export async function saveAfter(
	db: Db,
	orgId: string,
	by: string,
	shiftKey: string,
	entries: AfterEntry[],
	note: string | null
) {
	let queued = false;
	const now = new Date();
	const result = await inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, shiftKey));
		const bookings = (await scoped.select(schema.booking, eq(schema.booking.shift_key, shiftKey))).filter((b) => HOLDS_SPOT.includes(b.state));
		const people = await scoped.select(schema.person);
		const who = { by, batch: newBatch() };
		let retriever: string | null = null;
		let last: string | undefined;
		for (const b of bookings) {
			const e = entries.find((x) => x.bookingKey === b.source_key);
			const person = people.find((p) => p.source_key === b.person_key);
			const name = shortName(person?.name);
			const set = e
				? { attendance: e.attendance, plus_one: e.plusOne, signatures: e.signatures, after_done: true }
				: { after_done: true };
			const words = e?.attendance === 'no-show' ? `${name} didn't show.` : e?.attendance === 'late' ? `${name} came late.` : e?.attendance === 'showed' ? `${name} showed up.` : `${name}: after-shift skipped.`;
			const saved = await updateTracked(t, orgId, { ...who, words }, 'booking', b.source_key, set);
			last = saved?.change ?? last;
			const booking = (saved?.after ?? b) as Booking;
			// A synced group: the after-shift report writes Shifts Status (2026-12-08), only over a held word (STATUS_OVER, 2026-12-09).
			if (e?.attendance) {
				const own = await queueOwnRow(t, orgId, b.source_key, { Status: e.attendance === 'no-show' ? 'No-show' : 'Went' });
				if (own.queued.length > 0) queued = true;
			}

			const key = afterHandoffKey(b.source_key);
			const theirs = await scoped.select(schema.handoff, eq(schema.handoff.person_key, b.person_key));
			const earlier = theirs.some((h) => h.source_key === key);
			// Received already by another receipt (Got them, the keeper's, a Retriever typed before the move): the card shows who has them, and the sheets answer writes nothing.
			if (filled(booking.retriever) && !earlier) continue;
			if (e && e.sheets !== undefined && e.sheets !== 'handed' && e.sheets !== 'dropped' && earlier) {
				// Now still with them, or answered with nothing: the handoff this record wrote before comes off, and its receipt.
				last = (await deleteTracked(t, orgId, { ...who, words: `Handoff taken off for ${name}: the sheets are still with them.` }, 'handoff', key)) ?? last;
				if (await madeHere(t, orgId, booking, key)) await undoReceipt(t, orgId, who, booking, name);
			}
			if (shift && (e?.sheets === 'handed' || e?.sheets === 'dropped')) {
				const out = sheetsOutFrom(theirs.filter((h) => h.source_key !== key));
				const values = {
					date: shift.date,
					what_happened: e.sheets === 'handed' ? HANDOFF_KINDS['picked-up'] : HANDOFF_KINDS['left-at-drop-spot'],
					volunteer: person?.name ?? null,
					handed_by_or_to: e.sheets === 'handed' ? by : null,
					sheets: out > 0 ? out : null,
					signatures: e.signatures,
					where_text: e.sheets === 'dropped' ? e.dropWhere?.trim() || null : null
				};
				const hWords = `Handoff logged for ${name}: ${values.what_happened}.`;
				if (earlier) await updateTracked(t, orgId, { ...who, words: hWords }, 'handoff', key, values);
				else await insertTracked(t, orgId, { ...who, words: hWords }, 'handoff', { source_key: key, source_row: 0, person_key: b.person_key, ...values });
				// The organizer confirming receipt (P1): once, so saving again never moves the count twice.
				if (!filled(booking.retriever)) {
					retriever ??= await retrieverOf(t, orgId, by);
					await takeReceipt(t, orgId, who, booking, retriever, booking.with_circulator ?? e.signatures, now);
					await callOffPickup(t, orgId, who, booking.person_key);
				}
			}
		}
		// A null note leaves the saved one as it is; an empty one clears it.
		const clean = note === null ? (shift?.after_note ?? null) : note.trim() || null;
		if (shift && clean !== shift.after_note) {
			const done = await updateTracked(t, orgId, { ...who, words: clean ? 'Shift note saved.' : 'Shift note cleared.' }, 'shift', shiftKey, { after_note: clean });
			last = done?.change ?? last;
		}
		return { words: 'Saved. The after-shift record is written.', change: last };
	});
	if (queued) await flush(db, orgId, now);
	return result;
}

const filled = (v: string | null | undefined) => (v ?? '').trim() !== '';

/**
 * Whether the booking's Retriever is a receipt this after record made: a
 * history line, not undone, that filled the Retriever in the same batch as a
 * line that wrote the record's handoff. Any other Retriever (Got them, the
 * keeper's, one typed before the move) is never taken back here.
 */
async function madeHere(t: Db, orgId: string, b: Booking, handoffKey: string): Promise<boolean> {
	if (!filled(b.retriever)) return false;
	const scoped = forOrg(t, orgId);
	const c = schema.change;
	const live = (rows: (typeof c.$inferSelect)[]) => rows.filter((l) => !l.undone_at && !l.undoes && l.batch);
	const batches = new Set(live(await scoped.select(c, and(eq(c.table_name, 'handoff'), eq(c.record_key, handoffKey)))).map((l) => l.batch));
	const lines = live(await scoped.select(c, and(eq(c.table_name, 'booking'), eq(c.record_key, b.source_key))));
	return lines.some((l) => batches.has(l.batch) && !filled(l.before?.retriever as string | null) && filled(l.after?.retriever as string | null));
}

/**
 * Takes back the receipt an earlier "Handed to you" or "Left at a drop spot"
 * gave, when the sheets turn out to be still with them: the Retriever is
 * cleared, the count goes back to With circulator, and the stack opens again
 * unless the person has opened another since.
 */
async function undoReceipt(t: Db, orgId: string, who: { by: string; batch: string }, b: Booking, name: string) {
	const scoped = forOrg(t, orgId);
	await updateTracked(t, orgId, { ...who, words: `${name}'s signatures are still with them.` }, 'booking', b.source_key, {
		retriever: null,
		with_circulator: b.with_circulator ?? b.in_field_hands,
		in_field_hands: null
	});
	const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, b.source_key));
	if (!plan?.stack_id) return;
	const st = schema.sheet_stack;
	const [stack] = await scoped.select(st, eq(st.id, plan.stack_id));
	const others = await scoped.select(st, and(eq(st.person_key, b.person_key), isNull(st.closed_at)));
	if (stack?.closed_at && others.length === 0) await updateTracked(t, orgId, { ...who, words: `${name}'s stack of sheets is out again.` }, 'sheet_stack', stack.id, { closed_at: null });
}

/**
 * The shifts that ended in the last 7 days with someone on them and no
 * after-record yet, oldest first: the after-shift queue.
 */
export async function afterQueue(db: Db, orgId: string, zone: string, now: Date) {
	const today = todayIn(zone, now);
	const shifts = await shiftsBetween(db, orgId, addDays(today, -7), today, { seesPrivate: true }, zone);
	return shifts.filter((s) => zonedInstant(s.date, shiftEnd(s.start, s.end), zone) < now && s.people.length > 0 && s.people.some((p) => !p.afterDone));
}

/** Signatures counted on every shift of one date. */
export async function signaturesOn(db: Db, orgId: string, date: string, zone: string) {
	const shifts = await shiftsBetween(db, orgId, date, date, { seesPrivate: true }, zone);
	return shifts.reduce((n, s) => n + s.people.reduce((m, p) => m + (p.signatures ?? 0), 0), 0);
}
