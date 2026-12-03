import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { shortName } from '../../schedule/dates';
import { inGroup, updateTracked } from './history';

export type AfterEntry = {
	bookingKey: string;
	attendance: 'showed' | 'late' | 'no-show' | null;
	plusOne: boolean;
	signatures: number | null;
};

/** Saves who showed up, came late or didn't show, with +1 and signatures (screen 24). */
export async function saveAfter(db: Db, orgId: string, by: string, shiftKey: string, entries: AfterEntry[]) {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const bookings = (await scoped.select(schema.booking, eq(schema.booking.shift_key, shiftKey))).filter((b) => HOLDS_SPOT.includes(b.state));
		const people = await scoped.select(schema.person);
		let last: string | undefined;
		for (const b of bookings) {
			const e = entries.find((x) => x.bookingKey === b.source_key);
			const name = shortName(people.find((p) => p.source_key === b.person_key)?.name);
			const set = e
				? { attendance: e.attendance, plus_one: e.plusOne, signatures: e.signatures, after_done: true }
				: { after_done: true };
			const words = e?.attendance === 'no-show' ? `${name} didn't show.` : e?.attendance === 'late' ? `${name} came late.` : e?.attendance === 'showed' ? `${name} showed up.` : `${name}: after-shift skipped.`;
			last = (await updateTracked(t, orgId, { by, words }, 'booking', b.source_key, set))?.change ?? last;
		}
		return { words: 'Saved. The after-shift record is written.', change: last };
	});
}
