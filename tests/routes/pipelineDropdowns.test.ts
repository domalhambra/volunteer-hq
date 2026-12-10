import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { makeOrg, testDb } from '../helpers/db';
import { eventFor } from '../helpers/event';
import { addDays, dayWords, shortDateWords, todayIn } from '../../src/lib/schedule/dates';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/pipeline'), state: {} } }));

import * as pipelineRoute from '../../src/routes/(app)/pipeline/+page.server';
import PipelinePage from '../../src/routes/(app)/pipeline/+page.svelte';
import { bookingSignatures, stackSignatures } from '../../src/lib/server/app/pipeline';
import { LATE } from '../../src/lib/schedule/custody';

// The stop key dropdowns, to the mockup (parity.md M1 to M6, W1, W2, B8). Made-up people only.
type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
let row = 0;
const zone = 'America/New_York';
const today = todayIn(zone);
const day = (n: number) => addDays(today, n);
/** "Tue Dec 8", as the dropdown writes a day. */
const short = (iso: string) => `${dayWords(iso).split(' ')[0]} ${shortDateWords(iso)}`;

const mirrored = (key: string) => ({ org_id: orgId, source_key: key, source_row: ++row });
async function person(key: string, name: string, o: Partial<typeof schema.person.$inferInsert> = {}) {
	await db.insert(schema.person).values({ ...mirrored(key), name, phone: '202-555-0100', email: `${key}@example.org`, home_quadrant: 'NE', home_address: '12 Sample St NE', ...o });
}
async function booked(personKey: string, date: string, o: Partial<typeof schema.booking.$inferInsert> = {}) {
	const shiftKey = `s-${personKey}`;
	await db.insert(schema.shift).values({ ...mirrored(shiftKey), place_key: 'pl-fix', date, start_time: '10:00', end_time: '12:00', spots: 4 });
	await db.insert(schema.booking).values({ ...mirrored(`b-${personKey}`), person_key: personKey, shift_key: shiftKey, state: 'booked', asked_at: new Date(Date.now() - 5 * 86_400_000), ...o });
	return { booking: `b-${personKey}`, shift: shiftKey };
}
async function planFor(personKey: string, o: Partial<typeof schema.sheet_plan.$inferInsert>) {
	await db.insert(schema.sheet_plan).values({
		org_id: orgId,
		booking_key: `b-${personKey}`,
		person_key: personKey,
		shift_key: `s-${personKey}`,
		answered_at: new Date(Date.now() - 3 * 86_400_000),
		answered_by: `volunteer:${personKey}`,
		...o
	});
}
async function newSignup(key: string, name: string, daysAgo: number, o: Partial<typeof schema.person.$inferInsert> = {}) {
	await person(key, name, { is_new: true, ...o });
	await db.insert(schema.signup_answer).values({ ...mirrored(`su-${key}`), tab: 'Signups', person_key: key, submitted_on: day(-daysAgo), answers: [] });
}
async function reported(personKey: string, daysAgo: number, r: Partial<typeof schema.shift_report.$inferInsert>) {
	const b = await booked(personKey, day(-daysAgo), { state: 'confirmed', attendance: 'showed' });
	await db.insert(schema.shift_report).values({
		org_id: orgId,
		booking_key: b.booking,
		person_key: personKey,
		shift_key: b.shift,
		went: 'yes',
		finished_at: new Date(Date.now() - daysAgo * 86_400_000),
		answered_by: `volunteer:${personKey}`,
		...r
	});
}

const load = async (path: string) => (await pipelineRoute.load(await eventFor(db, orgId, { path, role: 'organizer' }))) as Record<string, unknown>;
const page = async (path: string) => render(PipelinePage as never, { props: { data: await load(path), form: null } as never }).body;
const panelOf = (body: string, n: number) => {
	const at = body.indexOf(`aria-label="Stop ${n},`);
	return body.slice(at, body.indexOf('</details>', at));
};
/** The words a reader sees, tags and Svelte's markers taken out. */
const words = (html: string) => html.replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

beforeEach(async () => {
	db = await testDb();
	held.db = db;
	orgId = await makeOrg(db, 'Made-up Group');
	await db.update(schema.org).set({ time_zone: zone, mode: 'moved', petition_on: true }).where(eq(schema.org.id, orgId));
	await db.insert(schema.place).values({ ...mirrored('pl-fix'), name: 'Fixture Park' });
});

describe('the stop key dropdowns', () => {
	test('on arrival the current stop is pressed and every dropdown is closed (W1)', async () => {
		await newSignup('p1', 'Rowan Example', 9);
		for (const path of ['/pipeline?stop=1', '/pipeline?stop=3']) {
			const body = await page(path);
			expect(body.match(/<details[^>]*name="stops"/g)).toHaveLength(7);
			expect(body).not.toMatch(/<details[^>]*name="stops"[^>]*\bopen\b/);
			expect(body.match(/aria-current="step"/g)).toHaveLength(1);
		}
	});

	test('an open key is raised with an azurite ring; only the current stop is sunk (W2)', () => {
		const css = readFileSync('src/routes/(app)/pipeline/+page.svelte', 'utf8');
		const rule = (sel: string) => css.match(new RegExp(`${sel.replace(/[[\]().]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
		const open = rule('.drop[open] > .station');
		expect(open).toMatch(/border-color:\s*var\(--accent-fill\)/);
		expect(open).toMatch(/box-shadow:[^;]*var\(--accent-fill\)[^;]*var\(--bevel-hi-control\)/);
		expect(open).toMatch(/background-image:\s*var\(--metal\)/);
		expect(open).not.toContain('--inset-key');
		expect(rule('.drop[open] > .station[aria-current]')).toMatch(/var\(--inset-key\)/);
	});

	test('a late reason in a dropdown is red, not the grey of a wait (M2)', () => {
		const css = readFileSync('src/routes/(app)/pipeline/+page.svelte', 'utf8');
		expect(css).toMatch(/\.wait\.late\s*\{[^}]*color:\s*var\(--danger\)/);
	});

	test('the To fix box: a bold heading, the reasons, and Show the N, each on its own line (M1)', async () => {
		await newSignup('p1', 'Rowan Example', 9, { phone: null, email: null });
		await newSignup('p2', 'Finley Mock', 7, { home_quadrant: null });
		await newSignup('p3', 'Avery Sample', 1);
		const panel = panelOf(await page('/pipeline?stop=1'), 1);
		expect(panel).toMatch(
			/<p class="fix[^"]*">\s*<strong[^>]*>To fix before you call: 2 records<\/strong>\s*<span[^>]*>1 has no phone or email\. 1 has no part of town\.<\/span>\s*<a [^>]*href="\/pipeline\?stop=1&amp;fix=1"[^>]*>Show the 2<\/a>\s*<\/p>/
		);
	});

	test('stop 1 rows: the sign-up date and a red reason, not a grey wait (M2)', async () => {
		await newSignup('p1', 'Rowan Example', 9);
		await newSignup('p2', 'Avery Sample', 1);
		const panel = panelOf(await page('/pipeline?stop=1'), 1);
		expect(panel).toContain(`signed up ${short(day(-9))}`);
		expect(panel).toMatch(/<span class="wait[^"]*\blate\b[^"]*">Not called, 9 days<\/span>/);
		expect(panel).toMatch(/<span class="wait(?![^"]*late)[^"]*">Not called, 1 day<\/span>/);
		expect(panel).not.toMatch(/<span class="wait[^"]*\blate\b[^"]*">Not called, 1 day/);
		expect(panel).not.toContain(', late');
	});

	test('stop 3 rows: the giver badge and the drop, red when late (M3)', async () => {
		await person('runner', 'Morgan Fixture', { can_run_sheets: true, home_quadrant: 'SE' });
		await person('pl', 'Parker Dummy');
		await booked('pl', day(3));
		await planFor('pl', { has: 'dropoff', sheets: 30, deliver_to: '12 Sample St NE', giver_kind: 'runner', giver: 'Morgan Fixture', assigned_at: new Date() });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: 'pl', runner: 'Morgan Fixture', runner_key: 'runner', date: day(-2), sheets: 30, runner_knows: true });
		await person('po', 'Rowan Example');
		await booked('po', day(5));
		await planFor('po', { has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE', giver_kind: 'runner', giver: 'Morgan Fixture', assigned_at: new Date() });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: 'po', runner: 'Morgan Fixture', runner_key: 'runner', date: day(2), sheets: 40, runner_knows: true });
		const panel = panelOf(await page('/pipeline?stop=3'), 3);
		expect(panel).toMatch(/<span class="face person[^"]*" aria-hidden="true">MF<\/span>\s*<b[^>]*>Morgan Fixture<\/b>/);
		expect(panel).toMatch(new RegExp(`<span class="wait[^"]*\\blate\\b[^"]*">Late: due ${short(day(-2))}, not delivered, 30 sheets</span>`));
		expect(panel).toMatch(new RegExp(`<span class="wait(?![^"]*late)[^"]*">Drop ${short(day(2))}, 40 sheets</span>`));
	});

	test('stop 5: the split, and a reported row with "?" and Choose who picks up (M5)', async () => {
		await person('po', 'Blake Specimen');
		await booked('po', day(-3), { state: 'confirmed', attendance: 'showed' });
		await person('ph', 'Hale Example');
		await reported('ph', 1, { signatures: 30, sheets: 4, return_how: 'pickup', return_where: '18 Sample St NE', return_when: day(1) });
		const panel = panelOf(await page('/pipeline?stop=5'), 5);
		expect(words(panel).replace(/ :/g, ':')).toContain('2 people: 1 owes a report, 1 has reported, and their sheets still need someone to take them');
		expect(words(panel)).toContain(`Reported. Asked for a pickup ${short(day(1))}, 4 sheets`);
		expect(panel).toMatch(/<span class="face none[^"]*" aria-hidden="true">\?<\/span>\s*<b class="[^"]*nobody[^"]*">Nobody to pick up yet<\/b>/);
		expect(panel).toMatch(/<a [^>]*data-job[^>]*>(<!---->)?Choose who picks up/);
		expect(words(panel)).toMatch(/Shift \w{3} \w{3} \d+ · Fixture Park/);
		expect(panel).toMatch(/<span class="wait[^"]*\blate\b[^"]*">No report, 3 days<\/span>/);
		expect(words(panel)).toContain('Late: nobody to pick up after 1 day');
	});

	test('stop 5: with older reports owed, the "?" row still shows in the dropdown (M5)', async () => {
		for (const [k, n] of [['o1', 6], ['o2', 5], ['o3', 4]] as const) {
			await person(k, `Owes ${k} Example`);
			await booked(k, day(-n), { state: 'confirmed', attendance: 'showed' });
		}
		await person('ph', 'Hale Example');
		await reported('ph', 1, { signatures: 30, sheets: 4, return_how: 'pickup', return_where: '18 Sample St NE', return_when: day(1) });
		const panel = words(panelOf(await page('/pipeline?stop=5'), 5));
		expect(panel).toContain('Owes o1 Example');
		expect(panel).toContain('Hale Example');
		expect(panel).toContain('Choose who picks up');
		expect(panel).toContain('and 1 more');
	});

	test('stop 6 rows: the collector badge and who picks up when (M4)', async () => {
		await person('runner', 'Alex Sample', { can_run_sheets: true, home_quadrant: 'NW' });
		await person('pg', 'Shay Fixture');
		await reported('pg', 2, { signatures: 45, sheets: 6, return_how: 'pickup', return_where: '17 Sample St NW', return_when: day(2) });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'pickup', person_key: 'pg', runner: 'Alex Sample', runner_key: 'runner', date: day(2), sheets: 6, runner_knows: true, booking_key: 'b-pg' });
		const panel = panelOf(await page('/pipeline?stop=6'), 6);
		expect(panel).toMatch(/<span class="face person[^"]*" aria-hidden="true">AS<\/span>\s*<b[^>]*>Alex Sample<\/b>/);
		expect(words(panel)).toContain(`Alex picks up ${short(day(2))}, 6 sheets`);
	});

	test('one person reads in the singular (B8)', async () => {
		await person('runner', 'Alex Sample', { can_run_sheets: true, home_quadrant: 'NW' });
		await person('pg', 'Shay Fixture');
		await reported('pg', 2, { signatures: 45, sheets: 6, return_how: 'pickup', return_where: '17 Sample St NW', return_when: day(2) });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'pickup', person_key: 'pg', runner: 'Alex Sample', runner_key: 'runner', date: day(2), sheets: 6, runner_knows: true, booking_key: 'b-pg' });
		const other = words(panelOf(await page('/pipeline?stop=2'), 6));
		expect(other).toContain('Open stop 6: the 1 person');
		expect(other).not.toContain('all 1 people');
		// Stop 6 shows its cards under the key, not rows (spec 8.4); a row stop keeps the singular.
		expect(words(panelOf(await page('/pipeline?stop=6'), 6))).toContain('See its cards below');
		await newSignup('p1', 'Rowan Example', 1);
		const here = words(panelOf(await page('/pipeline?stop=1'), 1));
		expect(here).toContain('See the 1 person below');
		expect(here).not.toContain('See all 1');
	});

	test('stop 7 says booking again takes a person back to 2, and when they leave the line (M6)', async () => {
		const panel = words(panelOf(await page('/pipeline?stop=all'), 7));
		expect(panel).toContain(
			`Booking a new shift takes a person off this list and back to 2, Volunteer assigned. Anyone not booked again within ${LATE.STOP7_DAYS} days leaves the line.`
		);
	});

	test('stop 7 counts signatures as Home does, and names sheets back only when some were counted', async () => {
		// In field hands 0 and Validated 50 is 50 signatures, not 0.
		await person('pv', 'Avery Sample');
		await booked('pv', day(-6), { state: 'confirmed', after_done: true, retriever: 'Casey Placeholder', in_field_hands: 0, validated: 50 });
		expect(words(panelOf(await page('/pipeline?stop=all'), 7))).toMatch(/1 person 50 signatures in\./);
		// A report with 5 sheets back adds the sheets part; its stages add to the total.
		await person('pr', 'Rowan Example');
		await reported('pr', 5, { signatures: 38, sheets: 5, return_how: 'pickup', return_where: '12 Sample St NE', return_when: day(-4) });
		await db.update(schema.booking).set({ after_done: true, retriever: 'Casey Placeholder', in_field_hands: 38 }).where(eq(schema.booking.source_key, 'b-pr'));
		const panel = words(panelOf(await page('/pipeline?stop=all'), 7));
		expect(panel).toContain('5 sheets back, 88 signatures in.');
		expect(panel).not.toContain('0 sheets back');
	});

	test('stop 7 counts a stack once, at its verified count over its counted and reported ones (L-18)', async () => {
		await person('pv', 'Avery Sample');
		await booked('pv', day(-6), { state: 'confirmed', after_done: true, retriever: 'Casey Placeholder', with_circulator: 50, stack_sheet_id: 'S9001' });
		await db.insert(schema.sheet_request).values({ ...mirrored('sheetlog:S9001'), sheet_id: 'S9001', person_key: 'pv', sheets_needed: 4 });
		const step = (suffix: string, what: string, signatures: number) =>
			db.insert(schema.handoff).values({ ...mirrored(`sheetlog:S9001:${suffix}`), person_key: 'pv', date: day(-5), what_happened: what, sheets: 4, signatures });
		await step('out', 'Blank sheets delivered', 0);
		// Reported only: the 50 the shift reported.
		expect(words(panelOf(await page('/pipeline?stop=all'), 7))).toMatch(/50 signatures in\./);
		await step('back', 'Filled sheets picked up', 46);
		expect(words(panelOf(await page('/pipeline?stop=all'), 7))).toMatch(/46 signatures in\./);
		await step('keeper', 'Turned in to campaign', 44);
		expect(words(panelOf(await page('/pipeline?stop=all'), 7))).toMatch(/44 signatures in\./);
	});

	test('stackSignatures: each stack once, at verified, else counted, else reported; a booking on no stack counts its own', () => {
		const none = { withCirculator: null, inFieldHands: null, validated: null, report: null };
		const on = (counted: number | null, verified: number | null, reported: number) => ({ ...none, withCirculator: reported, stack: { key: 'S1', counted, verified } });
		expect(stackSignatures([on(null, null, 10), on(null, null, 12)])).toBe(22);
		expect(stackSignatures([on(30, null, 10), on(30, null, 12)])).toBe(30);
		expect(stackSignatures([on(30, 28, 10), on(30, 28, 12)])).toBe(28);
		expect(stackSignatures([on(null, 28, 10)])).toBe(28);
		expect(stackSignatures([on(30, null, 10), { ...none, withCirculator: 7 }, undefined])).toBe(37);
		expect(stackSignatures([])).toBe(0);
	});

	test('a booking with no stage typed counts its report; staged counts add all three', () => {
		const none = { withCirculator: null, inFieldHands: null, validated: null };
		expect(bookingSignatures({ ...none, report: { signatures: 30 } as never })).toBe(30);
		expect(bookingSignatures({ withCirculator: 10, inFieldHands: 0, validated: 50, report: { signatures: 99 } as never })).toBe(60);
		expect(bookingSignatures(undefined)).toBe(0);
	});
});
