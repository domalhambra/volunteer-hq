/**
 * Two sheet counts for one pickup (G13, R3): the sheets the volunteer reported
 * and the sheets the runner typed on Done (`sheet_run.taken`). When they
 * differ, the organizer chooses (`count_final`, `count_from` on the report);
 * until then the lower count is the one that comes back. Only the sheet count
 * is chosen: the signatures stay as the volunteer reported them. Imports only
 * the database, the history and the run flags, so `petition.ts`, `runner.ts`
 * and `needs.ts` may all use it.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { clockAt, shortName, shortDateWords, todayIn, weekdayWords } from '../../schedule/dates';
import { isLiveRun } from '../../schedule/custody';
import { inGroup, newBatch, updateTracked } from './history';
import { appEdits } from './mode';
import { bookingsWithDays } from './runFlags';
import { isPick, isStockRow } from '../../schedule/handoffs';

type Run = typeof schema.sheet_run.$inferSelect;
type Report = typeof schema.shift_report.$inferSelect;
export type CountFrom = 'report' | 'run' | 'other';

const first = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] || shortName(name);
const sheetsWord = (n: number) => `${n} ${n === 1 ? 'sheet' : 'sheets'}`;

/** One pickup's two counts, and the organizer's choice once made. */
export type SheetCounts = {
	bookingKey: string;
	reportId: string;
	personKey: string;
	/** The volunteer's first name, and the runner's. */
	first: string;
	runner: string;
	reported: number;
	taken: number;
	/** The signatures the volunteer reported: never changed by a choice. */
	signatures: number | null;
	/** The count that comes back: the chosen one, else the lower. */
	counts: number;
	chosen: { n: number; from: CountFrom } | null;
	/** The day the runner pressed Done, in the group's zone. */
	doneOn: string;
	/** The shift the sheets came from (W14: "Shay's sheets from Saturday"), when the booking still has one. */
	shiftDate: string | null;
};

/**
 * The report a pickup run collected: the report of the booking the run names.
 * For a run made before the link, of the person's reports with a pickup way
 * back and a sheet count, the one for the latest shift on or before the run's
 * day, else the latest. Null with none.
 */
async function reportFor(t: Db, orgId: string, run: Run, reports: Report[]): Promise<Report | null> {
	const mine = reports.filter((r) => r.person_key === run.person_key && r.return_how === 'pickup' && r.sheets !== null);
	if (mine.length === 0) return null;
	// A pickup names its booking (Dom, 2026-12-06); the date rule below is only for rows made before the link.
	if (run.booking_key) return mine.find((r) => r.booking_key === run.booking_key) ?? null;
	const dateOf = new Map((await bookingsWithDays(t, orgId, run.person_key)).map((x) => [x.b.source_key, x.date]));
	const dated = mine.map((r) => ({ r, date: dateOf.get(r.booking_key) ?? '' })).sort((a, b) => b.date.localeCompare(a.date));
	return (dated.find((x) => x.date <= run.date) ?? dated[0]).r;
}

/** The sheet count the volunteer reported for the shift a pickup collects (R3), the prefill on the runner's Done (G13). */
export async function reportedSheets(t: Db, orgId: string, run: Run): Promise<number | null> {
	if (run.kind !== 'pickup') return null;
	const reports = await forOrg(t, orgId).select(schema.shift_report, eq(schema.shift_report.person_key, run.person_key));
	return (await reportFor(t, orgId, run, reports))?.sheets ?? null;
}

/**
 * Every pickup whose two sheet counts differ (G13), for one person or the
 * whole group: a done pickup, still on the plan, with the runner's count, and
 * the volunteer's report with a different one. Chosen ones included.
 */
export async function sheetCounts(t: Db, orgId: string, personKey?: string): Promise<SheetCounts[]> {
	const scoped = forOrg(t, orgId);
	const runs = (personKey ? await scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, personKey)) : await scoped.select(schema.sheet_run)).filter(
		(r) => r.kind === 'pickup' && !r.blank && !!r.done_at && r.taken !== null && isLiveRun(r)
	);
	if (runs.length === 0) return [];
	const reports = personKey ? await scoped.select(schema.shift_report, eq(schema.shift_report.person_key, personKey)) : await scoped.select(schema.shift_report);
	const people = new Map((await scoped.select(schema.person)).map((p) => [p.source_key, p.name]));
	const [group] = await t.select({ zone: schema.org.time_zone }).from(schema.org).where(eq(schema.org.id, orgId));
	const out = new Map<string, SheetCounts>();
	for (const run of runs.sort((a, b) => a.date.localeCompare(b.date))) {
		const r = await reportFor(t, orgId, run, reports);
		if (!r || r.sheets === null || r.sheets === run.taken) continue;
		const chosen = r.count_final !== null && r.count_from ? { n: r.count_final, from: r.count_from } : null;
		const days = await bookingsWithDays(t, orgId, r.person_key);
		out.set(r.booking_key, {
			bookingKey: r.booking_key,
			reportId: r.id,
			personKey: r.person_key,
			first: first(people.get(r.person_key)),
			runner: first(run.runner),
			reported: r.sheets,
			taken: run.taken!,
			signatures: r.signatures,
			counts: chosen?.n ?? Math.min(r.sheets, run.taken!),
			chosen,
			doneOn: todayIn(group?.zone ?? 'UTC', run.done_at!),
			shiftDate: days.find((d) => d.b.source_key === r.booking_key)?.date ?? null
		});
	}
	return [...out.values()];
}

/** The sheets that come back for a booking when two counts differ: the chosen, else the lower. Null when there are not two. */
export async function sheetsBackFor(t: Db, orgId: string, personKey: string, bookingKey: string): Promise<number | null> {
	return (await sheetCounts(t, orgId, personKey)).find((c) => c.bookingKey === bookingKey)?.counts ?? null;
}

/**
 * The sheets a receipt brings back for one person's bookings (G13, red team 3).
 * Each booking counts its given count, else its two-count result (chosen, else
 * the lower). A booking with neither falls back to the person's sheets out,
 * less the shares of the counted ones (their given or reported counts), as a
 * receipt with no counts takes the sheets out. Null when nothing is known and
 * nothing is out.
 */
export async function sheetsBack(t: Db, orgId: string, personKey: string, items: { bookingKey: string; given: number | null }[], out: number): Promise<number | null> {
	const pairs = await sheetCounts(t, orgId, personKey);
	let known = 0;
	let shares = 0;
	let unknown = 0;
	for (const i of items) {
		const pair = pairs.find((c) => c.bookingKey === i.bookingKey);
		if (i.given !== null) {
			known += i.given;
			shares += i.given;
		} else if (pair) {
			known += pair.counts;
			shares += pair.reported;
		} else unknown++;
	}
	if (unknown === items.length) return out > 0 ? out : null;
	return known + (unknown > 0 ? Math.max(0, out - shares) : 0);
}

/**
 * The organizer's choice between two sheet counts (G13): `report` takes the
 * volunteer's, `run` the runner's, `other` the count `n` the organizer typed.
 * Sets `count_final` and `count_from` on the report in one batch, so Undo puts
 * the choice back. The signatures are not touched. Moved only; null when the
 * booking has no two counts, or `other` comes without a whole count.
 */
export async function chooseCount(db: Db, orgId: string, by: string, bookingKey: string, from: CountFrom, n?: number) {
	if (from === 'other' && (n === undefined || !Number.isInteger(n) || n < 0)) return null;
	return inGroup(db, orgId, async (t) => {
		const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
		if (!group || !appEdits(group.mode)) return null;
		const [report] = await forOrg(t, orgId).select(schema.shift_report, eq(schema.shift_report.booking_key, bookingKey));
		if (!report) return null;
		const pair = (await sheetCounts(t, orgId, report.person_key)).find((c) => c.bookingKey === bookingKey);
		if (!pair) return null;
		const count = from === 'report' ? pair.reported : from === 'run' ? pair.taken : n!;
		const whose = from === 'report' ? `${pair.first}'s count` : from === 'run' ? `${pair.runner}'s count` : 'a different number';
		const words = `Sheet count for ${pair.first}: ${sheetsWord(count)}, ${whose}.`;
		const batch = newBatch();
		// Chosen after the receipt (I2): the receipt's sheets back move by the difference, in the same batch, so Undo puts them back.
		const [booking] = await forOrg(t, orgId).select(schema.booking, eq(schema.booking.source_key, bookingKey));
		const received = !!booking?.retriever?.trim() && count !== pair.counts;
		const receipt = received ? ((await receiptOf(t, orgId, bookingKey)) ?? (await receiptSince(t, orgId, pair))) : null;
		// Never a silent half: sheets that are in with no receipt on the record are corrected on the handoff (re-check 3).
		if (received && !receipt) return { ok: false as const, why: `${pair.first}'s sheets are in, but no receipt for them is on the record. Correct the count on the handoff.` };
		const upd = await updateTracked(t, orgId, { by, batch, words }, 'shift_report', report.id, { count_final: count, count_from: from });
		{
			if (receipt)
				await updateTracked(t, orgId, { by, batch, words: `Sheets back from ${pair.first}: ${sheetsWord(Math.max(0, (receipt.sheets ?? 0) + count - pair.counts))}.` }, 'handoff', receipt.source_key, {
					sheets: Math.max(0, (receipt.sheets ?? 0) + count - pair.counts)
				});
		}
		return { ok: true as const, words: `Saved. ${words}`, change: upd!.change, today: todayIn(group.time_zone) };
	});
}

/**
 * The receipt handoff that brought this booking's sheets back (red team 6):
 * the handoff written in the same batch as the change that filled the
 * booking's Retriever, the latest one still standing. Null with none.
 */
async function receiptOf(t: Db, orgId: string, bookingKey: string) {
	const scoped = forOrg(t, orgId);
	const filled = (v: unknown) => typeof v === 'string' && v.trim() !== '';
	const lines = (await scoped.select(schema.change, eq(schema.change.record_key, bookingKey)))
		.filter((l) => l.table_name === 'booking' && l.batch && !l.undone_at && !l.undoes && filled(l.after?.retriever) && !filled(l.before?.retriever))
		.sort((a, b) => b.at.getTime() - a.at.getTime());
	for (const line of lines) {
		// The receipt written with the Retriever, or one that save updated (an /after re-save).
		const inserted = (await scoped.select(schema.change, eq(schema.change.batch, line.batch!))).filter((l) => l.table_name === 'handoff');
		for (const h of inserted) {
			const [row] = await scoped.select(schema.handoff, eq(schema.handoff.source_key, h.record_key));
			if (row && isPick(row.what_happened) && !isStockRow(row)) return row;
		}
	}
	return null;
}

/**
 * The old rule, when no tracked change ties a receipt to the booking (received
 * before the move): the person's first receipt on or after the runner's Done.
 */
async function receiptSince(t: Db, orgId: string, pair: SheetCounts) {
	return (
		(await forOrg(t, orgId).select(schema.handoff, eq(schema.handoff.person_key, pair.personKey)))
			.filter((h) => isPick(h.what_happened) && h.date >= pair.doneOn && !isStockRow(h))
			.sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
	);
}

/** "Wed Dec 9, 6:40 pm": the weekday, date and clock time of an instant in the zone, as the two-counts card says when a count was chosen. */
const chosenAt = (at: Date, zone: string) => {
	const day = todayIn(zone, at);
	return `${weekdayWords(day).slice(0, 3)} ${shortDateWords(day)}, ${clockAt(at, zone)}`;
};

/**
 * The person page's line once chosen (G13, mockup "After Alex's 5 is right"):
 * the chosen count as the badge, then whose count it is, who chose and when
 * ("Alex's count, chosen by you Wed Dec 9, 6:40 pm."), the other count, and
 * the history line to undo.
 */
export async function chosenLine(db: Db, orgId: string, c: SheetCounts, viewer: string, zone: string) {
	if (!c.chosen) return null;
	const lines = (await forOrg(db, orgId).select(schema.change, eq(schema.change.record_key, c.reportId)))
		.filter((l) => l.table_name === 'shift_report' && !l.undone_at && !l.undoes && l.after?.count_final !== undefined && l.after?.count_final !== l.before?.count_final)
		.sort((a, b) => b.at.getTime() - a.at.getTime());
	const line = lines[0];
	const members = line ? await forOrg(db, orgId).select(schema.member, eq(schema.member.email, line.by)) : [];
	const whose = c.chosen.from === 'report' ? `${c.first}'s count` : c.chosen.from === 'run' ? `${c.runner}'s count` : 'a different number';
	const who = !line ? 'chosen' : line.by === viewer ? 'chosen by you' : `chosen by ${first(members[0]?.name ?? line.by)}`;
	const when = line ? ` ${chosenAt(line.at, zone)}` : '';
	const other =
		c.chosen.from === 'report'
			? `${c.runner} picked up ${c.taken}.`
			: c.chosen.from === 'run'
				? `${c.first} reported ${c.reported}.`
				: `${c.first} reported ${c.reported}, ${c.runner} picked up ${c.taken}.`;
	// The mockup's after-choice panel: the chosen count as a badge, then what stays in the history.
	return { n: c.chosen.n, badge: sheetsWord(c.chosen.n), words: `${whose}, ${who}${when}`, other: `${other} That stays in the history.`, undo: line?.id ?? null };
}
