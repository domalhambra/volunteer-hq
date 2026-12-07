/**
 * The Pipeline board (spec 8.2): one card per sheet handoff, built from the
 * records that exist (runs, sheet plans, asks for more sheets, reports,
 * cancelled bookings), and the actions a card offers. Nothing new is stored
 * for a card except When and where (on the run), a "keeps them" note and a
 * pick-up of blank sheets back (both through tracked writes).
 *
 * Organizer-only data: cards carry names and phone numbers. Only routes under
 * `src/routes/(app)` and modules under `src/lib/server` may import this module
 * (a test checks it), never a public route.
 */
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, daysBetween, dayMonthWords, mondayOf, shortName, todayIn, zonedInstant } from '../../schedule/dates';
import { isBlankPickup, isLiveRun, isSignedPickup, LATE, reportIn } from '../../schedule/custody';
import { isDrop, sheetsOutFrom } from '../../schedule/handoffs';
import { NO_REPORT_AT } from '../../schedule/followUp';
import {
	cardWords,
	columnOf,
	lastCallWords,
	loadLabel,
	stopOfCard,
	whenWords,
	type Card,
	type CardAction,
	type CardKind,
	type GiveChoice,
	type Reason
} from '../../schedule/boardCards';
import { inGroup, insertTracked, newBatch, updateTracked } from './history';
import { appEdits, canChange } from './mode';
import { finishRun, firstName, isRunId, openRun, planRunIn, receiveSigned } from './petition';
import { disputed, personForOrganizer, setWhenWhere, settleNotCome, WHEN_WHERE_MAX, type Saved } from './runner';
import { giveAsk, markAssigned } from './sheetPlan';
import { nameCollector } from './report';
import { bringsThem, groupSettings, stillOut } from './homeNumbers';
import { openAsks, unansweredFrom } from './moreSheets';
import { servedBy } from './runFlags';
import { partOfTown } from './volunteer';

export type { Card, CardAction } from '../../schedule/boardCards';

type Group = typeof schema.org.$inferSelect;
type Run = typeof schema.sheet_run.$inferSelect;
type Person = typeof schema.person.$inferSelect;
type Booking = typeof schema.booking.$inferSelect;
type Shift = typeof schema.shift.$inferSelect;
type Change = typeof schema.change.$inferSelect;

const filled = (v: string | null | undefined) => (v ?? '').trim() !== '';
const q = encodeURIComponent;

/** "At the shift": the giver is the organizer who chose it, a member handing the sheets over there. */
export const AT_THE_SHIFT = 'At the shift';
/** A synced drop-off the organizer brings themself: the giver is the organizer who chose it. */
export const BRING_THEM = "I'll bring them";

/** The words "<first> keeps them" writes as a note on the person; the shift card is gone once the note is there. */
export const keepNote = (shiftDay: string) => `Keeps the blank sheets after dropping the ${dayMonthWords(shiftDay)} shift.`;

/** A card id's kind and key: `run:<id>`, `ask:<id>`, `plan:<booking>`, `out:<booking>`, `shift:<booking>`, `report:<booking>`. */
export function parseCardId(id: string): { kind: 'run' | 'ask' | 'plan' | 'out' | 'shift' | 'report'; key: string } | null {
	const at = id.indexOf(':');
	if (at < 1) return null;
	const kind = id.slice(0, at);
	const key = id.slice(at + 1);
	if (!key || !['run', 'ask', 'plan', 'out', 'shift', 'report'].includes(kind)) return null;
	return { kind: kind as 'run', key };
}

/** The runner who last gave this run back (`cantDo`), from its history: their key and name. */
function gaveBackBy(lines: Change[], run: Run): { key: string | null; name: string } | null {
	if (run.runner_key || run.runner || run.flag !== 'dropped') return null;
	const line = lines
		.filter((l) => l.record_key === run.id && !l.undone_at && !l.undoes && l.before?.runner && !l.after?.runner)
		.sort((a, b) => b.at.getTime() - a.at.getTime())[0];
	return line ? { key: (line.before!.runner_key as string | null) ?? null, name: String(line.before!.runner) } : null;
}

/** When the run's runner was given it: the newest history line that set this runner, else the run's first line. */
function givenAt(lines: Change[], run: Run): Date | null {
	const mine = lines.filter((l) => l.record_key === run.id && !l.undone_at && !l.undoes).sort((a, b) => b.at.getTime() - a.at.getTime());
	const set = mine.find((l) => l.after?.runner_key === run.runner_key && l.after?.runner === run.runner && (l.before?.runner ?? null) !== run.runner);
	return (set ?? mine[mine.length - 1])?.at ?? null;
}

/**
 * Every card for the group now (spec 8.2). `viewer`, the organizer's email,
 * decides "I'll do it myself" and "I set it up myself": offered only when the
 * viewer runs sheets as a person on People (spec 7). Run actions are moved
 * only; a synced group keeps the actions that are not runs; mirror has no
 * action that writes. Petition off: no cards (spec 8.4).
 */
export async function cardsFor(db: Db, group: Group, now: Date, viewer: string | null = null): Promise<Card[]> {
	if (!group.petition_on) return [];
	const scoped = forOrg(db, group.id);
	const zone = group.time_zone;
	const today = todayIn(zone, now);
	const monday = mondayOf(today);
	const sunday = addDays(monday, 6);
	const moved = appEdits(group.mode);
	const writes = canChange(group.mode);
	const [people, runs, plans, bookings, shifts, places, events, reports, contacts, members, handoffs, notes, asks] = await Promise.all([
		scoped.select(schema.person),
		scoped.select(schema.sheet_run),
		scoped.select(schema.sheet_plan),
		scoped.select(schema.booking),
		scoped.select(schema.shift),
		scoped.select(schema.place),
		scoped.select(schema.event),
		scoped.select(schema.shift_report),
		scoped.select(schema.contact),
		scoped.select(schema.member),
		scoped.select(schema.handoff),
		scoped.select(schema.note),
		openAsks(db, group.id)
	]);
	// History only for the live runs the board reads (the gave-back runner, the day a runner was given it).
	const liveIds = runs.filter(isLiveRun).map((r) => r.id);
	const lines = liveIds.length
		? await scoped.select(schema.change, and(eq(schema.change.table_name, 'sheet_run'), inArray(schema.change.record_key, liveIds)))
		: [];
	const personOf = new Map(people.map((p) => [p.source_key, p]));
	const shiftOf = new Map(shifts.map((s) => [s.source_key, s]));
	const bookingOf = new Map(bookings.map((b) => [b.source_key, b]));
	const reportOf = new Map(reports.map((r) => [r.booking_key, r]));
	// First name and last initial, so two people with one first name read apart (Dom, 2026-12-07).
	const first = (key: string | null | undefined) => (personOf.get(key ?? '')?.name ? shortName(personOf.get(key ?? '')?.name) : 'Someone');
	const self = viewer ? await personForOrganizer(db, group.id, viewer) : null;
	const selfRuns = !!self?.can_run_sheets && moved;

	const placeOfShift = (s: Shift | undefined): Card['place'] => {
		if (s?.place_key) {
			const p = places.find((x) => x.source_key === s.place_key);
			if (p) return { name: p.name, part: partOfTown(p.quadrant), address: p.address };
		}
		if (s?.event_key) {
			const e = events.find((x) => x.source_key === s.event_key);
			if (e) return { name: e.event ?? 'Event', part: null, address: e.address };
		}
		return { name: 'No shift booked yet', part: null, address: null };
	};
	const heldDays = (personKey: string) =>
		bookings.filter((b) => b.person_key === personKey && shiftOf.has(b.shift_key)).map((b) => ({ b, date: shiftOf.get(b.shift_key)!.date }));
	const lastCall = (personKey: string): string | null => {
		const c = contacts.filter((x) => x.person_key === personKey).sort((a, b) => b.at.getTime() - a.at.getTime())[0];
		if (!c) return null;
		const m = members.find((x) => x.email === c.by);
		const by = m?.name ? firstName(m.name) : c.by.startsWith('volunteer:') ? first(c.by.slice('volunteer:'.length)) : c.by.split('@')[0];
		return lastCallWords({ by, kind: c.kind, who: first(personKey), on: todayIn(zone, c.at) });
	};
	const call = (personKey: string | null | undefined): CardAction[] => {
		const p = personOf.get(personKey ?? '');
		return p && filled(p.phone) ? [{ kind: 'call', label: `Call ${first(p.source_key)}`, tel: p.phone!.replace(/[^\d+]/g, '') }] : [];
	};
	// Each runner's live runs not done: the load in a Give it to list.
	// A synced group gives on the plan or the ask, not a run: each lot given to the runner and
	// not delivered yet counts once (eight-volunteer run, 2026-12-07).
	const deliveredSince = (personKey: string, at: Date) =>
		handoffs.some((h) => h.person_key === personKey && isDrop(h.what_happened) && h.date >= todayIn(zone, at));
	const syncedLoad = (key: string) => {
		if (moved) return 0;
		const lots = new Set<string>();
		for (const p of plans) {
			if (p.giver_kind !== 'runner' || p.giver !== key || !p.assigned_at) continue;
			const b = bookingOf.get(p.booking_key);
			const s = b ? shiftOf.get(b.shift_key) : undefined;
			if (!b || !s || !HOLDS_SPOT.includes(b.state) || s.date < today || deliveredSince(p.person_key, p.assigned_at)) continue;
			lots.add(p.stack_id ?? `plan:${p.booking_key}`);
		}
		for (const a of asks) {
			if (a.giver_kind !== 'runner' || a.giver !== key || !a.assigned_at || deliveredSince(a.person_key, a.assigned_at)) continue;
			lots.add(a.stack_id ?? `ask:${a.id}`);
		}
		return lots.size;
	};
	const load = (key: string) => runs.filter((r) => r.runner_key === key && openRun(r)).length + syncedLoad(key);
	const runnerChoices = (exclude: (string | null | undefined)[]): GiveChoice[] =>
		people
			.filter((p) => p.can_run_sheets && !p.archived && !exclude.includes(p.source_key))
			.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
			.map((p) => ({ kind: 'runner' as const, who: p.source_key, label: loadLabel(firstName(p.name ?? "Someone"), load(p.source_key)) }));
	const giverChoices = (personKey: string, withPlan: boolean): GiveChoice[] => [
		...runnerChoices([personKey]),
		...(withPlan ? group.drop_spots.map((s) => ({ kind: 'spot' as const, who: s.name, label: s.name })) : []),
		...(withPlan && viewer ? [{ kind: 'member' as const, who: viewer.trim().toLowerCase(), label: AT_THE_SHIFT }] : [])
	];

	/** A synced drop-off: the runners, and the organizer choosing, who brings the sheets themself (no runner needed). */
	const dropChoices = (personKey: string): GiveChoice[] => [
		...runnerChoices([personKey]),
		...(viewer ? [{ kind: 'member' as const, who: viewer.trim().toLowerCase(), label: BRING_THEM }] : [])
	];

	/** A Give it to action, or none when nobody can be chosen: never an empty chooser. */
	const give = (label: string, choices: GiveChoice[]): CardAction[] => (choices.length ? [{ kind: 'give', label, choices }] : []);

	const cards: Card[] = [];
	const push = (f: {
		id: string;
		kind: CardKind;
		personKey: string;
		day: string | null;
		place: Card['place'];
		runner: string | null;
		runnerKey: string | null;
		whenWhere: string | null;
		stuckDays: number | null;
		sheets: number | null;
		blank?: boolean;
		done?: string | null;
		isDisputed?: boolean;
		/** False for a run whose person has no shift on record: its day is the run's own (I2). */
		onShift?: boolean;
		reason: Reason | null;
		actions: (column: Card['column']) => CardAction[];
	}) => {
		const blank = f.blank ?? false;
		const column = columnOf({ kind: f.kind, done: !!f.done, runner: f.runner, stuckDays: f.stuckDays, disputed: f.isDisputed });
		const who = first(f.personKey);
		const words = cardWords({ kind: f.kind, column, blank, who, sheets: f.sheets, day: f.day ?? today, runner: f.runner, doneOn: f.done ?? null, reason: f.reason });
		cards.push({
			id: f.id,
			kind: f.kind,
			column,
			stop: stopOfCard({ kind: f.kind, column, runner: f.runner, blank }),
			title: words.title,
			why: words.why,
			who,
			day: f.day ?? today,
			when: whenWords(f.kind, who, f.day, f.onShift ?? true),
			place: f.place,
			runner: f.runner,
			runnerKey: f.runnerKey,
			whenWhere: f.whenWhere,
			stuckDays: f.stuckDays,
			lastCall: lastCall(f.personKey),
			sheets: f.sheets,
			blank,
			actions: f.actions(column)
		});
	};

	// The newest open ask per person, unanswered (moreSheets' own rule): an answered ask left open beside a later one never shows.
	const askOf = new Map<string, (typeof asks)[number]>();
	for (const a of asks) if (!askOf.has(a.person_key)) askOf.set(a.person_key, a);
	for (const [key, a] of [...askOf]) if (!unansweredFrom(a, runs, handoffs, zone, now)) askOf.delete(key);
	const askFrom = (a: (typeof asks)[number]): 'followUp' | 'own' => (reports.some((r) => r.person_key === a.person_key && r.finished_at?.getTime() === a.asked_at.getTime()) ? 'followUp' : 'own');

	// ---- Runs: drop-offs and pick-ups ----
	for (const r of runs) {
		if (!isLiveRun(r)) continue;
		const isDisputed = disputed(r);
		const doneOn = r.done_at ? todayIn(zone, r.done_at) : null;
		if (doneOn && !isDisputed && (doneOn < monday || doneOn > sunday)) continue;
		const booked = r.booking_key ? bookingOf.get(r.booking_key) : undefined;
		const ask = asks.find((a) => a.run_id === r.id);
		// The shift the run serves: a pickup's own, an ask's next shift, else the person's next held shift by the run's day.
		const served =
			booked ??
			(ask?.booking_key ? bookingOf.get(ask.booking_key) : undefined) ??
			(r.kind === 'delivery' ? (servedBy(r, heldDays(r.person_key), doneOn ? r.date : today, HOLDS_SPOT) ?? undefined) : undefined);
		const shift = served ? shiftOf.get(served.shift_key) : undefined;
		const blank = isBlankPickup(r);
		const runner = r.runner ? firstName(r.runner) : null;
		const since = r.runner && !filled(r.when_where) && !r.done_at ? givenAt(lines, r) : null;
		const stuckDays = since ? Math.max(0, daysBetween(todayIn(zone, since), today)) : null;
		const was = gaveBackBy(lines, r);
		const reason: Reason | null = isDisputed
			? { kind: 'disputed' }
			: was
				? { kind: 'gaveBack', was: firstName(was.name) }
				: runner
					? stuckDays !== null
						? { kind: 'stuck', days: stuckDays }
						: null
					: blank
						? { kind: 'dropped' }
						: ask && askOf.get(ask.person_key)?.id === ask.id
							? { kind: 'asked', on: todayIn(zone, ask.asked_at), today, from: askFrom(ask), pickup: false }
							: r.kind === 'pickup'
								? { kind: 'signedPickup' }
								: plans.some((p) => p.person_key === r.person_key && p.has === 'dropoff')
									? { kind: 'asked', on: today, today, from: 'booking', pickup: false }
									: null;
		push({
			id: `run:${r.id}`,
			kind: r.kind === 'delivery' ? 'drop' : 'pick',
			personKey: r.person_key,
			day: shift?.date ?? r.date,
			place: placeOfShift(shift),
			runner,
			runnerKey: r.runner_key,
			whenWhere: r.when_where,
			stuckDays,
			sheets: r.kind === 'pickup' && r.done_at ? (r.taken ?? r.sheets) : r.sheets,
			blank,
			done: doneOn,
			isDisputed,
			onShift: !!shift,
			reason,
			actions: (column) => {
				if (column === 'done') return [];
				// "<first> has them" writes the run: moved only (spec 9).
				if (isDisputed) return moved ? [...call(r.person_key), { kind: 'hasThem', label: `${first(r.person_key)} has them` }] : call(r.person_key);
				// Runs are moved-only: elsewhere the card is read only, with only the phone.
				if (!moved) return column === 'need' && r.runner_key ? call(r.runner_key) : [];
				const choices = runnerChoices([r.person_key, r.runner_key, was?.key]);
				if (column === 'prog')
					return [
						{ kind: 'done', label: 'Mark done' },
						{ kind: 'whenWhere', label: filled(r.when_where) ? 'Change when and where' : 'Set when and where' },
						...give('Change runner', choices)
					];
				if (r.runner)
					return [
						...call(r.runner_key),
						...give('Give it to someone else', choices),
						...(selfRuns && self!.source_key !== r.runner_key ? [{ kind: 'self' as const, label: 'I set it up myself' }] : [])
					];
				return [...give('Give it to a runner', choices), ...(selfRuns ? [{ kind: 'self' as const, label: "I'll do it myself" }] : [])];
			}
		});
	}

	// ---- Asks for more sheets with no run: a pick-up (Blank sheets to collect), or a synced drop-off ----
	const collectFor = new Set<string>();
	for (const a of askOf.values()) {
		if (a.run_id) continue;
		const booking = liveBooking(a.booking_key, a.person_key, bookings, shiftOf, today);
		const plan = booking ? plans.find((p) => p.booking_key === booking.source_key) : undefined;
		// Planned already: a giver named on the ask (synced, C1) or on its shift's plan after the ask, or a runner on the way with blank sheets.
		// In a synced group the ask is its own lot of paper (C1): a giver on the shift's plan never answers it (2026-12-07).
		if (a.assigned_at || (moved && plan?.assigned_at && plan.assigned_at >= a.asked_at)) continue;
		if (runs.some((r) => r.person_key === a.person_key && r.kind === 'delivery' && openRun(r) && r.runner && r.date >= todayIn(zone, a.asked_at))) continue;
		const shift = booking ? shiftOf.get(booking.shift_key) : undefined;
		const pickup = a.how === 'pickup';
		if (booking) collectFor.add(booking.source_key);
		push({
			id: `ask:${a.id}`,
			kind: pickup ? 'collect' : 'drop',
			personKey: a.person_key,
			day: shift?.date ?? null,
			place: placeOfShift(shift),
			runner: null,
			runnerKey: null,
			whenWhere: null,
			stuckDays: null,
			sheets: a.count,
			reason: { kind: 'asked', on: todayIn(zone, a.asked_at), today, from: askFrom(a), pickup },
			actions: () => {
				if (!writes) return [];
				// A synced ask with no stack of its own has nothing to write the Sheet log from: read only.
				if (!moved && !a.stack_id) return [];
				// A synced ask names its giver on the ask itself, so its own stack writes the Sheet log (giveAsk, C1): a drop-off a runner or the organizer.
				if (!pickup) return give('Give it to', dropChoices(a.person_key));
				// A synced pick-up: a runner or a drop spot, and "At the shift" when the ask has a shift.
				const choices = moved
					? giverChoices(a.person_key, !!plan)
					: [...giverChoices(a.person_key, true)].filter((c) => c.kind !== 'member' || !!booking);
				return [...give('Give it to', choices), ...(selfRuns ? [{ kind: 'self' as const, label: "I'll do it myself" }] : [])];
			}
		});
	}

	// ---- Plans from booking with no giver: a pick-up anywhere; a synced drop-off (a moved one has its run) ----
	const dayOfPlan = (p: (typeof plans)[number]) => shiftOf.get(bookingOf.get(p.booking_key)?.shift_key ?? '')?.date ?? '';
	for (const p of [...plans].sort((a, b) => dayOfPlan(a).localeCompare(dayOfPlan(b)))) {
		const b = bookingOf.get(p.booking_key);
		const s = b ? shiftOf.get(b.shift_key) : undefined;
		if (!b || !s || !HOLDS_SPOT.includes(b.state) || s.date < today || p.assigned_at || collectFor.has(b.source_key)) continue;
		if (p.has !== 'pickup' && !(p.has === 'dropoff' && !moved)) continue;
		// One card per person: their soonest shift's plan.
		if (cards.some((c) => c.id.startsWith('plan:') && bookingOf.get(c.id.slice(5))?.person_key === p.person_key)) continue;
		const pickup = p.has === 'pickup';
		push({
			id: `plan:${p.booking_key}`,
			kind: pickup ? 'collect' : 'drop',
			personKey: p.person_key,
			day: s.date,
			place: placeOfShift(s),
			runner: null,
			runnerKey: null,
			whenWhere: null,
			stuckDays: null,
			sheets: p.sheets,
			reason: { kind: 'asked', on: today, today, from: 'booking', pickup },
			actions: () => {
				if (!writes) return [];
				const choices = pickup ? giverChoices(p.person_key, true) : dropChoices(p.person_key);
				return [...give('Give it to', choices), ...(selfRuns ? [{ kind: 'self' as const, label: "I'll do it myself" }] : [])];
			}
		});
	}

	// ---- Signed sheets out: nobody to collect them, or "I'll bring them to you" ----
	const { overdueDays } = await groupSettings(db, group);
	const out = await stillOut(db, group.id, today, overdueDays);
	for (const o of [...out.shifts, ...out.unwritten]) {
		if (o.withRunner || o.run) continue;
		const w = o.way;
		const report = reportOf.get(o.bookingKey);
		const shift = shiftOf.get(o.shiftKey);
		const base = { personKey: o.personKey, day: o.date, place: placeOfShift(shift), runner: null, runnerKey: null, whenWhere: null, stuckDays: null, sheets: report?.sheets ?? null };
		if (bringsThem(o)) {
			push({ ...base, id: `out:${o.bookingKey}`, kind: 'bring', reason: null, actions: () => (moved ? [{ kind: 'gotThem', label: 'Got them' }] : []) });
			continue;
		}
		const taken = filled(o.collector) || (w?.how === 'dropoff' && filled(w.who)) || (w?.how === 'handover' && (o.toMember || filled(w.who))) || w?.how === 'keep' || w?.how === 'none';
		if (taken) continue;
		push({
			...base,
			id: `out:${o.bookingKey}`,
			kind: 'pick',
			reason: w?.how === 'pickup' ? { kind: 'signedPickup' } : { kind: 'noCollector' },
			actions: () =>
				!writes
					? []
					: [...give('Give it to a runner', runnerChoices([o.personKey])), ...(selfRuns ? [{ kind: 'self' as const, label: "I'll do it myself" }] : [])]
		});
	}

	// ---- A dropped shift whose person still holds blank sheets ----
	const shiftCardFor = new Set<string>();
	const dropped = bookings
		.filter((b) => b.state === 'cancelled' && b.cancel_reason !== 'swapped' && (shiftOf.get(b.shift_key)?.date ?? '') >= today)
		.sort((a, b) => shiftOf.get(a.shift_key)!.date.localeCompare(shiftOf.get(b.shift_key)!.date));
	for (const b of dropped) {
		if (shiftCardFor.has(b.person_key)) continue;
		const s = shiftOf.get(b.shift_key)!;
		const held = sheetsOutFrom(handoffs.filter((h) => h.person_key === b.person_key));
		if (held <= 0) continue;
		if (notes.some((n) => n.person_key === b.person_key && n.text === keepNote(s.date))) continue;
		// Get the blank sheets back made a pick-up for this booking: its run card stands for it.
		if (runs.some((r) => isBlankPickup(r) && r.booking_key === b.source_key && isLiveRun(r))) continue;
		shiftCardFor.add(b.person_key);
		push({
			id: `shift:${b.source_key}`,
			kind: 'shift',
			personKey: b.person_key,
			day: s.date,
			place: placeOfShift(s),
			runner: null,
			runnerKey: null,
			whenWhere: null,
			stuckDays: null,
			sheets: held,
			reason: { kind: 'shift', held },
			actions: () => [
				...call(b.person_key),
				...(moved ? [{ kind: 'fetch' as const, label: 'Get the blank sheets back' }] : []),
				...(writes ? [{ kind: 'keep' as const, label: `${first(b.person_key)} keeps them` }] : [])
			]
		});
	}

	// ---- A report not in by the next evening (spec 6's Updates line, as a card) ----
	if (writes) {
		for (const b of bookings) {
			if (!HOLDS_SPOT.includes(b.state)) continue;
			const s = shiftOf.get(b.shift_key);
			if (!s || daysBetween(s.date, today) > LATE.reportOfferDays) continue;
			if (zonedInstant(addDays(s.date, 1), NO_REPORT_AT, zone) > now) continue;
			const r = reportOf.get(b.source_key);
			if (reportIn({ finishedAt: r?.finished_at ?? null, afterDone: b.after_done, attendance: b.attendance, withCirculator: b.with_circulator, receipt: filled(b.retriever) })) continue;
			push({
				id: `report:${b.source_key}`,
				kind: 'report',
				personKey: b.person_key,
				day: s.date,
				place: placeOfShift(s),
				runner: null,
				runnerKey: null,
				whenWhere: null,
				stuckDays: null,
				sheets: null,
				reason: { kind: 'report' },
				actions: () => [...call(b.person_key), { kind: 'people', label: `Open ${first(b.person_key)} in People`, href: `/people/${q(b.person_key)}` }]
			});
		}
	}

	const order = { need: 0, prog: 1, done: 2 } as const;
	return cards.sort((a, b) => order[a.column] - order[b.column] || (a.column === 'done' ? b.day.localeCompare(a.day) : a.day.localeCompare(b.day)) || a.id.localeCompare(b.id));
}

// ---- Actions ----

const NO_CARD = 'That card has changed. Look again.';
const RUNS_MOVED = 'Runs are for groups that have moved over.';
const no = (why: string): Saved => ({ ok: false, why });

/** A refusal raised inside a transaction, so the writes before it roll back. */
class Refused extends Error {
	constructor(readonly why: string) {
		super(why);
	}
}

/** Runs `fn` under the group's lock; a `Refused` rolls the transaction back and answers the refusal. */
async function locked(db: Db, orgId: string, fn: (t: Db) => Promise<Saved>): Promise<Saved> {
	try {
		return await inGroup(db, orgId, fn);
	} catch (e) {
		if (e instanceof Refused) return no(e.why);
		throw e;
	}
}

async function organizerOf(t: Db, orgId: string, by: string) {
	const [m] = await forOrg(t, orgId).select(schema.member, eq(schema.member.email, by.trim().toLowerCase()));
	return m?.role === 'organizer' ? m : null;
}

/** The organizer as a runner (spec 7): their People record matched by email, marked Runner. */
async function selfRunner(t: Db, orgId: string, by: string): Promise<Person> {
	const p = await personForOrganizer(t, orgId, by);
	if (!p || !p.can_run_sheets) throw new Refused('To run sheets yourself, be on People with the Runner tick, under your sign-in email.');
	return p;
}

const cleanLine = (text: string) => {
	const line = text.replace(/\s+/g, ' ').trim();
	if (!line) throw new Refused("Type when and where, for example Mon 9 am, at Sam's door.");
	if (line.length > WHEN_WHERE_MAX) throw new Refused(`Keep it to one line, ${WHEN_WHERE_MAX} letters or fewer.`);
	return line;
};

/** A live run, open, in a moved group, for a board action. */
async function runFor(t: Db, group: Group, runId: string): Promise<Run> {
	if (!appEdits(group.mode)) throw new Refused(RUNS_MOVED);
	if (!isRunId(runId)) throw new Refused(NO_CARD);
	const [run] = await forOrg(t, group.id).select(schema.sheet_run, eq(schema.sheet_run.id, runId));
	if (!run || !openRun(run)) throw new Refused(NO_CARD);
	return run;
}

/**
 * Takes the runner off a run that has one, in the batch, so `planRunIn` can
 * give it again: the When and where goes with them (the mockup's Change
 * runner clears it).
 */
async function clearRunner(t: Db, orgId: string, who: { by: string; batch: string }, run: Run) {
	if (!run.runner && !run.runner_key) return;
	await updateTracked(t, orgId, { ...who, words: `${firstName(run.runner)} no longer has the run.` }, 'sheet_run', run.id, {
		runner: null,
		runner_key: null,
		runner_knows: false,
		when_where: null,
		when_where_by: null,
		when_where_at: null
	});
}

/** Gives an open run to a runner through `planRunIn` (the one way a moved group names a runner), in the batch. */
async function giveRun(t: Db, group: Group, who: { by: string; batch: string }, run: Run, runner: Person, knows: boolean): Promise<string> {
	await clearRunner(t, group.id, who, run);
	const made = await planRunIn(
		t,
		group.id,
		who.by,
		{ kind: run.kind, personKey: run.person_key, runner: runner.name?.trim() || firstName(runner.name), runnerKey: runner.source_key, date: run.date, where: null, sheets: null, runnerKnows: knows, runId: run.id },
		who.batch
	);
	if (!made) throw new Refused(NO_CARD);
	if (!made.ok) throw new Refused(made.why);
	return made.change;
}

async function runnerPerson(t: Db, orgId: string, key: string, not: (string | null)[]): Promise<Person> {
	const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, key));
	if (!p || !p.can_run_sheets || p.archived || not.includes(p.source_key)) throw new Refused('Choose one of the runners on the list.');
	return p;
}

/** The person's open pick-up still waiting for a runner, the booking's own first. */
async function waitingPickup(t: Db, orgId: string, personKey: string, bookingKey: string) {
	const r = schema.sheet_run;
	return (await forOrg(t, orgId).select(r, and(eq(r.person_key, personKey), eq(r.kind, 'pickup'), isNull(r.done_at))))
		.filter((x) => openRun(x) && isSignedPickup(x) && !x.runner && (!x.booking_key || x.booking_key === bookingKey))
		.sort((a, b) => Number(b.booking_key === bookingKey) - Number(a.booking_key === bookingKey))[0];
}

/** The day a giver meets the volunteer: their shift's day, else today. */
/**
 * The booking an ask is for, as it stands: its own while that still holds a
 * spot on a shift not yet past, else the person's soonest booking that does
 * (their shift was cancelled or moved), else none ("No shift booked yet", and
 * no "At the shift"). Walkthrough 2026-12-07.
 */
export function liveBooking<B extends { source_key: string; person_key: string; shift_key: string; state: string }>(
	bookingKey: string | null,
	personKey: string,
	bookings: B[],
	shiftOf: Map<string, { date: string }>,
	today: string
): B | undefined {
	const live = (b: B | undefined) => !!b && HOLDS_SPOT.includes(b.state as never) && (shiftOf.get(b.shift_key)?.date ?? '') >= today;
	const own = bookingKey ? bookings.find((b) => b.source_key === bookingKey) : undefined;
	if (live(own)) return own;
	return bookings
		.filter((b) => b.person_key === personKey && live(b))
		.sort((a, b) => shiftOf.get(a.shift_key)!.date.localeCompare(shiftOf.get(b.shift_key)!.date))[0];
}

/** The ask's booking key as it stands (`liveBooking`), read from the database. */
async function liveAskBooking(t: Db, group: Group, a: { booking_key: string | null; person_key: string }, now: Date): Promise<string | null> {
	const scoped = forOrg(t, group.id);
	const mine = await scoped.select(schema.booking, eq(schema.booking.person_key, a.person_key));
	const shifts = mine.length ? await scoped.select(schema.shift, inArray(schema.shift.source_key, mine.map((b) => b.shift_key))) : [];
	const shiftOf = new Map(shifts.map((s) => [s.source_key, s]));
	return liveBooking(a.booking_key, a.person_key, mine, shiftOf, todayIn(group.time_zone, now))?.source_key ?? null;
}

async function shiftDay(t: Db, group: Group, bookingKey: string | null, now: Date): Promise<string> {
	if (bookingKey) {
		const [b] = await forOrg(t, group.id).select(schema.booking, eq(schema.booking.source_key, bookingKey));
		const [s] = b ? await forOrg(t, group.id).select(schema.shift, eq(schema.shift.source_key, b.shift_key)) : [];
		if (s) return s.date;
	}
	return todayIn(group.time_zone, now);
}

/** A new delivery run with `runner` to the person who picks up, by their shift's day (a moved group names a runner through a run). */
async function deliveryTo(t: Db, group: Group, who: { by: string; batch: string }, personKey: string, sheets: number | null, bookingKey: string | null, runner: Person, knows: boolean, now: Date) {
	const made = await planRunIn(
		t,
		group.id,
		who.by,
		{ kind: 'delivery', personKey, runner: runner.name?.trim() || firstName(runner.name), runnerKey: runner.source_key, date: await shiftDay(t, group, bookingKey, now), where: null, sheets, runnerKnows: knows },
		who.batch
	);
	if (!made) throw new Refused(NO_CARD);
	if (!made.ok) throw new Refused(made.why);
	return made;
}

/**
 * Give it to (spec 8.2): a runner, or for blank sheets to collect a drop spot
 * or "At the shift". A run is given through `planRunIn` (Change runner and Give
 * it to someone else take the old runner off first, in the same batch); the
 * runner who gave it back is refused. Signed sheets go through
 * `nameCollector`; a giver on a plan through `markAssigned`. One batch, with
 * Undo. Mirror refuses everything; a synced group refuses run actions.
 */
export async function giveTo(db: Db, group: Group, by: string, cardId: string, choice: { kind: 'runner' | 'spot' | 'member'; who: string }, now: Date = new Date()): Promise<Saved> {
	const id = parseCardId(cardId);
	if (!id || !canChange(group.mode)) return no(NO_CARD);
	if (!(await organizerOf(db, group.id, by))) return no('Only an organizer can give a run.');
	const scoped = forOrg(db, group.id);
	if (id.kind === 'run') {
		if (choice.kind !== 'runner') return no('Choose one of the runners on the list.');
		return locked(db, group.id, async (t) => {
			const run = await runFor(t, group, id.key);
			const lines = await forOrg(t, group.id).select(schema.change, and(eq(schema.change.table_name, 'sheet_run'), eq(schema.change.record_key, run.id)));
			const was = gaveBackBy(lines, run);
			if (was?.key === choice.who) throw new Refused(`${firstName(was.name)} gave this run back. Choose someone else.`);
			const runner = await runnerPerson(t, group.id, choice.who, [run.person_key, run.runner_key]);
			const change = await giveRun(t, group, { by, batch: newBatch() }, run, runner, false);
			const name = firstName(runner.name);
			const [p] = await forOrg(t, group.id).select(schema.person, eq(schema.person.source_key, run.person_key));
			return { ok: true, words: `Given to ${name}. It's on ${name}'s Sheet runs now, with ${firstName(p?.name)}'s number.`, change };
		});
	}
	if (id.kind === 'out') {
		if (choice.kind === 'spot') return no('Choose one of the runners on the list.');
		const r = await nameCollector(db, group.id, by, id.key, { who: choice.who, whoKind: choice.kind === 'runner' ? 'runner' : 'member', where: null, day: null, when: null }, { now });
		return r;
	}
	if (id.kind === 'ask' || id.kind === 'plan') {
		let personKey: string;
		let bookingKey: string | null;
		let sheets: number | null;
		if (id.kind === 'ask') {
			const [a] = await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, id.key));
			if (!a || a.closed_at) return no(NO_CARD);
			// A drop-off ask in a moved group is its run's card; in a synced group a runner or the organizer, never a drop spot.
			if (a.how === 'dropoff' && (appEdits(group.mode) || choice.kind === 'spot')) return no(NO_CARD);
			// Synced: the giver goes on the ask, never on the booking's plan, whose stack is an older lot (C1).
			if (!appEdits(group.mode)) {
				// "At the shift" needs a shift still booked; an organizer bringing a drop-off does not.
				const live = await liveAskBooking(db, group, a, now);
				if (choice.kind === 'member' && a.how !== 'dropoff' && !live) return no('Choose one of the runners on the list.');
				const day = await shiftDay(db, group, live, now);
				return giveAsk(db, group.id, by, a.id, { kind: choice.kind, who: choice.who, day }, { now });
			}
			personKey = a.person_key;
			bookingKey = a.booking_key;
			sheets = a.count;
		} else {
			const [p] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, id.key));
			if (!p || p.assigned_at) return no(NO_CARD);
			personKey = p.person_key;
			bookingKey = p.booking_key;
			sheets = p.sheets;
		}
		// A moved group names a runner through a run (markAssigned refuses a runner there): a drop-off with that runner.
		if (choice.kind === 'runner' && appEdits(group.mode)) {
			return locked(db, group.id, async (t) => {
				const runner = await runnerPerson(t, group.id, choice.who, [personKey]);
				const made = await deliveryTo(t, group, { by, batch: newBatch() }, personKey, sheets, bookingKey, runner, false, now);
				return { ok: true, words: made.words, change: made.change };
			});
		}
		if (!bookingKey) return no('Choose one of the runners on the list.');
		const day = await shiftDay(db, group, bookingKey, now);
		return markAssigned(db, group.id, by, bookingKey, { kind: choice.kind, who: choice.who, day }, { now });
	}
	return no(NO_CARD);
}

/**
 * "I'll do it myself" and "I set it up myself" (spec 8.2): the run goes to
 * the organizer, as the person on People they run sheets as (spec 7), with the
 * When and where they typed, in one batch with Undo. Moved groups only.
 */
export async function doItMyself(db: Db, group: Group, by: string, cardId: string, whenWhere: string, now: Date = new Date()): Promise<Saved> {
	const id = parseCardId(cardId);
	if (!id || !canChange(group.mode)) return no(NO_CARD);
	if (!appEdits(group.mode)) return no(RUNS_MOVED);
	if (!(await organizerOf(db, group.id, by))) return no('Only an organizer can take a run.');
	return locked(db, group.id, async (t) => {
		const line = cleanLine(whenWhere);
		const me = await selfRunner(t, group.id, by);
		const who = { by, batch: newBatch() };
		const scoped = forOrg(t, group.id);
		let runId: string;
		let change: string;
		if (id.kind === 'run') {
			const run = await runFor(t, group, id.key);
			change = await giveRun(t, group, who, run, me, true);
			runId = run.id;
		} else if (id.kind === 'out') {
			const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, id.key));
			// Checked again under the lock: the signed sheets are still out and nobody collects them yet.
			if (!b || !(b.with_circulator && b.with_circulator > 0) || filled(b.retriever)) throw new Refused(NO_CARD);
			const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, b.source_key));
			if (filled(plan?.collector)) throw new Refused(NO_CARD);
			const taken = (await scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, b.person_key))).some((r) => isSignedPickup(r) && openRun(r) && !!r.runner);
			if (taken) throw new Refused(NO_CARD);
			const [report] = await scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, b.source_key));
			const open = await waitingPickup(t, group.id, b.person_key, b.source_key);
			const made = await planRunIn(
				t,
				group.id,
				by,
				{ kind: 'pickup', personKey: b.person_key, runner: me.name?.trim() || firstName(me.name), runnerKey: me.source_key, date: todayIn(group.time_zone, now), where: null, sheets: report?.sheets ?? null, runnerKnows: true, ...(open ? { runId: open.id } : {}) },
				who.batch
			);
			if (!made) throw new Refused(NO_CARD);
			if (!made.ok) throw new Refused(made.why);
			runId = made.id;
			change = made.change;
		} else if (id.kind === 'ask' || id.kind === 'plan') {
			const [a] = id.kind === 'ask' ? await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, id.key)) : [];
			const [p] = id.kind === 'plan' ? await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, id.key)) : [];
			const personKey = a?.person_key ?? p?.person_key;
			if (!personKey || (a && a.closed_at) || (p && p.assigned_at)) throw new Refused(NO_CARD);
			const made = await deliveryTo(t, group, who, personKey, a?.count ?? p?.sheets ?? null, a?.booking_key ?? p?.booking_key ?? null, me, true, now);
			runId = made.id;
			change = made.change;
		} else throw new Refused(NO_CARD);
		await updateTracked(t, group.id, { ...who, words: `When and where: ${line}` }, 'sheet_run', runId, { when_where: line, when_where_by: by, when_where_at: now });
		return { ok: true, words: `Saved. It's on your runs now, ${firstName(me.name)}.`, change };
	});
}

/** Set or Change when and where on a run card: `setWhenWhere`, the runner's own save, as an organizer. */
export async function whenWhereFor(db: Db, group: Group, by: string, cardId: string, text: string): Promise<Saved> {
	const id = parseCardId(cardId);
	if (id?.kind !== 'run' || !appEdits(group.mode)) return no(NO_CARD);
	return (await setWhenWhere(db, group.id, by, id.key, text)) ?? no(NO_CARD);
}

/**
 * Mark done on a run card: `finishRun` with the run's own count and place. It
 * checks the run again under the lock, with its runner, so a run taken off its
 * runner meanwhile is refused; a blank pick-up goes to stock there (I1).
 */
export async function markDone(db: Db, group: Group, by: string, cardId: string, now: Date = new Date()): Promise<Saved> {
	const id = parseCardId(cardId);
	if (id?.kind !== 'run' || !appEdits(group.mode) || !isRunId(id.key)) return no(NO_CARD);
	if (!(await organizerOf(db, group.id, by))) return no('Only an organizer can mark a run done.');
	const [run] = await forOrg(db, group.id).select(schema.sheet_run, eq(schema.sheet_run.id, id.key));
	if (!run?.runner_key) return no(NO_CARD);
	const done = await finishRun(db, group.id, by, id.key, { sheets: null, signatures: null, where: null }, todayIn(group.time_zone, now), { runnerKey: run.runner_key });
	return done?.change ? { ok: true, words: 'Marked done.', change: done.change } : no(NO_CARD);
}

/** "<first> has them" on a delivery the volunteer said never came: `settleNotCome`. */
export async function hasThem(db: Db, group: Group, by: string, cardId: string): Promise<Saved> {
	const id = parseCardId(cardId);
	// A run write: moved groups only (spec 9).
	if (id?.kind !== 'run' || !appEdits(group.mode)) return no(NO_CARD);
	if (!(await organizerOf(db, group.id, by))) return no(NO_CARD);
	return (await settleNotCome(db, group.id, by, id.key)) ?? no(NO_CARD);
}

/** Got them on "I'll bring them to you": the organizer's receipt, `receiveSigned`. Moved groups only. */
export async function gotThemFor(db: Db, group: Group, by: string, cardId: string): Promise<Saved> {
	const id = parseCardId(cardId);
	if (id?.kind !== 'out' || !appEdits(group.mode)) return no(NO_CARD);
	const r = await receiveSigned(db, group.id, by, [id.key], null);
	if (!r) return no(NO_CARD);
	return r.ok ? { ok: true, words: r.words, change: r.change } : r;
}

/**
 * The dropped shift's booking, its shift and its person, for the two
 * shift-card actions, checked under the lock as the card reads it: cancelled,
 * not swapped, today or later, sheets still held, not kept already and with no
 * live blank pick-up for it.
 */
async function droppedShift(t: Db, group: Group, bookingKey: string, now: Date) {
	const scoped = forOrg(t, group.id);
	const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
	if (!b || b.state !== 'cancelled' || b.cancel_reason === 'swapped') throw new Refused(NO_CARD);
	const [s] = await scoped.select(schema.shift, eq(schema.shift.source_key, b.shift_key));
	const [p] = await scoped.select(schema.person, eq(schema.person.source_key, b.person_key));
	if (!s || !p || s.date < todayIn(group.time_zone, now)) throw new Refused(NO_CARD);
	const held = sheetsOutFrom(await scoped.select(schema.handoff, eq(schema.handoff.person_key, p.source_key)));
	if (held <= 0) throw new Refused(NO_CARD);
	const notes = await scoped.select(schema.note, eq(schema.note.person_key, p.source_key));
	if (notes.some((n) => n.text === keepNote(s.date))) throw new Refused(NO_CARD);
	const runs = await scoped.select(schema.sheet_run, eq(schema.sheet_run.booking_key, b.source_key));
	if (runs.some((r) => isBlankPickup(r) && isLiveRun(r))) throw new Refused(NO_CARD);
	return { b, s, p, held };
}

/**
 * Get the blank sheets back (spec 8.2): the dropped shift becomes a pick-up
 * that needs a runner, a pickup run for the cancelled booking with the sheets
 * the person holds. Tracked, with Undo. Moved groups only.
 */
export async function fetchBlank(db: Db, group: Group, by: string, cardId: string, now: Date = new Date()): Promise<Saved> {
	const id = parseCardId(cardId);
	if (id?.kind !== 'shift') return no(NO_CARD);
	if (!appEdits(group.mode)) return no(RUNS_MOVED);
	if (!(await organizerOf(db, group.id, by))) return no(NO_CARD);
	return locked(db, group.id, async (t) => {
		const { b, p, held } = await droppedShift(t, group, id.key, now);
		const first = firstName(p.name);
		const made = await insertTracked(t, group.id, { by, batch: newBatch(), words: `Pick up ${first}'s ${held} blank sheets: no runner yet.` }, 'sheet_run', {
			kind: 'pickup',
			blank: true,
			person_key: p.source_key,
			runner: null,
			runner_key: null,
			date: todayIn(group.time_zone, now),
			where_text: [p.home_address, p.unit].filter(filled).join(', ') || null,
			sheets: held,
			runner_knows: false,
			booking_key: b.source_key,
			assigned_by: by.trim().toLowerCase()
		});
		return { ok: true, words: `A pick-up of ${first}'s blank sheets is waiting for a runner.`, change: made.change };
	});
}

/** "<first> keeps them" (spec 8.2): a dated note on the person says so, and the card goes. Tracked, with Undo. */
export async function keepBlank(db: Db, group: Group, by: string, cardId: string, now: Date = new Date()): Promise<Saved> {
	const id = parseCardId(cardId);
	if (id?.kind !== 'shift' || !canChange(group.mode)) return no(NO_CARD);
	if (!(await organizerOf(db, group.id, by))) return no(NO_CARD);
	return locked(db, group.id, async (t) => {
		const { s, p } = await droppedShift(t, group, id.key, now);
		const text = keepNote(s.date);
		const first = firstName(p.name);
		const made = await insertTracked(t, group.id, { by, batch: newBatch(), words: `${first}: ${text}` }, 'note', { person_key: p.source_key, at: now, by, text });
		return { ok: true, words: `Done. ${first} keeps the sheets for a later shift.`, change: made.change };
	});
}

// ---- The saved view (spec 8.1) ----

export type PipelineView = 'highlights' | 'board';

/** The view an organizer's Pipeline opens on: their last choice, else Highlights. */
export async function viewOf(db: Db, orgId: string, memberId: string): Promise<PipelineView> {
	const [m] = await forOrg(db, orgId).select(schema.member, eq(schema.member.id, memberId));
	return m?.pipeline_view ?? 'highlights';
}

/**
 * Saves the view an organizer chose, and says whether it changed where the
 * Pipeline opens. A preference, not a record: untracked, like `updates_seen_at`.
 */
export async function saveView(db: Db, orgId: string, memberId: string, view: PipelineView): Promise<boolean> {
	const was = await viewOf(db, orgId, memberId);
	await forOrg(db, orgId).update(schema.member, { pipeline_view: view }, eq(schema.member.id, memberId));
	return was !== view;
}
