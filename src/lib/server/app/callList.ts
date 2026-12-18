import { inArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, mondayOf, weekday } from '../../schedule/dates';
import { shiftEnd } from '../../workbook/cells';
import { bestSpot, callTier, choicePriority, contactFlags, TIERS, timesFit, usualOn, type ContactFlags, type SpotChoice, type Tier } from '../../schedule/fit';
import { priorityOfSpot, priorityRank, type PriorityKind } from '../../schedule/priorities';
import { loadPrioritySource } from './priorities';
import { peopleList, type PersonRow } from './people';
import { shiftsBetween, type ShiftView } from './schedule';

/** The call list and the open spots board look this far ahead, as the Home tab does. */
export const AHEAD_DAYS = 14;

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const HOLDS = new Set(['pencilled', 'booked', 'confirmed']);
const SAID_NO_STATUSES = new Set(['no', 'currently uninterested']);
const normStatus = (s: string | null) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** One open spot, and how a person fits it. */
export type FitSpot = SpotChoice & { end: string; where: string; open: number };

type Fitter = {
	key: string;
	row: PersonRow;
	usualDays: string | null;
	saidNo: boolean;
	hasAvailability: boolean;
	fits: FitSpot[];
	nextShift: { date: string; where: string } | null;
};

/**
 * Everything the call list and the open spots board share: the open shifts in
 * the next 14 days, each person who could be asked, and which of those shifts
 * each person fits. One pass, one rule (`src/lib/schedule/fit.ts`).
 */
export async function fitContext(db: Db, orgId: string, today: string, zone: string, now: Date = new Date()) {
	const to = addDays(today, AHEAD_DAYS - 1);
	const scoped = forOrg(db, orgId);
	const shifts = await shiftsBetween(db, orgId, today, to, { seesPrivate: true }, zone);
	// Only spots offered for booking: a place with Send volunteers unticked offers none.
	const open = shifts.filter((s) => s.open > 0 && s.where.offered).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
	const mondays = [...new Set([today, to].flatMap((d) => [mondayOf(d)]).concat(open.map((s) => mondayOf(s.date))))];
	const [rows, people, availability, priorities] = await Promise.all([
		peopleList(db, orgId, zone, today, now),
		scoped.select(schema.person),
		mondays.length ? scoped.select(schema.availability, inArray(schema.availability.week_of, mondays)) : Promise.resolve([]),
		loadPrioritySource(db, orgId, today)
	]);
	const record = new Map(people.map((p) => [p.source_key, p]));
	const priorityOf = (s: ShiftView): PriorityKind => priorityOfSpot(priorities, s.where.name, s.date);
	const isStar = (s: ShiftView) => priorityOf(s) !== null;
	// Who holds a spot when, to leave out anyone already busy at that time.
	const holding = new Map<string, { date: string; start: string; end: string; where: string }[]>();
	for (const s of shifts)
		for (const p of s.people)
			if (HOLDS.has(p.state)) {
				const list = holding.get(p.personKey) ?? [];
				list.push({ date: s.date, start: s.start, end: shiftEnd(s.start, s.end), where: s.where.name });
				holding.set(p.personKey, list);
			}
	const busyAt = (personKey: string, s: ShiftView) =>
		(holding.get(personKey) ?? []).some((h) => h.date === s.date && h.start < shiftEnd(s.start, s.end) && s.start < h.end);

	const fitters: Fitter[] = [];
	for (const row of rows) {
		const p = record.get(row.key);
		// Staff (Volunteer prospect N) are not called, as on the Home tab.
		if (!p || p.volunteer_prospect === false) continue;
		// Away counts as staff until the date passes, as on the Home tab.
		if (p.away_until && p.away_until >= today) continue;
		const mine = availability.filter((a) => a.person_key === row.key);
		const fits: FitSpot[] = [];
		for (const s of open) {
			if (busyAt(row.key, s) || s.people.some((x) => x.personKey === row.key)) continue;
			const d = weekday(s.date) - 1;
			const av = mine.find((a) => a.week_of === mondayOf(s.date));
			const free = av?.[DAYS[d]] === true;
			// Free that day only counts as ticked, the surest, when their times fit the start.
			const ticked = free && timesFit(av?.times_they_can_do ?? '', s.start);
			const usual = usualOn(p.usual_days, d);
			if (!free && !usual) continue;
			const priority = priorityOf(s);
			fits.push({ shiftKey: s.key, date: s.date, start: s.start, end: s.end, where: s.where.name, open: s.open, ticked, usual, star: priority !== null, priority });
		}
		const next = (holding.get(row.key) ?? []).filter((h) => h.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))[0];
		fitters.push({
			key: row.key,
			row,
			usualDays: p.usual_days,
			saidNo: SAID_NO_STATUSES.has(normStatus(p.status)),
			hasAvailability: mine.some((a) => DAYS.some((d) => a[d])),
			fits,
			nextShift: next ? { date: next.date, where: next.where } : null
		});
	}
	return { today, to, open, fitters, isStar, priorityOf };
}

export type CallRow = {
	key: string;
	name: string;
	phone: string | null;
	email: string | null;
	flags: ContactFlags;
	status: string | null;
	isNew: boolean;
	lastContact: string | null;
	nextStep: string | null;
	usualDays: string | null;
	tier: Tier;
	best: FitSpot | null;
	/** The other open spots that fit, best first. */
	more: FitSpot[];
	nextShift: { date: string; where: string } | null;
};

/**
 * Who to call, best call first, as the Home tab's section 5: ticked free for an
 * open spot, then a priority on their usual days, then their usual days, then
 * people with no contact details and no usual days, then people whose days are
 * unknown, then the booked, then those who said no. Within a group, people who
 * can be reached come first, then new people, then the soonest spot.
 */
export function callRows(ctx: Awaited<ReturnType<typeof fitContext>>): CallRow[] {
	const rows = ctx.fitters.map((f): CallRow => {
		const flags = contactFlags(f.row.phone, f.row.email);
		const best = bestSpot(f.fits);
		const reachable = !flags.phoneMissing || !flags.emailMissing;
		const tier = callTier({
			best,
			booked: !!f.nextShift,
			saidNo: f.saidNo,
			reachable,
			usualDays: !!(f.usualDays ?? '').trim(),
			knowsDays: !!(f.usualDays ?? '').trim() || f.hasAvailability
		});
		const ordered = best ? [best, ...f.fits.filter((x) => x !== best).sort((a, b) => Number(b.ticked) - Number(a.ticked) || priorityRank(choicePriority(a)) - priorityRank(choicePriority(b)) || a.date.localeCompare(b.date) || a.start.localeCompare(b.start))] : [];
		return {
			key: f.key,
			name: f.row.name,
			phone: f.row.phone,
			email: f.row.email,
			flags,
			status: f.row.status,
			isNew: f.row.isNew,
			lastContact: f.row.lastContact,
			nextStep: f.row.nextStep,
			usualDays: f.usualDays,
			tier,
			best,
			more: ordered.slice(1),
			nextShift: f.nextShift
		};
	});
	const reach = (r: CallRow) => (!r.flags.phoneMissing || !r.flags.emailMissing ? 0 : 1);
	return rows.sort(
		(a, b) =>
			TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) ||
			reach(a) - reach(b) ||
			priorityRank(a.best ? choicePriority(a.best) : null) - priorityRank(b.best ? choicePriority(b.best) : null) ||
			Number(b.isNew) - Number(a.isNew) ||
			(a.best?.date ?? a.nextShift?.date ?? '').localeCompare(b.best?.date ?? b.nextShift?.date ?? '') ||
			a.name.localeCompare(b.name)
	);
}

export async function callList(db: Db, orgId: string, today: string, zone: string, now: Date = new Date()) {
	return callRows(await fitContext(db, orgId, today, zone, now));
}

/** One open shift on the board: how many could fill it, by how sure. */
export type BoardCell = {
	shiftKey: string;
	date: string;
	start: string;
	end: string;
	open: number;
	spots: number;
	star: boolean;
	priority: PriorityKind;
	ticked: number;
	usual: number;
	/** The first few names that fit, best first, for the cell's title. */
	names: string[];
};

/** Places down the side, days across: the next 14 days' open spots, a priority twice (★◆), then ★, then ◆ priority places first. */
export function openBoard(ctx: Awaited<ReturnType<typeof fitContext>>) {
	const days = Array.from({ length: AHEAD_DAYS }, (_, i) => addDays(ctx.today, i));
	const places = new Map<string, { key: string; name: string; star: boolean; priority: PriorityKind; quadrant: string | null; cells: BoardCell[] }>();
	for (const s of ctx.open) {
		const place = places.get(s.where.key) ?? { key: s.where.key, name: s.where.name, star: false, priority: null, quadrant: s.where.quadrant ?? null, cells: [] };
		const who = ctx.fitters
			.filter((f) => !f.saidNo)
			.map((f) => ({ f, fit: f.fits.find((x) => x.shiftKey === s.key) }))
			.filter((x): x is { f: Fitter; fit: FitSpot } => !!x.fit)
			.sort((a, b) => Number(b.fit.ticked) - Number(a.fit.ticked) || a.f.row.name.localeCompare(b.f.row.name));
		const priority = ctx.priorityOf(s);
		const star = priority !== null;
		if (priorityRank(priority) < priorityRank(place.priority)) place.priority = priority;
		place.star ||= star;
		place.cells.push({
			shiftKey: s.key,
			date: s.date,
			start: s.start,
			end: s.end,
			open: s.open,
			spots: s.spots,
			star,
			priority,
			ticked: who.filter((x) => x.fit.ticked).length,
			usual: who.filter((x) => !x.fit.ticked).length,
			names: who.slice(0, 4).map((x) => x.f.row.name)
		});
		places.set(s.where.key, place);
	}
	const rows = [...places.values()].sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || a.name.localeCompare(b.name));
	const cells = rows.flatMap((r) => r.cells);
	return {
		days,
		rows,
		openSpots: cells.reduce((n, c) => n + c.open, 0),
		prioritySpots: cells.filter((c) => c.priority !== null).reduce((n, c) => n + c.open, 0),
		nobodyFree: cells.filter((c) => c.ticked + c.usual === 0).reduce((n, c) => n + c.open, 0)
	};
}
