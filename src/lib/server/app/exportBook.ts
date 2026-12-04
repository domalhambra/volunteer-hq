import ExcelJS from 'exceljs';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { handoffEffect } from './petition';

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
export async function exportWorkbook(db: Db, orgId: string): Promise<Buffer> {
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
		col<P>('Notes', (p) => [p.notes, ...notes.filter((n) => n.person_key === p.source_key).map((n) => `${n.at.toISOString().slice(0, 10)}: ${n.text}`)].filter(Boolean).join('\n')),
		col<P>('Ward', (p) => p.ward),
		col<P>('List year', (p) => p.list_year),
		col<P>('VAN ID', (p) => p.van_id),
		col<P>('Unit', (p) => p.unit),
		col<P>('Drop-off instructions', (p) => p.drop_off_instructions),
		col<P>('Usual days', (p) => p.usual_days),
		col<P>('Usual times', (p) => p.usual_times),
		col<P>('Contact history', (p) => contacts.filter((c) => c.person_key === p.source_key).map((c) => `${c.at.toISOString().slice(0, 10)} ${c.kind}`).join('; ')),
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
	type L = typeof schema.place.$inferSelect;
	sheet(book, 'Locations', [
		col<L>('Location', (p) => p.name),
		col<L>('Address', (p) => p.address),
		col<L>('Area', (p) => p.area),
		col<L>('Quadrant', (p) => p.quadrant),
		col<L>('Days', (p) => p.days),
		col<L>('People wanted per shift', (p) => p.people_wanted),
		col<L>('Removed', (p) => p.archived)
	], places);
	type E = typeof schema.event.$inferSelect;
	sheet(book, 'Events', [
		col<E>('Date', (e) => e.date),
		col<E>('Event', (e) => e.event),
		col<E>('Address', (e) => e.address),
		col<E>('Start', (e) => e.start_time),
		col<E>('End', (e) => e.end_time),
		col<E>('Est. crowd', (e) => e.est_crowd),
		col<E>("Who's going (lead)", (e) => e.whos_going),
		col<E>('Status', (e) => e.status),
		col<E>('Notes', (e) => e.notes),
		col<E>('Confidential', (e) => e.private)
	], events);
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
	type S = typeof schema.sheet_request.$inferSelect;
	// Sheets given is the log's sum of sheets out, as the workbook computes it.
	const given = new Map<string, number>();
	for (const h of handoffs) if (handoffEffect(h.what_happened) === 'out') given.set(h.person_key, (given.get(h.person_key) ?? 0) + (h.sheets ?? 0));
	sheet(book, 'Sheets', [
		col<S>('Circulator', (r) => nameOf.get(r.person_key) ?? r.volunteer),
		col<S>('Onboarded', (r) => r.date_asked),
		col<S>('Delivery address', (r) => r.home_address),
		col<S>('Who delivers', (r) => r.who_delivers),
		col<S>('Date to deliver', () => null),
		col<S>('Sheets needed', (r) => r.sheets_needed),
		col<S>('Sheets given', (r) => given.get(r.person_key) ?? 0),
		col<S>('Signatures on hand (their estimate)', (r) => r.signatures_on_hand),
		col<S>('Estimate as of', (r) => r.estimate_as_of),
		col<S>('Who picks up', (r) => r.who_picks_up),
		col<S>('Date to pick up', (r) => r.next_pickup),
		col<S>('Notes', (r) => r.notes)
	], requests);
	type H = typeof schema.handoff.$inferSelect;
	sheet(book, 'Sheet Handoffs', [
		col<H>('Date', (h) => h.date),
		col<H>('What happened', (h) => h.what_happened),
		col<H>('Volunteer', (h) => nameOf.get(h.person_key) ?? h.volunteer),
		col<H>('Handed by or to', (h) => h.handed_by_or_to),
		col<H>('Sheets', (h) => h.sheets),
		col<H>('Signatures', (h) => h.signatures),
		col<H>('Where', (h) => h.where_text),
		col<H>('Notes', (h) => h.notes)
	], handoffs);
	type C = typeof schema.change.$inferSelect;
	sheet(book, 'Change history', [
		col<C>('When', (c) => c.at.toISOString()),
		col<C>('Who', (c) => c.by),
		col<C>('What', (c) => c.words),
		col<C>('Undone', (c) => (c.undone_at ? 'yes' : ''))
	], [...changes].sort((a, b) => a.at.getTime() - b.at.getTime()));
	return Buffer.from(await book.xlsx.writeBuffer());
}
