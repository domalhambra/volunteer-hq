import ExcelJS from 'exceljs';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { handoffEffect } from '../../schedule/handoffs';
import { todayIn } from '../../schedule/dates';

type Request = typeof schema.sheet_request.$inferSelect;
type Handoff = typeof schema.handoff.$inferSelect;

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
	const [people, shifts, bookings, places, events, availability, priorities, requests, handoffs, changes, notes, contacts] =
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
			scoped.select(schema.contact)
		]);
	const nameOf = new Map(people.map((p) => [p.source_key, p.name ?? p.email ?? '']));
	const shiftOf = new Map(shifts.map((s) => [s.source_key, s]));
	const placeName = new Map([...places.map((p) => [p.source_key, p.name] as const), ...events.map((e) => [e.source_key, e.event ?? ''] as const)]);
	const book = new ExcelJS.Workbook();
	type P = typeof schema.person.$inferSelect;
	sheet(book, 'People', [
		col<P>('Name', (p) => p.name),
		col<P>('Best phone', (p) => p.phone),
		col<P>('Email', (p) => p.email),
		col<P>('Status', (p) => p.status),
		col<P>('Last contact', (p) => p.last_contact),
		col<P>('Next step', (p) => p.next_step),
		col<P>("Ankit's category", (p) => p.ankits_category),
		col<P>('Volunteer prospect', (p) => p.volunteer_prospect),
		col<P>('Wants to petition near', (p) => p.wants_to_petition_near),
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
		col<P>('Contact history', (p) => contacts.filter((c) => c.person_key === p.source_key).map((c) => `${todayIn(zone, c.at)} ${c.kind}`).join('; ')),
		col<P>('Off the list', (p) => p.archived)
	], people);
	type B = typeof schema.booking.$inferSelect;
	sheet(book, 'Shifts', [
		col<B>('Date', (b) => shiftOf.get(b.shift_key)?.date),
		col<B>('Start', (b) => shiftOf.get(b.shift_key)?.start_time),
		col<B>('End', (b) => shiftOf.get(b.shift_key)?.end_time),
		col<B>('Location', (b) => { const s = shiftOf.get(b.shift_key); return placeName.get(s?.place_key ?? s?.event_key ?? ''); }),
		col<B>('Spots', (b) => shiftOf.get(b.shift_key)?.spots),
		col<B>('Volunteer', (b) => nameOf.get(b.person_key)),
		col<B>('Status', (b) => b.state),
		col<B>('Plus one', (b) => b.plus_one),
		col<B>('Attendance', (b) => b.attendance),
		col<B>('Signatures', (b) => b.signatures),
		col<B>('Notes', (b) => b.notes)
	], bookings);
	// Locations and Events, as the workbook keeps them now: one Places tab, a row per place by Type.
	type L = typeof schema.place.$inferSelect;
	type E = typeof schema.event.$inferSelect;
	type Pl = { location: L; event?: never } | { event: E; location?: never };
	sheet(book, 'Places', [
		col<Pl>('Name', (r) => r.location?.name ?? r.event?.event),
		col<Pl>('Type', (r) => (r.location ? 'Location' : 'Event')),
		col<Pl>('Area', (r) => r.location?.area),
		col<Pl>('Quadrant', (r) => r.location?.quadrant),
		col<Pl>('People wanted per shift', (r) => r.location?.people_wanted),
		col<Pl>('Notes', (r) => r.event?.notes),
		col<Pl>('Days (locations)', (r) => r.location?.days),
		col<Pl>('Date (events)', (r) => r.event?.date),
		col<Pl>('Address', (r) => r.location?.address ?? r.event?.address),
		col<Pl>('Start', (r) => r.event?.start_time),
		col<Pl>('End', (r) => r.event?.end_time),
		col<Pl>('Est. crowd', (r) => r.event?.est_crowd),
		col<Pl>('Est. DC residents', (r) => r.event?.est_dc_residents),
		col<Pl>("Who's going (lead)", (r) => r.event?.whos_going),
		col<Pl>('Status', (r) => r.event?.status),
		col<Pl>('Confidential', (r) => r.event?.private),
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
	type G = SheetLogLine;
	sheet(book, 'Sheet log', [
		col<G>('ID', (l) => l.id),
		// Status is the workbook's formula; it fills itself.
		col<G>('Status', () => null),
		col<G>('Circulator', (l) => nameOf.get(l.personKey) ?? l.circulator),
		col<G>('Sheets', (l) => l.sheets),
		// Plan to deliver is not kept; a planned delivery lives in the app's plan.
		col<G>('Plan to deliver', () => null),
		col<G>('Delivered on', (l) => l.deliveredOn),
		col<G>('Who delivers', (l) => l.whoDelivers),
		col<G>('Deliver to', (l) => l.deliverTo),
		col<G>('Due back', (l) => l.dueBack),
		col<G>('Picked up on', (l) => l.pickedUpOn),
		col<G>('Who picks up', (l) => l.whoPicksUp),
		col<G>('Pick up at', (l) => l.pickUpAt),
		col<G>('Signatures reported', (l) => l.signaturesReported),
		col<G>('Reported on', (l) => l.reportedOn),
		col<G>('Signatures counted', (l) => l.signaturesCounted),
		col<G>('Petition Keeper', (l) => l.petitionKeeper),
		col<G>('Keeper received on', (l) => l.keeperReceivedOn),
		col<G>('Signatures verified', (l) => l.signaturesVerified),
		col<G>('Notes', (l) => l.notes)
	], sheetLogLines(requests, handoffs));
	type C = typeof schema.change.$inferSelect;
	sheet(book, 'Change history', [
		col<C>('When', (c) => c.at.toISOString()),
		col<C>('Who', (c) => c.by),
		col<C>('What', (c) => c.words),
		col<C>('Undone', (c) => (c.undone_at ? 'yes' : ''))
	], [...changes].sort((a, b) => a.at.getTime() - b.at.getTime()));
	return Buffer.from(await book.xlsx.writeBuffer());
}

/** One Sheet log row: a stack of sheets, from the request to the Petition Keeper. */
export type SheetLogLine = {
	id: string | null;
	personKey: string;
	circulator: string | null;
	sheets: number | null;
	deliveredOn: string | null;
	whoDelivers: string | null;
	deliverTo: string | null;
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
				deliveredOn: out?.date ?? null,
				whoDelivers: r.who_delivers,
				deliverTo: r.home_address,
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
		deliveredOn: null,
		whoDelivers: null,
		deliverTo: null,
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
	const rest = handoffs.filter((h) => !used.has(h.source_key)).sort((a, b) => a.date.localeCompare(b.date));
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
