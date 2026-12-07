/**
 * The Runners tab on the Petition pages (S20): one row per runner with what
 * they carry, this week's runs, and the most useful next job. It reads the
 * same ledgers as Who has sheets (`runnerStock`, `signedHeld`), so the two
 * never disagree.
 */
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, mondayOf, todayIn } from '../../schedule/dates';
import { isLiveRun } from '../../schedule/custody';
import { groupSettings } from './homeNumbers';
import { firstName, HANDOFF_KINDS } from './petition';
import { formatDay, petitionKeeper, runnerStock, signedHeld, signedTotal } from './runner';
import { partOfTown } from './volunteer';

type Group = typeof schema.org.$inferSelect;

export type RunnerRow = {
	key: string;
	name: string;
	first: string;
	initials: string;
	part: string | null;
	/** Blank sheets on the runner ledger; null when never logged (reads below zero). */
	blank: number | null;
	/** Whether any sheets were ever logged with this runner: 0 then reads "Out of blank sheets", else "No blank sheets on record". */
	stocked: boolean;
	signed: { from: string; sheets: number; since: string; due: string; late: boolean }[];
	/** The signed sheets the runner has, with their own corrections (`signedTotal`, spec 7); null when it equals the stacks' sum. */
	signedCounted: number | null;
	open: number;
	done: number;
	/** Red lines: a hand-in or a run past its date. */
	late: string[];
	/** Quiet lines: a run someone says never came, when the signed are due. */
	notes: string[];
	action: { label: string; href: string } | null;
	/** 0 late, 1 a run said not to have come, 2 the rest: the row order. */
	rank: number;
};

export const initialsOf = (name: string | null | undefined) =>
	(name ?? '')
		.trim()
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w[0]!.toUpperCase())
		.join('') || '?';

const q = encodeURIComponent;
const job = (kind: 'delivery' | 'pickup') => (kind === 'delivery' ? 'drop' : 'pickup');

/** Every runner (People, "Can deliver and pick up petition sheets", not archived), late work first. */
export async function runnerRows(db: Db, group: Group, now: Date = new Date()): Promise<RunnerRow[]> {
	const scoped = forOrg(db, group.id);
	const [people, handoffs, runs] = await Promise.all([scoped.select(schema.person), scoped.select(schema.handoff), scoped.select(schema.sheet_run)]);
	const { overdueDays } = await groupSettings(db, group);
	const keeper = (await petitionKeeper(db, group.id))?.first ?? null;
	const keeperName = keeper ?? 'the Petition Keeper';
	const today = todayIn(group.time_zone, now);
	const monday = mondayOf(today);
	const sunday = addDays(monday, 6);
	const firstOf = (key: string) => firstName(people.find((p) => p.source_key === key)?.name);
	/** "Rowan's", or "their own" when the runner is the volunteer too. */
	const whose = (runner: string, person: string) => (runner === person ? 'their own' : `${firstOf(person)}'s`);

	const rows = people
		.filter((p) => p.can_run_sheets && !p.archived)
		.map((p): RunnerRow => {
			const key = p.source_key;
			const first = firstName(p.name);
			const stock = runnerStock(handoffs, key);
			const signed = signedHeld(handoffs, people, key, overdueDays, keeper).map((s) => ({ from: s.from, sheets: s.sheets, since: s.since, due: s.due, late: s.due < today }));
			const total = signedTotal(handoffs, key);
			const mine = runs.filter((r) => r.runner_key === key && isLiveRun(r));
			const openRuns = mine.filter((r) => !r.done_at && r.date <= sunday).sort((a, b) => a.date.localeCompare(b.date));
			const done = mine.filter((r) => r.done_at && r.date >= monday && r.date <= sunday).length;
			const lateRuns = openRuns.filter((r) => r.date < today);
			const notCome = mine.filter((r) => r.kind === 'delivery' && r.flag === 'not_come').sort((a, b) => a.date.localeCompare(b.date));

			const lateSigned = signed.filter((s) => s.late);
			const late = [
				...lateSigned.map((s) => `Late: ${keeperName} wanted the ${s.sheets} signed from ${s.from} by ${formatDay(s.due)}`),
				...lateRuns.map((r) => `Late: ${r.kind === 'delivery' ? 'drop to' : 'pickup from'} ${firstOf(r.person_key)} was due ${formatDay(r.date)}`)
			];
			const notes = [
				...notCome.map((r) => `${firstOf(r.person_key)} says the ${r.sheets ? `${r.sheets} ` : ''}sheets haven't come.`),
				...signed.filter((s) => !s.late).map((s) => `Signed from ${s.from} due to ${keeperName} by ${formatDay(s.due)}.`)
			];

			const person = `/people/${q(key)}`;
			const lateSheets = lateSigned.reduce((n, s) => n + s.sheets, 0);
			const action = lateSigned.length
				? { label: `Ask ${first} to hand in ${lateSheets} signed`, href: person }
				: lateRuns.length
					? { label: `Ask ${first} about ${whose(key, lateRuns[0].person_key)} ${job(lateRuns[0].kind)}`, href: person }
					: notCome.length
						? { label: `Ask ${first} about ${whose(key, notCome[0].person_key)} drop`, href: person }
						: openRuns.length === 0 && done === 0 && stock <= 0
							? { label: `Plan a run for ${first}`, href: '/petition/sheets#arrange-h' }
							: null;
			return {
				key,
				name: p.name?.trim() || 'Someone',
				first,
				initials: initialsOf(p.name),
				part: partOfTown(p.home_quadrant),
				blank: stock < 0 ? null : stock,
				stocked: handoffs.some((h) => h.runner_key === key && h.what_happened !== HANDOFF_KINDS['with-runner']),
				signed,
				signedCounted: total === signed.reduce((n, s) => n + s.sheets, 0) ? null : total,
				open: openRuns.length,
				done,
				late,
				notes,
				action,
				rank: late.length ? 0 : notCome.length ? 1 : 2
			};
		});
	return rows.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
}
