import { and, eq, inArray } from 'drizzle-orm';
import { shiftEnd } from '../../workbook/cells';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, mondayOf, shortName, todayIn, zonedInstant } from '../../schedule/dates';
import { clearsNew, stillNew } from '../../schedule/personWords';
import { describeShifts, shiftsBetween, type ShiftView } from './schedule';
import { wardOf, wardsIn } from '../../schedule/wards';
import { fitScore, type FitPerson } from '../../schedule/fit';
import { priorityOfSpot, priorityRank, type PriorityKind } from '../../schedule/priorities';
import { loadPrioritySource } from './priorities';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

export type Fit = {
	key: string;
	name: string;
	phone: string | null;
	email: string | null;
	reasons: string[];
	labels: string[];
	score: number;
	/** Still New, by the one rule People, the person page and the schedule use. */
	isNew: boolean;
	/** On this shift already, pencilled in. */
	pencilled: string | null;
	lastHelped: string | null;
};

export type Fits = { strong: Fit[]; could: Fit[]; other: Fit[] };

/**
 * One shift and the people who could fill it, in three groups (strong, could
 * work, everyone else), each by score then name. A pencilled person comes first
 * in their group. In everyone else, a recent "Can't help now" comes last.
 */
export async function whoFits(db: Db, orgId: string, shiftKey: string, zone: string, opts: { today?: string; now?: Date } = {}) {
	const now = opts.now ?? new Date();
	const today = opts.today ?? todayIn(zone, now);
	const scoped = forOrg(db, orgId);
	const [s] = await scoped.select(schema.shift, eq(schema.shift.source_key, shiftKey));
	if (!s) return null;
	const [view] = await describeShifts(db, orgId, [s], { seesPrivate: true }, zone, now);
	if (!view) return null;
	const [people, availability, bookings, shifts, labels, links, place, contacts] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.archived, false)),
		scoped.select(schema.availability, eq(schema.availability.week_of, mondayOf(s.date))),
		scoped.select(schema.booking),
		scoped.select(schema.shift),
		scoped.select(schema.label),
		scoped.select(schema.person_label),
		s.place_key ? scoped.select(schema.place, eq(schema.place.source_key, s.place_key)) : Promise.resolve([]),
		scoped.select(schema.contact)
	]);
	const shiftOf = new Map(shifts.map((x) => [x.source_key, x]));
	const area = place[0]?.quadrant ?? null;
	const ward = wardOf(place[0]?.area);
	const tiers: Fits = { strong: [], could: [], other: [] };
	const noRecently = new Set<string>();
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
		const av = availability.find((a) => a.person_key === p.source_key);
		const logged = contacts.filter((c) => c.person_key === p.source_key);
		const cantHelp = logged.filter((c) => c.kind === 'cant-help').sort((x, y) => y.at.getTime() - x.at.getTime())[0]?.at ?? null;
		const isNew = stillNew({
			isNew: p.is_new,
			contacts: logged.length,
			heldOrPast: mine.filter((b) => clearsNew(b, shiftOf.get(b.shift_key)?.date, today)).length
		});
		const { score, reasons, tier, recentNo } = fitScore(
			{
				key: p.source_key,
				isNew,
				freeDays: DAYS.filter((d) => av?.[d]),
				freeTimes: av?.times_they_can_do ?? '',
				areas: [
					p.home_quadrant ?? '',
					...links
						.filter((l) => l.person_key === p.source_key)
						.map((l) => labels.find((x) => x.id === l.label_id))
						.filter((l) => l?.kind === 'area')
						.map((l) => l!.name)
				],
				wards: wardsIn(p.wants_to_petition_near),
				usualDays: p.usual_days ? [p.usual_days] : [],
				cantHelpSince: cantHelp
			},
			{ key: s.source_key, date: s.date, start: s.start_time, end: s.end_time, area, ward },
			now
		);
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
		if (recentNo) noRecently.add(p.source_key);
		tiers[tier].push({
			key: p.source_key,
			name: p.name ?? p.email ?? 'No name',
			phone: p.phone,
			email: p.email,
			reasons,
			labels: mineLabels,
			score,
			isNew,
			pencilled: here?.source_key ?? null,
			lastHelped: worked ?? null
		});
	}
	for (const list of Object.values(tiers))
		list.sort(
			(a, b) =>
				Number(!!b.pencilled) - Number(!!a.pencilled) ||
				Number(noRecently.has(a.key)) - Number(noRecently.has(b.key)) ||
				b.score - a.score ||
				a.name.localeCompare(b.name)
		);
	return { shift: view as ShiftView, area, ...tiers, opened: await opened(db, orgId, s.source_key, bookings, people) };
}

export type Opened = { who: string | null; when: Date; why: string | null };

/**
 * Who cancelled on this shift last, when, and why. The time is when the person
 * answered, or the history line that cancelled it. A workbook row carries no time,
 * so a cancellation with none is left out. `why` is the booking's note.
 * A swap is no cancel: when only swaps opened the spot, `who` and `why` are null.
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
	const last = timed.find((x) => x.b.cancel_reason !== 'swapped') ?? timed[0];
	if (!last) return null;
	if (last.b.cancel_reason === 'swapped') return { who: null, when: last.when, why: null };
	const name = people.find((p) => p.source_key === last.b.person_key)?.name ?? null;
	const why = (last.b.notes ?? '').trim().replace(/[.\s]+$/, '');
	return { who: shortName(name), when: last.when, why: why || null };
}


export type Spot = { shiftKey: string; where: string; date: string; start: string; end: string; open: number; reasons: string[]; score: number; priority: PriorityKind };

/**
 * Open spots that suit one person, best fit first, then soonest. A spot fits
 * when the person told the group the day, usually does that day, or will go to
 * that part of town; being New alone is not a fit. Spots the person already
 * holds, or that overlap a shift they hold, are left out, and so are shifts
 * that have already started.
 */
export async function spotsFor(
	db: Db,
	orgId: string,
	personKey: string,
	today: string,
	zone: string,
	opts: { days?: number; limit?: number; now?: Date } = {}
): Promise<Spot[]> {
	const now = opts.now ?? new Date();
	const scoped = forOrg(db, orgId);
	const [p] = await scoped.select(schema.person, eq(schema.person.source_key, personKey));
	if (!p) return [];
	const [shifts, availability, bookings, allShifts, labels, links, places, contacts, prioritySource] = await Promise.all([
		shiftsBetween(db, orgId, today, addDays(today, opts.days ?? 14), { seesPrivate: true }, zone),
		scoped.select(schema.availability, eq(schema.availability.person_key, personKey)),
		scoped.select(schema.booking, eq(schema.booking.person_key, personKey)),
		scoped.select(schema.shift),
		scoped.select(schema.label),
		scoped.select(schema.person_label, eq(schema.person_label.person_key, personKey)),
		scoped.select(schema.place),
		scoped.select(schema.contact, eq(schema.contact.person_key, personKey)),
		loadPrioritySource(db, orgId, today)
	]);
	const shiftOf = new Map(allShifts.map((x) => [x.source_key, x]));
	const holding = bookings.filter((b) => HOLDS_SPOT.includes(b.state));
	const heldKeys = new Set(holding.map((b) => b.shift_key));
	const placeArea = new Map(places.map((x) => [x.source_key, { quadrant: x.quadrant ?? null, ward: wardOf(x.area) }]));
	const areas = [
		p.home_quadrant ?? '',
		...links.map((l) => labels.find((x) => x.id === l.label_id)).filter((l) => l?.kind === 'area').map((l) => l!.name)
	];
	const cantHelp = contacts.filter((c) => c.kind === 'cant-help').sort((a, b) => b.at.getTime() - a.at.getTime())[0]?.at ?? null;
	const out: Spot[] = [];
	for (const s of shifts) {
		if (s.open <= 0 || !s.where.offered || heldKeys.has(s.key)) continue;
		// A shift that has already started, in the group's zone, is no spot to offer.
		if (zonedInstant(s.date, s.start, zone) <= now) continue;
		const end = shiftEnd(s.start, s.end);
		const busy = holding.some((b) => {
			const o = shiftOf.get(b.shift_key);
			return o && o.date === s.date && o.start_time < end && s.start < shiftEnd(o.start_time, o.end_time);
		});
		if (busy) continue;
		const week = availability.find((a) => a.week_of === mondayOf(s.date));
		const person: FitPerson = {
			key: personKey,
			isNew: false,
			freeDays: DAYS.filter((d) => week?.[d]),
			freeTimes: week?.times_they_can_do ?? '',
			areas,
			wards: wardsIn(p.wants_to_petition_near),
			usualDays: p.usual_days ? [p.usual_days] : [],
			cantHelpSince: cantHelp
		};
		const { score, reasons } = fitScore(person, {
			key: s.key,
			date: s.date,
			start: s.start,
			end: s.end,
			area: s.where.kind === 'place' ? (placeArea.get(s.where.key)?.quadrant ?? null) : null,
			ward: s.where.kind === 'place' ? (placeArea.get(s.where.key)?.ward ?? null) : null
		});
		if (!reasons.length) continue;
		out.push({ shiftKey: s.key, where: s.where.name, date: s.date, start: s.start, end: s.end, open: s.open, reasons, score, priority: priorityOfSpot(prioritySource, s.where.name, s.date) });
	}
	out.sort(
		(a, b) =>
			priorityRank(a.priority) - priorityRank(b.priority) ||
			b.score - a.score ||
			a.date.localeCompare(b.date) ||
			a.start.localeCompare(b.start)
	);
	const priorityCount = out.filter((s) => s.priority !== null).length;
	return out.slice(0, Math.max(opts.limit ?? 5, priorityCount));
}
