import ExcelJS from 'exceljs';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { handoffEffect, ownRows } from '../../schedule/handoffs';
import { todayIn } from '../../schedule/dates';
import { isLiveRun, isSignedPickup } from '../../schedule/custody';
import { clockCell, rowIdOf } from '../sync/shiftCells';
import {
	COLLECT_AT_HEADER,
	COLLECTED_HEADER,
	COLLECTION_HEADER,
	DELIVERY_INSTRUCTIONS_HEADER,
	FOR_SHIFT_HEADER,
	FRIEND_NO,
	FRIEND_YES,
	GOING_WITH_FRIEND_HEADER,
	HANDOFF_HEADER,
	ID_HEADER,
	SCHEDULED_HEADER,
	BUDDY_NO,
	BUDDY_YES,
	WENT_INSTEAD_TO_HEADER,
	WHO_COLLECTS_HEADER
} from '../../workbook/shape';
import { parseDate, parseText } from '../../workbook/cells';
import { columnOf, SHEET_LOG_TAB } from '../sync/outbox';
import { stackCells, stackFacts, type SheetLogHeader, type StackFacts, type StackPlan } from '../sync/sheetLog';
import { appEdits } from './mode';
import { wentElsewhere } from '../../schedule/followUp';

type Request = typeof schema.sheet_request.$inferSelect;
type Handoff = typeof schema.handoff.$inferSelect;
type Stack = typeof schema.sheet_stack.$inferSelect;
type Run = typeof schema.sheet_run.$inferSelect;

type Col = [header: string, value: (row: never) => unknown];
const col = <T>(header: string, value: (row: T) => unknown): Col => [header, value as (row: never) => unknown];

function sheet(book: ExcelJS.Workbook, name: string, cols: Col[], rows: unknown[]) {
	const ws = book.addWorksheet(name);
	ws.addRow(cols.map(([h]) => h));
	ws.getRow(1).font = { bold: true };
	for (const r of rows) ws.addRow(cols.map(([, v]) => v(r as never) ?? ''));
	ws.columns.forEach((c) => (c.width = 18));
}

/**
 * Everything the group has, as one Excel file (spec section 13). Tabs use the
 * workbook's names, plus History. It holds phones and addresses.
 */
export async function exportWorkbook(db: Db, orgId: string, zone: string): Promise<Buffer> {
	const scoped = forOrg(db, orgId);
	const [people, shifts, bookings, places, events, availability, priorities, requests, handoffs, changes, notes, contacts, stacks, runs, reports] =
		await Promise.all([
			scoped.select(schema.person),
			scoped.select(schema.shift),
			scoped.select(schema.booking),
			scoped.select(schema.place),
			scoped.select(schema.event),
			scoped.select(schema.availability),
			scoped.select(schema.priority),
			scoped.select(schema.sheet_request),
			scoped.select(schema.handoff),
			scoped.select(schema.change),
			scoped.select(schema.note),
			scoped.select(schema.contact),
			scoped.select(schema.sheet_stack),
			scoped.select(schema.sheet_run),
			scoped.select(schema.shift_report)
		]);
	const nameOf = new Map(people.map((p) => [p.source_key, p.name ?? p.email ?? '']));
	const shiftOf = new Map(shifts.map((s) => [s.source_key, s]));
	const placeName = new Map([...places.map((p) => [p.source_key, p.name] as const), ...events.map((e) => [e.source_key, e.event ?? ''] as const)]);
	const book = new ExcelJS.Workbook();
	type P = typeof schema.person.$inferSelect;
	sheet(book, 'People', [
		col<P>('Name', (p) => p.name),
		col<P>('Phone', (p) => p.phone),
		col<P>('Email', (p) => p.email),
		col<P>('Status', (p) => p.status),
		col<P>('Last contact', (p) => p.last_contact),
		col<P>('Next step', (p) => p.next_step),
		col<P>("Ankit's category", (p) => p.ankits_category),
		col<P>('Volunteer prospect', (p) => p.volunteer_prospect),
		col<P>('Preferred areas to volunteer', (p) => p.wants_to_petition_near),
		col<P>('Home quadrant', (p) => p.home_quadrant),
		col<P>('Home address', (p) => p.home_address),
		col<P>('ZIP', (p) => p.zip),
		col<P>('DC resident', (p) => p.dc_resident),
		col<P>('Notes', (p) => [p.notes, ...notes.filter((n) => n.person_key === p.source_key).map((n) => `${todayIn(zone, n.at)}: ${n.text}`)].filter(Boolean).join('\n')),
		col<P>('Ward', (p) => p.ward),
		col<P>('List year', (p) => p.list_year),
		col<P>('VAN ID', (p) => p.van_id),
		col<P>('Unit', (p) => p.unit),
		col<P>('Drop-off instructions', (p) => p.drop_off_instructions),
		col<P>('Usual days', (p) => p.usual_days),
		col<P>('Usual times', (p) => p.usual_times),
		col<P>('Buddy', (p) => (p.wants_buddy === null ? null : p.wants_buddy ? BUDDY_YES : BUDDY_NO)),
		col<P>('Contact history', (p) => contacts.filter((c) => c.person_key === p.source_key).map((c) => `${todayIn(zone, c.at)} ${c.kind}`).join('; ')),
		col<P>('Off the list', (p) => p.archived)
	], people);
	type B = typeof schema.booking.$inferSelect;
	const reportOf = new Map(reports.map((r) => [r.booking_key, r]));
	const clock = (v: string | null | undefined) => (v ? clockCell(v) : null);
	// Today's Shifts headers (pipeline restructure, section 9). Time and Spots are the workbook's formulas; the
	// export gives their values. Worth going back and Report note carry the report's place answer (2026-12-09).
	sheet(book, 'Shifts', [
		col<B>('Date', (b) => shiftOf.get(b.shift_key)?.date),
		col<B>('Start', (b) => clock(shiftOf.get(b.shift_key)?.start_time)),
		col<B>('End', (b) => clock(shiftOf.get(b.shift_key)?.end_time)),
		col<B>('Time', (b) => { const s = shiftOf.get(b.shift_key); return s?.start_time && s.end_time ? `${clockCell(s.start_time)}–${clockCell(s.end_time)}` : null; }),
		col<B>('Location', (b) => { const s = shiftOf.get(b.shift_key); return placeName.get(s?.place_key ?? s?.event_key ?? ''); }),
		col<B>('Spots', (b) => shiftOf.get(b.shift_key)?.spots),
		col<B>('Volunteer', (b) => nameOf.get(b.person_key)),
		col<B>('Status', (b) => (b.attendance === 'no-show' ? 'No-show' : b.attendance ? 'Went' : b.state === 'moved' ? 'Rescheduled' : b.state)),
		col<B>('Emails sent', () => null),
		col<B>('Notes', (b) => b.notes),
		col<B>('Signatures reported', (b) => b.with_circulator ?? b.signatures),
		col<B>('ID', (b) => rowIdOf(b)),
		col<B>('Worth going back', (b) => {
			const r = reportOf.get(b.source_key);
			// Petitioned somewhere else (a Places name, or a typed place in the note, B17): no answer for the booked place.
			return r && wentElsewhere(r) ? null : (GO_BACK[r?.go_back ?? ''] ?? null);
		}),
		col<B>('Report note', (b) => reportOf.get(b.source_key)?.note),
		col<B>(WENT_INSTEAD_TO_HEADER, (b) => reportOf.get(b.source_key)?.went_instead_to ?? null),
		col<B>('Stack ID', (b) => b.stack_sheet_id),
		col<B>('Caller', () => null),
		col<B>(GOING_WITH_FRIEND_HEADER, (b) => (b.going_with_friend === null ? null : b.going_with_friend ? FRIEND_YES : FRIEND_NO))
	], bookings);
	// Locations and Events, as the workbook keeps them now: one Places tab, a row per place by Type, under the
	// trimmed headers (2026-12-07). The workbook's own formula columns are left blank or out; Removed is the app's.
	type L = typeof schema.place.$inferSelect;
	type E = typeof schema.event.$inferSelect;
	type Pl = { location: L; event?: never } | { event: E; location?: never };
	sheet(book, 'Places', [
		col<Pl>('Name', (r) => r.location?.name ?? r.event?.event),
		col<Pl>('Type', (r) => (r.location ? 'Location' : 'Event')),
		col<Pl>('Area', (r) => r.location?.area),
		col<Pl>('Quadrant', (r) => r.location?.quadrant),
		col<Pl>('Address', (r) => r.location?.address ?? r.event?.address),
		col<Pl>('Days (locations)', (r) => r.location?.days),
		col<Pl>('Date (events)', (r) => r.event?.date),
		// Start time and End time (2026-12-09, L-46); Hours joins them, as the workbook's formula does.
		col<Pl>('Start time', (r) => (r.event?.start_time ? clockCell(r.event.start_time) : null)),
		col<Pl>('End time', (r) => (r.event?.end_time ? clockCell(r.event.end_time) : null)),
		col<Pl>('Hours', (r) => (r.event?.start_time && r.event.end_time ? `${clockCell(r.event.start_time)}–${clockCell(r.event.end_time)}` : null)),
		col<Pl>('Notes', (r) => r.event?.notes),
		col<Pl>('Send volunteers', (r) => (r.location ? r.location.send_volunteers : r.event.bookable)),
		col<Pl>('Priority', (r) => (r.location ?? r.event).priority),
		col<Pl>('Signatures collected', () => null),
		col<Pl>('Worth going back?', () => null),
		col<Pl>('What volunteers said', () => null),
		col<Pl>('Removed', (r) => (r.location ?? r.event).archived)
	], [...places.map((location) => ({ location })), ...events.map((event) => ({ event }))]);
	type A = typeof schema.availability.$inferSelect;
	sheet(book, 'Availability', [
		col<A>('Name', (a) => nameOf.get(a.person_key) ?? a.name),
		col<A>('Week of (Monday)', (a) => a.week_of),
		...(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const).map((d) => col<A>(d[0].toUpperCase() + d.slice(1), (a) => a[d])),
		col<A>('Times they can do', (a) => a.times_they_can_do),
		col<A>("Areas they'd go to", (a) => a.areas_theyd_go_to),
		col<A>('Asked on', (a) => a.asked_on),
		col<A>('Notes', (a) => a.notes)
	], availability);
	type R = typeof schema.priority.$inferSelect;
	sheet(book, 'Priorities', [
		col<R>('Week of (Monday)', (r) => r.week_of),
		col<R>('Place or event 1', (r) => r.place_or_event_1),
		col<R>('Place or event 2', (r) => r.place_or_event_2),
		col<R>('Place or event 3', (r) => r.place_or_event_3),
		col<R>('Place or event 4', (r) => r.place_or_event_4),
		col<R>('Notes', (r) => r.notes)
	], priorities);
	const lines = sheetLogLines(requests, handoffs);
	// A moved group's plans are the record (W13). A synced or mirror group's Sheet log is what the workbook read
	// (S14), with Drop-off/pickup scheduled and Delivery instructions, which the reader does not keep, from the
	// last good read's cells: the app never fills Drop-off/pickup scheduled (2026-12-09).
	// `org` has no org_id, so it is read by its id.
	const [group] = await db.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (group && appEdits(group.mode)) {
		// The day the organizer set for the handoff: the newest named giver's day on each stack.
		const plans = (await forOrg(db, orgId).select(schema.sheet_plan)).filter((p) => p.stack_id && p.assigned_at && p.giver_day);
		plans.sort((a, b) => a.assigned_at!.getTime() - b.assigned_at!.getTime());
		const giverDay = new Map(plans.map((p) => [p.stack_id!, p.giver_day!]));
		await planLines(lines, stacks, runs, { zone }, async (s) => ({ ...(await stackFacts(db, orgId, s)), instructionsColumn: true }), (key) => nameOf.get(key) ?? null, (s) => giverDay.get(s.id) ?? null);
	} else if (group) {
		const read = await sheetLogReadCells(db, orgId);
		for (const l of lines) {
			const cells = l.id ? read.get(l.id) : undefined;
			if (!cells) continue;
			l.planToDeliver = cells.scheduled;
			l.deliveryInstructions = cells.instructions;
		}
	}
	type G = SheetLogLine;
	// Today's Sheet log headers (pipeline restructure, section 9; renamed to Lea's step words 2026-12-09). Status,
	// Due for pickup and Reported on shifts are the workbook's formulas; the export gives the signatures reported for the row.
	sheet(book, 'Sheet log', [
		col<G>('ID', (l) => l.id),
		col<G>('Status', () => null),
		col<G>('Circulator', (l) => nameOf.get(l.personKey) ?? l.circulator),
		col<G>('Sheets', (l) => l.sheets),
		col<G>(SCHEDULED_HEADER, (l) => l.planToDeliver),
		col<G>('Who delivers', (l) => l.whoDelivers),
		col<G>(HANDOFF_HEADER, (l) => l.deliverTo),
		col<G>(DELIVERY_INSTRUCTIONS_HEADER, (l) => l.deliveryInstructions),
		col<G>('Delivered on', (l) => l.deliveredOn),
		col<G>(COLLECTION_HEADER, (l) => l.dueBack),
		col<G>('Due for pickup', () => null),
		col<G>(WHO_COLLECTS_HEADER, (l) => l.whoPicksUp),
		col<G>(COLLECT_AT_HEADER, (l) => l.pickUpAt),
		col<G>(COLLECTED_HEADER, (l) => l.pickedUpOn),
		col<G>('Reported on shifts', (l) => l.signaturesReported),
		col<G>('Signatures counted', (l) => l.signaturesCounted),
		col<G>('Signatures verified', (l) => l.signaturesVerified),
		col<G>('Notes', (l) => l.notes)
	], lines);
	type C = typeof schema.change.$inferSelect;
	sheet(book, 'Change history', [
		col<C>('When', (c) => c.at.toISOString()),
		col<C>('Who', (c) => c.by),
		col<C>('What', (c) => c.words),
		col<C>('Undone', (c) => (c.undone_at ? 'yes' : ''))
	], [...changes].sort((a, b) => a.at.getTime() - b.at.getTime()));
	return Buffer.from(await book.xlsx.writeBuffer());
}

/** The report's place answer in Shifts Worth going back's words. */
const GO_BACK: Record<string, string> = { yes: 'Yes', maybe: 'Maybe', no: 'No' };

/** One Sheet log row: a stack of sheets, from the request to the Petition Keeper. */
export type SheetLogLine = {
	id: string | null;
	personKey: string;
	circulator: string | null;
	sheets: number | null;
	/** Drop-off/pickup scheduled: the organizer's typed date, from the last good read; never filled by the app (2026-12-09). */
	planToDeliver: string | null;
	deliveredOn: string | null;
	whoDelivers: string | null;
	/** Handoff location. */
	deliverTo: string | null;
	/** Delivery instructions (2026-12-09). */
	deliveryInstructions: string | null;
	/** Collection scheduled. */
	dueBack: string | null;
	pickedUpOn: string | null;
	whoPicksUp: string | null;
	pickUpAt: string | null;
	signaturesReported: number | null;
	reportedOn: string | null;
	signaturesCounted: number | null;
	petitionKeeper: string | null;
	keeperReceivedOn: string | null;
	signaturesVerified: number | null;
	notes: string | null;
};

/** The ID a request was read under, or null for a row read without one. */
const idOf = (key: string) => {
	const m = /^sheetlog:(.+?)(#\d+)?$/.exec(key);
	return m && !m[1].startsWith('row:') ? m[1] : null;
};

/**
 * The Sheet log rebuilt from the group's records. Each request is one row, with
 * the steps read from its own Sheet log row. A handoff logged in the app joins
 * that person's oldest row it fits: a delivery the oldest row not yet out, a
 * pickup the oldest row still out, a turn-in (or any word that is neither) the
 * oldest row back and not turned
 * in. A handoff no row fits starts a row of its own.
 */
export function sheetLogLines(requests: Request[], handoffs: Handoff[]): SheetLogLine[] {
	const byKey = new Map(handoffs.map((h) => [h.source_key, h]));
	const used = new Set<string>();
	const step = (key: string) => {
		const h = byKey.get(key) ?? null;
		if (h) used.add(h.source_key);
		return h;
	};
	const lines: SheetLogLine[] = [...requests]
		.sort((a, b) => a.source_row - b.source_row)
		.map((r) => {
			const out = step(`${r.source_key}:out`);
			const back = step(`${r.source_key}:back`);
			const keeper = step(`${r.source_key}:keeper`);
			return {
				id: idOf(r.source_key),
				personKey: r.person_key,
				circulator: r.volunteer,
				sheets: r.sheets_needed,
				planToDeliver: null,
				deliveredOn: out?.date ?? null,
				whoDelivers: r.who_delivers,
				deliverTo: r.home_address,
				deliveryInstructions: null,
				dueBack: r.next_pickup,
				pickedUpOn: back?.date ?? null,
				whoPicksUp: r.who_picks_up,
				pickUpAt: back?.where_text ?? null,
				signaturesReported: r.signatures_on_hand,
				reportedOn: r.estimate_as_of,
				signaturesCounted: back?.signatures ?? null,
				petitionKeeper: keeper?.handed_by_or_to ?? null,
				keeperReceivedOn: keeper?.date ?? null,
				signaturesVerified: keeper?.signatures ?? null,
				notes: r.notes
			};
		});
	const blank = (h: Handoff): SheetLogLine => ({
		id: null,
		personKey: h.person_key,
		circulator: h.volunteer,
		sheets: h.sheets,
		planToDeliver: null,
		deliveredOn: null,
		whoDelivers: null,
		deliverTo: null,
		deliveryInstructions: null,
		dueBack: null,
		pickedUpOn: null,
		whoPicksUp: null,
		pickUpAt: null,
		signaturesReported: null,
		reportedOn: null,
		signaturesCounted: null,
		petitionKeeper: null,
		keeperReceivedOn: null,
		signaturesVerified: null,
		notes: h.notes
	});
	// A runner's stock is no one's Sheet log row (C3, PF11).
	const rest = ownRows(handoffs).filter((h) => !used.has(h.source_key)).sort((a, b) => a.date.localeCompare(b.date));
	for (const h of rest) {
		const effect = handoffEffect(h.what_happened);
		// A pass reads as a pickup from the giver, handed to the receiver, with no signatures counted. It joins a delivery of the same
		// size; otherwise it is a row of its own, so the single Sheets column stays true for both people.
		const fits = (l: SheetLogLine) =>
			l.personKey === h.person_key &&
			(effect === 'away'
				? !!l.deliveredOn && !l.pickedUpOn && l.sheets === h.sheets
				: effect === 'out' ? !l.deliveredOn && !l.pickedUpOn : effect === 'back' ? !!l.deliveredOn && !l.pickedUpOn : !!l.pickedUpOn && !l.keeperReceivedOn);
		let line = lines.find(fits);
		if (!line) lines.push((line = blank(h)));
		if (effect === 'out') Object.assign(line, { deliveredOn: h.date, whoDelivers: h.handed_by_or_to, deliverTo: h.where_text ?? line.deliverTo, sheets: h.sheets ?? line.sheets, notes: line.notes ?? h.notes });
		else if (effect === 'away') Object.assign(line, { pickedUpOn: h.date, whoPicksUp: h.handed_by_or_to, pickUpAt: h.where_text, signaturesCounted: null, sheets: h.sheets });
		else if (effect === 'back') Object.assign(line, { pickedUpOn: h.date, whoPicksUp: h.handed_by_or_to, pickUpAt: h.where_text, signaturesCounted: h.signatures, sheets: line.sheets ?? h.sheets });
		else Object.assign(line, { keeperReceivedOn: h.date, petitionKeeper: h.handed_by_or_to, signaturesVerified: h.signatures });
	}
	return lines;
}

// ---- Stacks and runs on the Sheet log (5.7, W13) ----

/** The Sheet log columns the export takes from `stackCells`, so W8's words live in one function. */
const PLANNED = {
	'Who delivers': 'whoDelivers',
	[HANDOFF_HEADER]: 'deliverTo',
	[DELIVERY_INSTRUCTIONS_HEADER]: 'deliveryInstructions',
	[WHO_COLLECTS_HEADER]: 'whoPicksUp',
	[COLLECT_AT_HEADER]: 'pickUpAt'
} as const satisfies Partial<Record<SheetLogHeader, keyof SheetLogLine>>;

const NO_PLAN: StackPlan = {
	has: null,
	sheets: null,
	giverKind: null,
	giverName: null,
	assignedAt: null,
	deliverTo: null,
	deliveryNote: null,
	pickupAt: null,
	collectorName: null,
	collectorSetAt: null,
	collectOn: null,
	returnHow: null,
	returnWhere: null,
	keeperName: null,
	answeredAt: null
};

const filled = (v: string | null | undefined) => (v ?? '').trim() !== '';

/**
 * The order `stackCells` reads givers and collectors in, newest first. Every
 * saved plan carries the real time it was saved, so these small times rank
 * below all of them: a run fills in only what no plan names, runs rank among
 * themselves by their day (`order`), and the row as read comes last of all.
 */
const READ_RANK = new Date(0);
const runRank = (order: number) => new Date(1 + order);

/** A planned run as a plan `stackCells` reads: a delivery names its runner as the giver, a pickup as the collector. */
function runPlan(r: Run, order: number): StackPlan {
	const at = runRank(order);
	if (r.kind === 'delivery') {
		return { ...NO_PLAN, has: 'dropoff', sheets: r.sheets, giverKind: 'runner', giverName: r.runner, assignedAt: at, deliverTo: r.where_text };
	}
	return { ...NO_PLAN, collectorName: r.runner, collectorSetAt: at, collectOn: r.date, returnHow: 'pickup', returnWhere: r.where_text };
}

/**
 * The row as read, as the oldest giver of all: a stack or run on a row read
 * from the workbook keeps that row's delivery cells unless a plan or run says
 * otherwise, and a pickup alone still reaches the row.
 */
function asRead(l: SheetLogLine): StackPlan | null {
	if (!filled(l.whoDelivers) && !l.deliveredOn) return null;
	const pickup = l.whoDelivers?.trim() === 'Volunteer picks up';
	return {
		...NO_PLAN,
		has: pickup ? 'pickup' : null,
		giverKind: 'runner',
		giverName: pickup ? null : l.whoDelivers,
		assignedAt: READ_RANK,
		deliverTo: pickup ? null : l.deliverTo,
		pickupAt: pickup ? l.deliverTo : null
	};
}

/**
 * The day a row's stack was finished, the writer's rule (`finished` in the
 * Sheet log writer): Collected on, else Keeper received on. Null while open.
 */
const finishedOn = (l: SheetLogLine | undefined): string | null => l?.pickedUpOn ?? l?.keeperReceivedOn ?? null;

/**
 * Writes each stack and live run into the Sheet log lines (5.7, W13), from
 * `stackCells`. A stack goes on the row its Sheet log ID names; any other
 * unit on the person's newest row not finished that no stack holds, an
 * app-made row first. A run joins the person's newest stack opened on or
 * before the run's day and not finished before it, so an old pickup never
 * names the collector of a newer stack; otherwise it is a unit of its own. A
 * cancelled or replaced run is skipped.
 *
 * For a moved group, whose plans are the record: Who delivers, Handoff
 * location, Delivery instructions, Who collects and Collect at, and a new row
 * for a unit with no row when it has cells (a stack whose giver is only the
 * person's own sheets has none, W9). Drop-off/pickup scheduled is the day the
 * organizer set: the newest delivery run's day, else the stack's named giver's
 * day (`scheduledOf`). It is never a day the volunteer asked for (2026-12-09).
 */
async function planLines(
	lines: SheetLogLine[],
	stacks: Stack[],
	runs: Run[],
	how: { zone: string },
	factsOf: (s: Stack) => Promise<StackFacts>,
	nameOf: (personKey: string) => string | null,
	scheduledOf: (s: Stack) => string | null = () => null
): Promise<void> {
	type Unit = { personKey: string; stack: Stack | null; line: SheetLogLine | undefined; runs: [Run, number][] };
	const ordered = [...stacks].sort((a, b) => a.opened_at.getTime() - b.opened_at.getTime());
	const held = new Set(stacks.map((s) => s.sheet_log_id).filter(Boolean));
	const taken = new Set<SheetLogLine>();
	const rowFor = (personKey: string, sheetLogId: string | null) => {
		let line = sheetLogId ? lines.find((l) => l.id === sheetLogId && !taken.has(l)) : undefined;
		if (!line) {
			const open = lines.filter((l) => l.personKey === personKey && !taken.has(l) && !finishedOn(l) && !(l.id && held.has(l.id)));
			line = open.filter((l) => l.id === null).at(-1) ?? open.at(-1);
		}
		if (line) taken.add(line);
		return line;
	};
	const units: Unit[] = ordered.map((s) => ({ personKey: s.person_key, stack: s, line: rowFor(s.person_key, s.sheet_log_id), runs: [] }));

	// Blank sheets back from a dropped shift are no stack's Who collects: only deliveries and signed pickups reach the Sheet log.
	const live = runs.filter((r) => isLiveRun(r) && (r.kind === 'delivery' || isSignedPickup(r))).sort((a, b) => a.date.localeCompare(b.date));
	for (const [order, r] of live.entries()) {
		const home = units
			.filter((u) => {
				if (!u.stack || u.personKey !== r.person_key) return false;
				if (todayIn(how.zone, u.stack.opened_at) > r.date) return false;
				const done = [finishedOn(u.line), u.stack.closed_at ? todayIn(how.zone, u.stack.closed_at) : null].filter((d): d is string => !!d);
				return done.every((d) => d >= r.date);
			})
			.at(-1);
		if (home) home.runs.push([r, order]);
		else units.push({ personKey: r.person_key, stack: null, line: rowFor(r.person_key, null), runs: [[r, order]] });
	}

	for (const u of units) {
		const facts: StackFacts = u.stack
			? await factsOf(u.stack)
			: { name: nameOf(u.personKey) ?? '', sheets: u.runs.find(([r]) => r.sheets !== null)?.[0].sheets ?? null, plans: [], reports: [], deliveredOn: null, instructionsColumn: true };
		const read = u.line ? asRead(u.line) : null;
		const plans = [...facts.plans, ...u.runs.map(([r, order]) => runPlan(r, order)), ...(read ? [read] : [])];
		const cells = stackCells({ ...facts, plans, deliveredOn: u.line?.deliveredOn ?? null });
		if (!cells) continue;
		let line = u.line;
		if (!line) {
			if (!Object.keys(PLANNED).some((h) => h in cells)) continue;
			line = {
				id: null,
				personKey: u.personKey,
				circulator: cells.Circulator ?? facts.name,
				sheets: cells.Sheets !== undefined ? Number(cells.Sheets) : null,
				planToDeliver: null,
				deliveredOn: null,
				whoDelivers: null,
				deliverTo: null,
				deliveryInstructions: null,
				dueBack: null,
				pickedUpOn: null,
				whoPicksUp: null,
				pickUpAt: null,
				signaturesReported: null,
				reportedOn: null,
				signaturesCounted: null,
				petitionKeeper: null,
				keeperReceivedOn: null,
				signaturesVerified: null,
				notes: null
			};
			lines.push(line);
		}
		const set = line as Record<keyof SheetLogLine, unknown>;
		for (const [header, field] of Object.entries(PLANNED) as [keyof typeof PLANNED, (typeof PLANNED)[keyof typeof PLANNED]][]) {
			const v = cells[header];
			if (v === undefined) continue;
			set[field] = v;
		}
		const runDay = u.runs.filter(([r]) => r.kind === 'delivery').at(-1)?.[0].date ?? null;
		const day = runDay ?? (u.stack ? scheduledOf(u.stack) : null);
		if (day) line.planToDeliver = day;
	}
}

/** The Sheet log cells the reader does not keep, per row ID: as the last good read found them. */
export type SheetLogReadCells = {
	/** Drop-off/pickup scheduled, ISO; null when blank or not a date. */
	scheduled: string | null;
	/** Collection scheduled as typed, ISO; null when blank (the reader's due day falls back; this does not). */
	collection: string | null;
	/** Delivery instructions; null when blank or the tab has no such column. */
	instructions: string | null;
	/** For shift; null when blank or the tab has no such column. */
	forShift: string | null;
};

/**
 * Each Sheet log row's Drop-off/pickup scheduled, Collection scheduled and
 * Delivery instructions, by its ID, from the group's last good read. The
 * headers are found under their 2026-12-09 names or their old ones. Empty when
 * there is no good read with a Sheet log.
 */
export async function sheetLogReadCells(db: Db, orgId: string): Promise<Map<string, SheetLogReadCells>> {
	const scoped = forOrg(db, orgId);
	const runs = (await scoped.select(schema.import_run, eq(schema.import_run.ok, true))).sort(
		(a, b) => b.started_at.getTime() - a.started_at.getTime()
	);
	const latest = runs[0];
	const columns = latest?.columns?.[SHEET_LOG_TAB];
	const out = new Map<string, SheetLogReadCells>();
	if (!latest || !columns) return out;
	const idCol = columnOf(columns, ID_HEADER);
	if (idCol === undefined) return out;
	const at = (h: string) => columnOf(columns, h, SHEET_LOG_TAB);
	const [scheduledCol, collectionCol, instructionsCol, forShiftCol] = [
		at(SCHEDULED_HEADER),
		at(COLLECTION_HEADER),
		at(DELIVERY_INSTRUCTIONS_HEADER),
		at(FOR_SHIFT_HEADER)
	];
	const day = (c: number | undefined, cells: (typeof schema.import_row.$inferSelect)['cells']) => {
		if (c === undefined) return null;
		const v = cells[c];
		if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return v.trim();
		const d = parseDate(v);
		return d.ok ? d.iso : null;
	};
	const rows = await scoped.select(schema.import_row, and(eq(schema.import_row.run_id, latest.id), eq(schema.import_row.tab, SHEET_LOG_TAB)));
	for (const r of rows) {
		const id = parseText(r.cells[idCol]);
		if (!id) continue;
		out.set(id, {
			scheduled: day(scheduledCol, r.cells),
			collection: day(collectionCol, r.cells),
			instructions: instructionsCol === undefined ? null : parseText(r.cells[instructionsCol]),
			forShift: forShiftCol === undefined ? null : parseText(r.cells[forShiftCol])
		});
	}
	return out;
}
