import { eq } from 'drizzle-orm';
import { shiftEnd } from '../../workbook/cells';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, shortName, todayIn, zonedInstant } from '../../schedule/dates';
import { deleteTracked, inGroup, insertTracked, updateTracked } from './history';
import { HANDOFF_KINDS } from './petition';
import { sheetsOutFrom } from '../../schedule/handoffs';
import { shiftsBetween } from './schedule';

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
 * person held. Saving again with the sheets still with them takes that handoff off;
 * a sheets question that was never asked leaves it as it is. The note goes on the shift: an empty note clears it, a null
 * note leaves it.
 */
export async function saveAfter(
	db: Db,
	orgId: string,
	by: string,
	shiftKey: string,
	entries: AfterEntry[],
	note: string | null
) {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, shiftKey));
		const bookings = (await scoped.select(schema.booking, eq(schema.booking.shift_key, shiftKey))).filter((b) => HOLDS_SPOT.includes(b.state));
		const people = await scoped.select(schema.person);
		let last: string | undefined;
		for (const b of bookings) {
			const e = entries.find((x) => x.bookingKey === b.source_key);
			const person = people.find((p) => p.source_key === b.person_key);
			const name = shortName(person?.name);
			const set = e
				? { attendance: e.attendance, plus_one: e.plusOne, signatures: e.signatures, after_done: true }
				: { after_done: true };
			const words = e?.attendance === 'no-show' ? `${name} didn't show.` : e?.attendance === 'late' ? `${name} came late.` : e?.attendance === 'showed' ? `${name} showed up.` : `${name}: after-shift skipped.`;
			last = (await updateTracked(t, orgId, { by, words }, 'booking', b.source_key, set))?.change ?? last;

			const key = afterHandoffKey(b.source_key);
			const theirs = await scoped.select(schema.handoff, eq(schema.handoff.person_key, b.person_key));
			const earlier = theirs.some((h) => h.source_key === key);
			if (e && e.sheets !== undefined && e.sheets !== 'handed' && e.sheets !== 'dropped' && earlier) {
				// Now still with them, or answered with nothing: the handoff this record wrote before comes off.
				last = (await deleteTracked(t, orgId, { by, words: `Handoff taken off for ${name}: the sheets are still with them.` }, 'handoff', key)) ?? last;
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
				if (earlier) await updateTracked(t, orgId, { by, words: hWords }, 'handoff', key, values);
				else await insertTracked(t, orgId, { by, words: hWords }, 'handoff', { source_key: key, source_row: 0, person_key: b.person_key, ...values });
			}
		}
		// A null note leaves the saved one as it is; an empty one clears it.
		const clean = note === null ? (shift?.after_note ?? null) : note.trim() || null;
		if (shift && clean !== shift.after_note) {
			const done = await updateTracked(t, orgId, { by, words: clean ? 'Shift note saved.' : 'Shift note cleared.' }, 'shift', shiftKey, { after_note: clean });
			last = done?.change ?? last;
		}
		return { words: 'Saved. The after-shift record is written.', change: last };
	});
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
