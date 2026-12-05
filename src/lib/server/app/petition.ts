import { and, eq, inArray, isNull } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, dateWords, daysBetween, shortDateWords, shortName, todayIn, weekday, zonedInstant } from '../../schedule/dates';
import type { NeedItem } from '../../schedule/needs';
import { shiftsBetween } from './schedule';
import { inGroup, insertTracked, newBatch, updateTracked } from './history';
import { appEdits } from './mode';
import { groupSettings } from './homeNumbers';

type Group = typeof schema.org.$inferSelect;

/** What a run with no runner reads as, while it waits for one (C4). */
export const NO_RUNNER = 'No runner yet';

/** A planned run as the petition screens show it: `open` while it waits for a runner. */
const runShown = (run: typeof schema.sheet_run.$inferSelect) => ({ id: run.id, date: run.date, runner: run.runner ?? NO_RUNNER, open: !run.runner });

/** The six handoff kinds and the words each writes in What happened: the workbook's own dropdown words. */
export const HANDOFF_KINDS = {
	'dropped-off': 'Blank sheets delivered',
	'picked-up': 'Filled sheets picked up',
	'dropped-at-office': 'Filled sheets dropped off',
	'left-at-drop-spot': 'Sheets left at a drop spot',
	'turned-in': 'Turned in to campaign',
	/** App only: the Sheet log's dropdown has no such word, so the sync writer never offers it. */
	'passed-on': 'Sheets passed to someone else'
} as const;
export type HandoffKind = keyof typeof HANDOFF_KINDS;

/**
 * What each kind does to the counts. Sheets out: "Blank sheets delivered".
 * Sheets back, with their signatures turned in: picked up, dropped off at the
 * office, left at a drop spot. "Turned in to campaign" is a record only, so it
 * is not in the table. The words the app wrote before it took the workbook's
 * ("Dropped off", "Picked up", "Dropped at the office", "Left at a drop spot")
 * stay as aliases, so rows already logged still count. Any other words count as
 * neither. The match ignores case and spaces at the ends.
 */
const EFFECT = new Map<string, 'out' | 'back' | 'away'>([
	['blank sheets delivered', 'out'],
	['filled sheets picked up', 'back'],
	['filled sheets dropped off', 'back'],
	['sheets left at a drop spot', 'back'],
	// The giver's side of a pass: sheets leave them, no signatures count. The receiver's side is a delivery.
	['sheets passed to someone else', 'away'],
	['dropped off', 'out'],
	['picked up', 'back'],
	['dropped at the office', 'back'],
	['left at a drop spot', 'back']
]);
/** Out, back, away (passed to someone), or null for a record-only or unknown word. */
export const handoffEffect = (what: string | null) => EFFECT.get((what ?? '').trim().toLowerCase()) ?? null;
const effect = handoffEffect;
const isDrop = (what: string | null) => effect(what) === 'out';
const isPick = (what: string | null) => effect(what) === 'back';

/** Sheets out per volunteer from their handoffs: drop-offs less sheets back. */
export const sheetsOutFrom = (rows: { what_happened: string | null; sheets: number | null }[]) =>
	rows.reduce((n, h) => n + (isDrop(h.what_happened) ? (h.sheets ?? 0) : isPick(h.what_happened) || effect(h.what_happened) === 'away' ? -(h.sheets ?? 0) : 0), 0);

/**
 * Signatures in hand on a date: validated in checks dated on or before it, plus
 * turned in by handoffs on or before it less checked on or before it, never below zero.
 */
export function inHandOn(
	batches: { date: string; checked: number; good: number }[],
	handoffs: { date: string; what_happened: string | null; signatures: number | null }[],
	date: string
): number {
	const b = batches.filter((x) => x.date <= date);
	const checked = b.reduce((n, x) => n + x.checked, 0);
	const validated = b.reduce((n, x) => n + x.good, 0);
	const turnedIn = handoffs.filter((h) => h.date <= date && isPick(h.what_happened)).reduce((n, h) => n + (h.signatures ?? 0), 0);
	return validated + Math.max(0, turnedIn - checked);
}

export type Holder = {
	key: string;
	name: string;
	short: string;
	address: string | null;
	area: string | null;
	zip: string | null;
	sheetsOut: number;
	/** The last drop-off: who handed the sheets over, and when. */
	delivered: { by: string | null; date: string } | null;
	/** What has come back from this volunteer so far. */
	back: { sheets: number; signatures: number };
	since: string | null;
	daysHeld: number | null;
	estimate: number | null;
	estimateAsOf: string | null;
	pickup: { id: string; date: string; runner: string; open: boolean } | null;
	nextPickup: string | null;
};

/** Everything the petition screens read, in one pass. */
export async function petitionState(db: Db, group: Group, now: Date) {
	const today = todayIn(group.time_zone, now);
	const scoped = forOrg(db, group.id);
	const [goalRows, batches, handoffs, requests, runs, bookings, people] = await Promise.all([
		scoped.select(schema.goal),
		scoped.select(schema.signature_batch),
		scoped.select(schema.handoff),
		scoped.select(schema.sheet_request),
		scoped.select(schema.sheet_run),
		scoped.select(schema.booking),
		scoped.select(schema.person)
	]);
	const personOf = new Map(people.map((p) => [p.source_key, p]));
	const goal = goalRows[0] ?? null;
	// Days a stack can be out before it needs you: Home's setting while the workbook is read, else the app's (10 by default).
	const { overdueDays } = await groupSettings(db, group);
	const checked = batches.reduce((n, b) => n + b.checked, 0);
	const validated = batches.reduce((n, b) => n + b.good, 0);
	const turnedIn = handoffs.filter((h) => isPick(h.what_happened)).reduce((n, h) => n + (h.signatures ?? 0), 0);
	// Rows dated after today are not in hand yet, the same rule the chart uses.
	const inHand = inHandOn(batches, handoffs, today);
	const estimate = requests.reduce((n, r) => n + (r.signatures_on_hand ?? 0), 0);
	const collected = bookings.reduce((n, b) => n + (b.signatures ?? 0), 0);

	// Pace: what came in over the last 14 days, against what the goal still needs.
	const recent =
		handoffs.filter((h) => isPick(h.what_happened) && h.date >= addDays(today, -14)).reduce((n, h) => n + (h.signatures ?? 0), 0) / 14;
	// The true days left: zero on the due date, negative after it. The division never uses less than one.
	const daysLeft = goal?.by_date ? daysBetween(today, goal.by_date) : null;
	const needed = goal && daysLeft !== null ? Math.max(0, goal.signatures - inHand) / Math.max(1, daysLeft) : null;

	// Signatures per volunteer per shift, by place: from shifts with a count.
	const counted = bookings.filter((b) => b.signatures !== null);
	const shifts = counted.length
		? await scoped.select(schema.shift, inArray(schema.shift.source_key, [...new Set(counted.map((b) => b.shift_key))]))
		: [];
	const week = await shiftsBetween(db, group.id, today, addDays(today, 6), { seesPrivate: true }, group.time_zone);
	const nameOfPlace = new Map(week.map((s) => [s.where.key, s.where.name]));
	const placeRows = await scoped.select(schema.place);
	const events = await scoped.select(schema.event);
	for (const p of placeRows) nameOfPlace.set(p.source_key, p.name);
	for (const e of events) nameOfPlace.set(e.source_key, e.event ?? 'Event');
	const byPlace = new Map<string, { total: number; n: number }>();
	for (const b of counted) {
		const s = shifts.find((x) => x.source_key === b.shift_key);
		const k = s?.place_key ?? s?.event_key ?? '';
		const cur = byPlace.get(k) ?? { total: 0, n: 0 };
		byPlace.set(k, { total: cur.total + (b.signatures ?? 0), n: cur.n + 1 });
	}
	const perShift = counted.length ? counted.reduce((n, b) => n + (b.signatures ?? 0), 0) / counted.length : 0;
	const next7 = Array.from({ length: 7 }, (_, i) => {
		const date = addDays(today, i);
		const day = week.filter((s) => s.date === date);
		const people = day.reduce((n, s) => n + s.people.filter((p) => p.state !== 'pencilled').length, 0);
		const open = day.reduce((n, s) => n + s.open, 0);
		return { date, people, booked: Math.round(people * perShift), ifFill: Math.round(open * perShift), open };
	});

	// Pace detail: the held pace carried forward, what the date needs per week, and the in-hand history.
	const remaining = goal ? Math.max(0, goal.signatures - inHand) : null;
	const reachDate = remaining === null ? null : remaining === 0 ? today : recent > 0 ? addDays(today, Math.ceil(remaining / recent)) : null;
	const perWeek = needed === null ? null : Math.round((needed * 7) / 10) * 10;
	const dated = [...batches.map((b) => b.date), ...handoffs.map((h) => h.date)].sort();
	const start = dated[0] ?? null;
	const onPaceToday =
		goal && goal.by_date && start && daysBetween(start, goal.by_date) > 0
			? Math.round((goal.signatures * Math.max(0, daysBetween(start, today))) / daysBetween(start, goal.by_date))
			: null;
	const history: { date: string; inHand: number }[] = [];
	if (start) {
		let d = addDays(start, (7 - weekday(start)) % 7);
		for (; d <= today; d = addDays(d, 7)) history.push({ date: d, inHand: inHandOn(batches, handoffs, d) });
		if (history[history.length - 1]?.date !== today) history.push({ date: today, inHand: inHandOn(batches, handoffs, today) });
	}
	const validRate = checked > 0 ? validated / checked : null;
	const estimateValid = validRate === null ? null : Math.round((estimate * validRate) / 100) * 100;

	// Who holds sheets: drop-offs less pick-ups, per volunteer.
	const holders: Holder[] = [];
	for (const key of new Set(handoffs.map((h) => h.person_key))) {
		const mine = handoffs.filter((h) => h.person_key === key).sort((a, b) => a.date.localeCompare(b.date));
		const out = sheetsOutFrom(mine);
		if (out <= 0) continue;
		const lastDrop = [...mine].reverse().find((h) => isDrop(h.what_happened)) ?? null;
		const since = lastDrop?.date ?? null;
		const picked = mine.filter((h) => isPick(h.what_happened));
		const p = personOf.get(key);
		// One request per stack (Sheet log row): the stacks still out carry the estimate and the due date.
		const mineReq = requests.filter((r) => r.person_key === key);
		const reported = mineReq.filter((r) => r.signatures_on_hand !== null);
		const estimate = reported.length ? reported.reduce((n, r) => n + (r.signatures_on_hand ?? 0), 0) : null;
		const estimateAsOf = reported.map((r) => r.estimate_as_of).filter((d): d is string => !!d).sort().at(-1) ?? null;
		const nextPickup = mineReq.map((r) => r.next_pickup).filter((d): d is string => !!d).sort()[0] ?? null;
		const run = runs.find((r) => r.person_key === key && r.kind === 'pickup' && !r.done_at);
		holders.push({
			key,
			name: p?.name ?? 'Someone',
			short: shortName(p?.name),
			address: [p?.home_address, p?.unit].filter(Boolean).join(', ') || null,
			area: p?.home_quadrant ?? null,
			zip: p?.zip ?? null,
			sheetsOut: out,
			delivered: lastDrop ? { by: lastDrop.handed_by_or_to, date: lastDrop.date } : null,
			back: { sheets: picked.reduce((n, h) => n + (h.sheets ?? 0), 0), signatures: picked.reduce((n, h) => n + (h.signatures ?? 0), 0) },
			since,
			daysHeld: since ? daysBetween(since, today) : null,
			estimate,
			estimateAsOf,
			pickup: run ? runShown(run) : null,
			nextPickup
		});
	}
	holders.sort((a, b) => (b.daysHeld ?? 0) - (a.daysHeld ?? 0));

	const waiting = requests
		.filter((r) => !r.delivered)
		.map((r) => {
			const p = personOf.get(r.person_key);
			const run = runs.find((x) => x.person_key === r.person_key && x.kind === 'delivery' && !x.done_at);
			return {
				key: r.source_key,
				personKey: r.person_key,
				name: p?.name ?? r.volunteer ?? 'Someone',
				short: shortName(p?.name ?? r.volunteer),
				asked: r.date_asked,
				sheets: r.sheets_needed,
				whoDelivers: r.who_delivers,
				delivery: run ? runShown(run) : null
			};
		});

	return {
		today,
		goal,
		numbers: { inHand, validated, turnedIn, checked, estimate, collected },
		pace: {
			held: Math.round(recent),
			needed: needed === null ? null : Math.ceil(needed),
			daysLeft,
			reachDate,
			perWeek,
			onPaceToday
		},
		history,
		next7,
		validRate,
		estimateValid,
		heldOver10: holders.filter((h) => (h.daysHeld ?? 0) > overdueDays).length,
		overdueDays,
		perShift: Math.round(perShift * 10) / 10,
		byPlace: [...byPlace.entries()]
			.map(([k, v]) => ({ name: nameOfPlace.get(k) ?? 'Somewhere', average: Math.round((v.total / v.n) * 10) / 10, shifts: v.n }))
			.sort((a, b) => b.average - a.average),
		holders,
		waiting,
		runs: runs.filter((r) => !r.done_at).sort((a, b) => a.date.localeCompare(b.date)),
		late: runs.filter((r) => !r.done_at && r.date < today)
	};
}

/** The petition's needs-you items (spec section 7). */
export async function petitionNeeds(db: Db, group: Group, now: Date): Promise<NeedItem[]> {
	return petitionNeedsFrom(await petitionState(db, group, now), group);
}

/** The needs-you items from a state already read, so a page reads the records once. */
export function petitionNeedsFrom(s: Awaited<ReturnType<typeof petitionState>>, group: Group): NeedItem[] {
	const at = zonedInstant(s.today, '12:00', group.time_zone);
	const items: NeedItem[] = [];
	const moved = appEdits(group.mode);
	for (const w of s.waiting.filter((w) => !w.delivery)) {
		items.push({
			id: `petition-deliver:${w.key}`,
			kind: 'petition',
			who: w.short,
			words: `${w.short} asked for petition sheets${w.asked ? ` on ${shortDateWords(w.asked)}` : ''}. No delivery is planned.`,
			actions: [moved ? { label: 'Plan a delivery', href: `/petition/plan?kind=delivery&person=${encodeURIComponent(w.personKey)}` } : { label: 'See who has sheets', href: '/petition/sheets' }],
			at
		});
	}
	// An open delivery run (C4) waits for a runner: the organizer still has to choose one.
	for (const w of s.waiting.filter((w) => w.delivery?.open)) {
		const run = w.delivery!;
		items.push({
			id: `petition-runner:${run.id}`,
			kind: 'petition',
			who: w.short,
			words: `${w.short} needs petition sheets by ${shortDateWords(run.date)}. The delivery has no runner yet.`,
			actions: [moved ? { label: 'Choose a runner', href: `/petition/plan?kind=delivery&person=${encodeURIComponent(w.personKey)}&fill=${run.id}` } : { label: 'See who has sheets', href: '/petition/sheets' }],
			at
		});
	}
	for (const r of s.late) {
		items.push({
			id: `petition-late:${r.id}`,
			kind: 'petition',
			words: `The ${r.kind} planned for ${shortDateWords(r.date)}${r.runner ? ` with ${r.runner}` : ' (no runner yet)'} is not marked done.`,
			actions: [{ label: 'See the plan', href: '/petition/sheets' }],
			at
		});
	}
	for (const h of s.holders.filter((h) => (h.daysHeld ?? 0) > s.overdueDays && !h.pickup)) {
		items.push({
			id: `petition-held:${h.key}:${h.since}`,
			kind: 'petition',
			who: h.short,
			words: `${h.short} has held ${h.sheetsOut} sheets for ${h.daysHeld} days. No pickup is planned.`,
			actions: [moved ? { label: 'Plan a pickup', href: `/petition/plan?kind=pickup&person=${encodeURIComponent(h.key)}` } : { label: 'See who has sheets', href: '/petition/sheets' }],
			at
		});
	}
	return items;
}

/** People who can deliver and pick up, those covering the volunteer's part of town first. */
export async function runners(db: Db, orgId: string, forPerson: string) {
	const scoped = forOrg(db, orgId);
	const [people, labels, links] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.archived, false)),
		scoped.select(schema.label),
		scoped.select(schema.person_label)
	]);
	const target = people.find((p) => p.source_key === forPerson);
	const area = (target?.home_quadrant ?? '').toLowerCase();
	const covers = (key: string) =>
		links
			.filter((l) => l.person_key === key)
			.map((l) => labels.find((x) => x.id === l.label_id))
			.some((l) => l?.kind === 'area' && !!area && l.name.toLowerCase().startsWith(area.length === 2 ? { nw: 'northw', ne: 'northe', se: 'southe', sw: 'southw' }[area] ?? area : area));
	return people
		.filter((p) => p.can_run_sheets && p.source_key !== forPerson)
		.map((p) => ({ key: p.source_key, name: p.name ?? 'Someone', covers: covers(p.source_key) }))
		.sort((a, b) => Number(b.covers) - Number(a.covers) || a.name.localeCompare(b.name));
}

/** A run id as the database stores it; anything else names no run. */
export const isRunId = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/**
 * Plans a delivery or pickup. The sheets and counts change only when it is
 * marked done. With `runId`, the person's open run (no runner yet, not done)
 * takes the runner, runner key and date instead of a new run being added, and
 * the plans on the person's open stack name the runner as their giver (G8),
 * all in one batch so one Undo reverses both (PF9). Null when the person or
 * that open run is not there.
 */
export async function planRun(
	db: Db,
	orgId: string,
	by: string,
	run: {
		kind: 'delivery' | 'pickup';
		personKey: string;
		runner: string;
		runnerKey: string | null;
		date: string;
		where: string | null;
		sheets: number | null;
		runnerKnows: boolean;
		runId?: string;
	}
) {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [p] = await scoped.select(schema.person, eq(schema.person.source_key, run.personKey));
		if (!p) return null;
		const words = `${run.kind === 'delivery' ? 'Delivery' : 'Pickup'} planned: ${run.runner} to ${shortName(p.name)} on ${shortDateWords(run.date)}.`;
		if (run.runId === undefined) {
			const { row, change } = await insertTracked(t, orgId, { by, words }, 'sheet_run', {
				kind: run.kind,
				person_key: run.personKey,
				runner: run.runner,
				runner_key: run.runnerKey,
				date: run.date,
				where_text: run.where,
				sheets: run.sheets,
				runner_knows: run.runnerKnows
			});
			return { id: String(row.id), words: `Saved. ${words}`, change };
		}

		if (!isRunId(run.runId)) return null;
		const [open] = await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, run.runId));
		if (!open || open.person_key !== run.personKey || open.kind !== run.kind || open.runner || open.done_at) return null;
		const who = { by, batch: newBatch() };
		const filled = await updateTracked(t, orgId, { ...who, words }, 'sheet_run', open.id, {
			runner: run.runner,
			runner_key: run.runnerKey,
			date: run.date,
			where_text: run.where ?? open.where_text,
			sheets: run.sheets ?? open.sheets,
			runner_knows: run.runnerKnows
		});
		const stacks = await scoped.select(schema.sheet_stack, and(eq(schema.sheet_stack.person_key, run.personKey), isNull(schema.sheet_stack.closed_at)));
		const plans = stacks.length
			? await scoped.select(schema.sheet_plan, inArray(schema.sheet_plan.stack_id, stacks.map((s) => s.id)))
			: [];
		const now = new Date();
		const first = (p.name ?? '').trim().split(/\s+/)[0] || shortName(p.name);
		for (const plan of plans) {
			await updateTracked(t, orgId, { ...who, words: `${run.runner} hands ${first} the sheets.` }, 'sheet_plan', plan.id, {
				assigned_at: now,
				assigned_by: by,
				giver_kind: 'runner',
				giver: run.runnerKey ?? run.runner,
				giver_day: run.date
			});
		}
		return { id: open.id, words: `Saved. ${words}`, change: filled!.change };
	});
}

/** Marks a planned run done: the handoff log gets its line, and a delivery marks the request delivered. */
export async function finishRun(
	db: Db,
	orgId: string,
	by: string,
	runId: string,
	done: { sheets: number | null; signatures: number | null; where: string | null },
	today: string
) {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [run] = await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, runId));
		if (!run || run.done_at) return null;
		const [p] = await scoped.select(schema.person, eq(schema.person.source_key, run.person_key));
		const name = shortName(p?.name);
		const who = run.runner ?? NO_RUNNER;
		const words = run.kind === 'delivery' ? `${who} delivered sheets to ${name}.` : `${who} picked up sheets from ${name}.`;
		const upd = await updateTracked(t, orgId, { by, words }, 'sheet_run', runId, {
			done_at: new Date(),
			sheets: done.sheets ?? run.sheets,
			signatures: done.signatures
		});
		await insertTracked(t, orgId, { by, words: `Handoff logged: ${words}` }, 'handoff', {
			source_key: `app:${randomUUID()}`,
			source_row: 0,
			person_key: run.person_key,
			date: today,
			what_happened: run.kind === 'delivery' ? HANDOFF_KINDS['dropped-off'] : HANDOFF_KINDS['picked-up'],
			volunteer: p?.name ?? null,
			handed_by_or_to: run.runner,
			sheets: done.sheets ?? run.sheets,
			signatures: done.signatures,
			where_text: done.where ?? run.where_text
		});
		if (run.kind === 'delivery') {
			const reqs = (await scoped.select(schema.sheet_request, eq(schema.sheet_request.person_key, run.person_key))).filter((r) => !r.delivered);
			for (const r of reqs) await updateTracked(t, orgId, { by, words: `${name}'s sheet request is delivered.` }, 'sheet_request', r.source_key, { delivered: true });
		}
		return { words: `Saved. ${words}`, change: upd?.change };
	});
}

/** A run the runner could not do goes back to the organizer as not done. */
export async function cancelRun(db: Db, orgId: string, by: string, runId: string) {
	return inGroup(db, orgId, async (t) => {
		const [run] = await forOrg(t, orgId).select(schema.sheet_run, eq(schema.sheet_run.id, runId));
		if (!run || run.done_at) return null;
		const { id: _id, ...rest } = run;
		await forOrg(t, orgId).delete(schema.sheet_run, eq(schema.sheet_run.id, runId));
		const { logChange } = await import('./history');
		const change = await logChange(t, orgId, { by, words: `${run.runner ?? NO_RUNNER} could not do the ${run.kind}. Plan it again.`, table: 'sheet_run', key: runId, before: { id: runId, ...rest }, after: null });
		return { words: `Saved. The ${run.kind} is off the plan.`, change };
	});
}

/** "Avery E.: Left at a drop spot, 4 sheets and 31 signatures, on Friday, December 5, at the front desk." */
export function handoffSentence(h: { name: string | null; kind: HandoffKind; date: string; other: string; sheets: number | null; signatures: number | null; where: string | null }) {
	const counts = [h.sheets !== null ? `${h.sheets} ${h.sheets === 1 ? 'sheet' : 'sheets'}` : null, h.signatures !== null ? `${h.signatures} ${h.signatures === 1 ? 'signature' : 'signatures'}` : null]
		.filter(Boolean)
		.join(' and ');
	return [
		`${shortName(h.name)}: ${HANDOFF_KINDS[h.kind]}`,
		counts || null,
		`on ${dateWords(h.date)}`,
		h.other ? `with ${h.other}` : null,
		h.where ? `at ${h.where}` : null
	]
		.filter(Boolean)
		.join(', ')
		.concat('.');
}

/** Logs a handoff by hand (screen 23): one of the five kinds. */
export async function logHandoff(
	db: Db,
	orgId: string,
	by: string,
	h: { personKey: string; date: string; kind: HandoffKind; other: string; sheets: number | null; signatures: number | null; where: string | null; toKey?: string }
) {
	return inGroup(db, orgId, async (t) => {
		const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, h.personKey));
		if (!p) return null;
		const what = HANDOFF_KINDS[h.kind];
		if (h.kind === 'passed-on') {
			// Two rows: the sheets leave the giver, and arrive with the receiver as a delivery. Signatures never count.
			if (!h.toKey || h.toKey === h.personKey || !h.sheets) return null;
			const [to] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, h.toKey));
			if (!to) return null;
			const n = `${h.sheets} ${h.sheets === 1 ? 'sheet' : 'sheets'}`;
			const words = `Handoff logged for ${shortName(p.name)}: ${what}, ${n}, to ${shortName(to.name)}.`;
			const base = { source_row: 0, date: h.date, where_text: h.where || null, signatures: null as number | null, sheets: h.sheets };
			await insertTracked(t, orgId, { by, words: `Handoff logged for ${shortName(to.name)}: ${HANDOFF_KINDS['dropped-off']}, ${n}, from ${shortName(p.name)}.` }, 'handoff', {
				...base,
				source_key: `app:${randomUUID()}`,
				person_key: to.source_key,
				what_happened: HANDOFF_KINDS['dropped-off'],
				volunteer: to.name,
				handed_by_or_to: p.name,
				notes: `Passed from ${p.name}`
			});
			await insertTracked(t, orgId, { by, words }, 'handoff', {
				...base,
				source_key: `app:${randomUUID()}`,
				person_key: h.personKey,
				what_happened: what,
				volunteer: p.name,
				handed_by_or_to: to.name,
				signatures: h.signatures
			});
			// No single Undo: it would put back one side and leave the other. History lists both lines.
			return { words: `Saved. ${words}`, change: undefined as string | undefined };
		}
		const sheets = h.sheets !== null ? `, ${h.sheets} ${h.sheets === 1 ? 'sheet' : 'sheets'}` : '';
		const words = `Handoff logged for ${shortName(p.name)}: ${what}${sheets}.`;
		const change = await insertHandoff(t, orgId, { by, words }, p, h);
		return { words: `Saved. ${words}`, change };
	});
}

/**
 * Logs one handoff row for a person, in the caller's transaction, with its
 * history line: a handoff logged by hand, or "Yes, Avery has 20", which logs
 * the blank sheets the person already had, in that save's batch (PF9).
 */
export async function insertHandoff(
	t: Db,
	orgId: string,
	who: { by: string; words: string; batch?: string },
	p: typeof schema.person.$inferSelect,
	h: { date: string; kind: HandoffKind; other: string; sheets: number | null; signatures: number | null; where: string | null }
): Promise<string> {
	const { change } = await insertTracked(t, orgId, who, 'handoff', {
		source_key: `app:${randomUUID()}`,
		source_row: 0,
		person_key: p.source_key,
		date: h.date,
		what_happened: HANDOFF_KINDS[h.kind],
		volunteer: p.name,
		handed_by_or_to: h.other || null,
		sheets: h.sheets,
		signatures: h.signatures,
		where_text: h.where
	});
	return change;
}

/** "Record a check": how many were checked, how many were good. */
export async function recordCheck(db: Db, orgId: string, by: string, c: { date: string; checked: number; good: number }) {
	return inGroup(db, orgId, async (t) => {
		const words = `Check recorded: ${c.good} good of ${c.checked}.`;
		const { change } = await insertTracked(t, orgId, { by, words }, 'signature_batch', c);
		return { words: `Saved. ${words}`, change };
	});
}

/** The runner's errand behind a runner link. */
export async function runForToken(db: Db, orgId: string, runId: string) {
	const scoped = forOrg(db, orgId);
	const [run] = await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, runId));
	if (!run) return null;
	const [p] = await scoped.select(schema.person, eq(schema.person.source_key, run.person_key));
	return { run, person: p ?? null };
}
