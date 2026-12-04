import { and, eq, inArray } from 'drizzle-orm';
import { shiftEnd } from '../../workbook/cells';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { mondayOf, shortName, weekday } from '../../schedule/dates';
import { describeShifts, type ShiftView } from './schedule';
import { usualOn } from '../../schedule/fit';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const NAMES = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const QUAD: Record<string, string> = { nw: 'northwest', ne: 'northeast', se: 'southeast', sw: 'southwest' };
const area = (s: string | null | undefined) => {
	const t = (s ?? '').trim().toLowerCase();
	return QUAD[t] ?? t;
};

export type Fit = {
	key: string;
	name: string;
	phone: string | null;
	email: string | null;
	reasons: string[];
	labels: string[];
	score: number;
	/** On this shift already, pencilled in. */
	pencilled: string | null;
	lastHelped: string | null;
};

/** One shift and the people who could fill it, best fit first. */
export async function whoFits(db: Db, orgId: string, shiftKey: string) {
	const scoped = forOrg(db, orgId);
	const [s] = await scoped.select(schema.shift, eq(schema.shift.source_key, shiftKey));
	if (!s) return null;
	const [view] = await describeShifts(db, orgId, [s], { seesPrivate: true });
	if (!view) return null;
	const [people, availability, bookings, shifts, labels, links, place] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.archived, false)),
		scoped.select(schema.availability, eq(schema.availability.week_of, mondayOf(s.date))),
		scoped.select(schema.booking),
		scoped.select(schema.shift),
		scoped.select(schema.label),
		scoped.select(schema.person_label),
		s.place_key ? scoped.select(schema.place, eq(schema.place.source_key, s.place_key)) : Promise.resolve([])
	]);
	const shiftOf = new Map(shifts.map((x) => [x.source_key, x]));
	const dayIndex = weekday(s.date) - 1;
	const placeArea = area(place[0]?.quadrant ?? place[0]?.area);
	const fits: Fit[] = [];
	for (const p of people) {
		const mine = bookings.filter((b) => b.person_key === p.source_key);
		const holding = mine.filter((b) => HOLDS_SPOT.includes(b.state));
		const here = holding.find((b) => b.shift_key === s.source_key);
		if (here && here.state !== 'pencilled') continue;
		const busy = holding.some((b) => {
			const o = shiftOf.get(b.shift_key);
			return o && o.source_key !== s.source_key && o.date === s.date && o.start_time < shiftEnd(s.start_time, s.end_time) && s.start_time < shiftEnd(o.start_time, o.end_time);
		});
		if (busy) continue;
		const reasons: string[] = [];
		let score = 0;
		const av = availability.find((a) => a.person_key === p.source_key);
		if (av?.[DAYS[dayIndex]]) {
			reasons.push(`Told you: free ${NAMES[dayIndex].replace(/^./, (c) => c.toUpperCase())}${av.times_they_can_do ? `, ${av.times_they_can_do}` : ''}`);
			score += 5;
		}
		if (usualOn(p.usual_days, dayIndex)) {
			reasons.push(`Usually does ${p.usual_days}`);
			score += 3;
		}
		const theirAreas = [
			area(p.home_quadrant),
			...links
				.filter((l) => l.person_key === p.source_key)
				.map((l) => labels.find((x) => x.id === l.label_id))
				.filter((l) => l?.kind === 'area')
				.map((l) => area(l!.name))
		];
		if (placeArea && theirAreas.includes(placeArea)) {
			reasons.push(`Will go to ${place[0]?.quadrant ?? place[0]?.area}`);
			score += 2;
		}
		if (p.is_new) {
			reasons.push('New. No shift yet');
			score += 1;
		}
		const worked = mine
			.map((b) => shiftOf.get(b.shift_key)?.date)
			.filter((d): d is string => !!d && d < s.date)
			.sort()
			.pop();
		if (!reasons.length && !here) continue;
		const mineLabels = links
			.filter((l) => l.person_key === p.source_key)
			.map((l) => labels.find((x) => x.id === l.label_id))
			.filter((l) => l?.kind === 'good-to-know')
			.map((l) => l!.name);
		fits.push({
			key: p.source_key,
			name: p.name ?? p.email ?? 'No name',
			phone: p.phone,
			email: p.email,
			reasons,
			labels: mineLabels,
			score: here ? 100 : score,
			pencilled: here?.source_key ?? null,
			lastHelped: worked ?? null
		});
	}
	fits.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
	return { shift: view as ShiftView, fits, opened: await opened(db, orgId, s.source_key, bookings, people) };
}

export type Opened = { who: string; when: Date; why: string | null };

/**
 * Who cancelled on this shift last, when, and why. The time is when the person
 * answered, or the history line that cancelled it. A workbook row carries no time,
 * so a cancellation with none is left out. `why` is the booking's note.
 */
async function opened(
	db: Db,
	orgId: string,
	shiftKey: string,
	bookings: (typeof schema.booking.$inferSelect)[],
	people: (typeof schema.person.$inferSelect)[]
): Promise<Opened | null> {
	const cancelled = bookings.filter((b) => b.shift_key === shiftKey && b.state === 'cancelled');
	if (!cancelled.length) return null;
	const lines = await forOrg(db, orgId).select(
		schema.change,
		and(eq(schema.change.table_name, 'booking'), inArray(schema.change.record_key, cancelled.map((b) => b.source_key)))
	);
	const timed = cancelled
		.map((b) => {
			const line = lines
				.filter((l) => l.record_key === b.source_key && !l.undone_at && (l.after as { state?: string } | null)?.state === 'cancelled')
				.sort((x, y) => y.at.getTime() - x.at.getTime())[0];
			return { b, when: b.answered_at ?? line?.at ?? null };
		})
		.filter((x): x is { b: (typeof cancelled)[number]; when: Date } => x.when !== null)
		.sort((x, y) => y.when.getTime() - x.when.getTime());
	const last = timed[0];
	if (!last) return null;
	const name = people.find((p) => p.source_key === last.b.person_key)?.name ?? null;
	const why = (last.b.notes ?? '').trim().replace(/[.\s]+$/, '');
	return { who: shortName(name), when: last.when, why: why || null };
}

