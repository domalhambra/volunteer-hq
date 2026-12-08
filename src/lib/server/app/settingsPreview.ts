import type { Db } from '../db/client';
import type * as schema from '../db/schema';
import { addDays, dateWords, timeWords, todayIn } from '../../schedule/dates';
import { headlineOf, homeNumbers } from './homeNumbers';
import { petitionState } from './petition';
import { shiftsBetween, type ShiftView } from './schedule';

type Group = typeof schema.org.$inferSelect;

/** One shift as a viewer would read it: short names only, no phones or addresses. */
const shiftLine = (s: ShiftView) => ({
	date: s.date,
	day: dateWords(s.date),
	time: timeWords(s.start, s.end),
	where: s.where.name,
	names: s.people.map((p) => p.short),
	open: s.open
});

/**
 * What the "What this changes" previews draw from: the group's own next shift, its next private
 * event, its signature count, and the time now. Nothing made up; a preview with no data says so.
 */
export async function previewOf(db: Db, group: Group, now: Date) {
	const today = todayIn(group.time_zone, now);
	const shifts = (await shiftsBetween(db, group.id, today, addDays(today, 28), { seesPrivate: true }, group.time_zone, now)).sort(
		(a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start)
	);
	const open = shifts.find((s) => !s.where.private) ?? null;
	const hidden = shifts.find((s) => s.where.private) ?? null;
	const home = await homeNumbers(db, group, now);
	// The Petition page's rule: Home's count when there is one, else the handoff count.
	const state = group.petition_on ? await petitionState(db, group, now) : null;
	const headline = headlineOf(home, state?.goal ?? null, state?.numbers.inHand ?? null);
	return {
		today,
		now: now.toISOString(),
		shift: open ? shiftLine(open) : null,
		privateShift: hidden ? { day: dateWords(hidden.date), where: hidden.where.name } : null,
		/** The first name of someone on the next shift, for the call script preview. */
		callee: open?.people[0]?.name.trim().split(/\s+/)[0] || null,
		signatures: headline.total
	};
}
