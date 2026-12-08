import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { hiddenPages, hrefShown } from '../../pages';
import { addDays, todayIn } from '../../schedule/dates';
import { rowsToFix } from '../mirror/screens';
import { callRows, fitContext, openBoard } from './callList';
import { shiftsBetween } from './schedule';
import { runsAhead, stackCards } from './stages';
import { fromHome, groupSettings, headlineOf, homeNumbers, stillOut, type Headline } from './homeNumbers';
import { petitionState } from './petition';
import { forOrg } from '../db/scope';

type Group = typeof schema.org.$inferSelect;

/** One count on the Today board. `state` colors it; the words always say it too. */
export type Tile = { key: string; n: number; words: string; sub: string | null; href: string; state: 'act' | 'ask' | 'ready' | 'done' };

/**
 * The Today board: one count per job, in the order the work goes, as the Home
 * tab's section 2. A count that needs action today is red; zero is quiet.
 */
export async function todayBoard(db: Db, group: Group, now: Date = new Date()): Promise<Tile[]> {
	const today = todayIn(group.time_zone, now);
	const settings = await groupSettings(db, group);
	const ctx = await fitContext(db, group.id, today, group.time_zone, now);
	const calls = callRows(ctx);
	const board = openBoard(ctx);
	const soon = await shiftsBetween(db, group.id, today, addDays(today, 2), { seesPrivate: true }, group.time_zone, now);
	const checkIn = soon.flatMap((s) => s.people.filter((p) => p.state === 'booked'));
	const fitting = calls.filter((r) => r.best && r.tier !== 'booked' && r.tier !== 'said-no');
	const fresh = calls.filter((r) => r.isNew && !r.lastContact);
	const noPhone = calls.filter((r) => r.tier !== 'said-no' && (r.flags.phoneMissing || r.flags.phoneCheck));
	const quiet = (n: number, s: Tile['state']): Tile['state'] => (n ? s : 'done');

	const tiles: Tile[] = [
		{ key: 'call', n: fitting.length, words: 'to call for open spots', sub: `${calls.filter((r) => r.tier === 'ticked').length} said they are free`, href: '/people/call', state: quiet(fitting.length, 'ready') },
		{ key: 'new', n: fresh.length, words: 'new, never contacted', sub: null, href: '/people?show=new', state: quiet(fresh.length, 'ask') },
		{
			key: 'open',
			n: board.openSpots,
			words: 'open spots, 14 days',
			sub: board.nobodyFree ? `${board.nobodyFree} with nobody free` : 'someone could go to each',
			href: '/schedule/open',
			state: board.nobodyFree ? 'act' : quiet(board.openSpots, 'ready')
		},
		{ key: 'checkin', n: checkIn.length, words: 'to check in, next 2 days', sub: 'booked, not confirmed', href: '/schedule?zoom=7', state: quiet(checkIn.length, 'act') }
	];

	if (group.petition_on) {
		const cards = await stackCards(db, group.id, today, settings.overdueDays);
		const runs = runsAhead(cards, today);
		const unassigned = runs.filter((c) => c.notAssigned).length;
		const overdue = cards.filter((c) => c.stage === 'Pickup overdue').length;
		const out = await stillOut(db, group.id, today, settings.overdueDays);
		tiles.push(
			{ key: 'runs', n: runs.length, words: 'deliveries and pickups, 7 days', sub: unassigned ? `${unassigned} not assigned` : 'each has someone set to go', href: '/petition/stages', state: unassigned ? 'act' : quiet(runs.length, 'ready') },
			{ key: 'overdue', n: overdue, words: 'pickups overdue', sub: `due after ${settings.overdueDays} days out`, href: '/petition/stages#pickup-overdue', state: quiet(overdue, 'act') },
			{ key: 'still-out', n: out.signatures, words: 'signatures still with shift volunteers', sub: out.late ? `${out.late} shifts past ${settings.overdueDays} days` : `from ${out.shifts.length} shifts`, href: '/petition/sheets#still-out', state: out.late ? 'act' : quiet(out.signatures, 'ask') }
		);
	}

	tiles.push({ key: 'phone', n: noPhone.length, words: 'with no good phone number', sub: 'get it and type it on People', href: '/people/call', state: quiet(noPhone.length, 'act') });
	const fix = group.workbook_id && group.mode !== 'moved' ? await rowsToFix(db, group.id) : 0;
	tiles.push({ key: 'fix', n: fix, words: 'rows in the workbook to fix', sub: null, href: '/home/problems', state: quiet(fix, 'act') });
	const hidden = hiddenPages(group);
	return tiles.filter((t) => hrefShown(t.href, hidden));
}

/** The Today panel's signature line: the total against the goal, and where it opens. */
export type SignatureLine = { total: number; goal: Headline['goal']; href: string };

/**
 * The signature total against the goal (Dom, 2026-12-06), the same count the
 * Petition page leads with (`headlineOf`, decision 5.1). With the petition off
 * there is no line. The handoff count is read only when Home has none.
 */
export async function signatureLine(db: Db, group: Group, now: Date = new Date()): Promise<SignatureLine | null> {
	if (!group.petition_on) return null;
	const home = await homeNumbers(db, group, now);
	let h: Headline;
	if (fromHome(home)) {
		const [goalRow] = await forOrg(db, group.id).select(schema.goal);
		h = headlineOf(home, goalRow ?? null, null);
	} else {
		const s = await petitionState(db, group, now);
		h = headlineOf(home, s.goal, s.numbers.inHand);
	}
	return { total: h.total, goal: h.goal, href: '/petition' };
}
