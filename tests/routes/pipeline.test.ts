import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import * as schema from '../../src/lib/server/db/schema';
import { makeOrg, testDb } from '../helpers/db';
import { eventFor, outcome } from '../helpers/event';
import { textOf } from '../helpers/html';
import { addDays, todayIn } from '../../src/lib/schedule/dates';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/pipeline'), state: {} } }));

import * as pipelineRoute from '../../src/routes/(app)/pipeline/+page.server';
import PipelinePage from '../../src/routes/(app)/pipeline/+page.svelte';
import * as plan from '../../src/routes/(app)/petition/plan/+page.server';
import Layout from '../../src/routes/(app)/+layout.svelte';

// Made-up people only. Dates are relative to today, as the page reads the clock.
type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
let row = 0;
const today = todayIn('America/New_York');
const ahead = (n: number) => addDays(today, n);

async function setGroup(set: Partial<typeof schema.org.$inferInsert>) {
	await db.update(schema.org).set(set).where(eq(schema.org.id, orgId));
}
const mirrored = (key: string) => ({ org_id: orgId, source_key: key, source_row: ++row });
async function person(key: string, name: string, o: Partial<typeof schema.person.$inferInsert> = {}) {
	await db.insert(schema.person).values({ ...mirrored(key), name, phone: '202-555-0100', email: `${key}@example.org`, home_quadrant: 'NE', home_address: '12 Sample St NE', ...o });
}
async function booked(personKey: string, date: string, o: { has?: schema.SheetHas; sheets?: number } = {}) {
	const shiftKey = `s-${personKey}`;
	await db.insert(schema.shift).values({ ...mirrored(shiftKey), place_key: 'pl-fix', date, start_time: '10:00', end_time: '12:00', spots: 4 });
	await db.insert(schema.booking).values({ ...mirrored(`b-${personKey}`), person_key: personKey, shift_key: shiftKey, state: 'booked', asked_at: new Date(Date.now() - 5 * 86_400_000) });
	if (o.has)
		await db.insert(schema.sheet_plan).values({
			org_id: orgId,
			booking_key: `b-${personKey}`,
			person_key: personKey,
			shift_key: shiftKey,
			has: o.has,
			sheets: o.sheets ?? null,
			deliver_to: '12 Sample St NE',
			answered_at: new Date(Date.now() - 3 * 86_400_000),
			answered_by: `volunteer:${personKey}`
		});
}
async function newSignup(key: string, name: string, daysAgo: number, o: Partial<typeof schema.person.$inferInsert> = {}) {
	await person(key, name, { is_new: true, ...o });
	await db.insert(schema.signup_answer).values({ ...mirrored(`su-${key}`), tab: 'Signups', person_key: key, submitted_on: addDays(today, -daysAgo), answers: [] });
}

const load = async (path: string, role: 'organizer' | 'viewer' = 'organizer') =>
	(await pipelineRoute.load(await eventFor(db, orgId, { path, role }))) as Record<string, unknown>;
const page = async (path: string) => render(PipelinePage as never, { props: { data: await load(path), form: null } as never }).body;
const panelOf = (body: string, n: number) => {
	const at = body.indexOf(`aria-label="Stop ${n},`);
	const end = body.indexOf('</details>', at);
	return body.slice(at, end);
};
const text = (html: string) => html.replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

beforeEach(async () => {
	db = await testDb();
	held.db = db;
	orgId = await makeOrg(db, 'Made-up Group');
	await setGroup({ time_zone: 'America/New_York', mode: 'moved', petition_on: true });
	await db.insert(schema.place).values({ ...mirrored('pl-fix'), name: 'Fixture Park' });
});

describe('the Pipeline page', () => {
	test('the Pipeline tab shows for organizers after Schedule', () => {
		const frame = { orgName: 'Made-up Group', who: 'a@example.test', role: 'organizer', mode: 'moved', petitionOn: true, lastMatched: '', readError: null, toFix: null, workbook: null, flash: null };
		const draw = (role: string) =>
			render(Layout, { props: { data: { frame: { ...frame, role } }, children: createRawSnippet(() => ({ render: () => '<main>page</main>' })) } as never }).body;
		const body = draw('organizer');
		const at = ['>Schedule<', '>Pipeline<', '>People<'].map((w) => body.indexOf(w));
		expect(at.every((i) => i > 0)).toBe(true);
		expect(at).toEqual([...at].sort((a, b) => a - b));
		expect(body).toMatch(/href="\/pipeline"/);
		expect(draw('viewer')).not.toContain('>Pipeline<');
	});

	// Seven dropdowns, all closed on arrival, one pressed: tests/routes/pipelineDropdowns.test.ts (W1).
	test('seven stops in order, each named', async () => {
		const body = await page('/pipeline?stop=all');
		const at = [1, 2, 3, 4, 5, 6, 7].map((n) => body.indexOf(`aria-label="Stop ${n},`));
		expect(at).toEqual([...at].sort((a, b) => a - b));
		expect(body).toContain('aria-label="Stop 2, Volunteer assigned"');
	});

	test('an open stop shows its people, paper, gaps, three longest waits and N more', async () => {
		await newSignup('p1', 'Rowan Example', 9, { phone: null, email: null });
		await newSignup('p2', 'Avery Sample', 8);
		await newSignup('p3', 'Finley Mock', 7, { home_quadrant: null });
		await newSignup('p4', 'Alex Sample', 1);
		await newSignup('p5', 'Dana Organizer', 0);
		const panel = panelOf(await page('/pipeline?stop=1'), 1);
		expect(panel).toContain('5 people');
		expect(panel).toContain('Sheets: none out yet.');
		// The To fix box's words: tests/routes/pipelineDropdowns.test.ts (M1).
		expect(panel.indexOf('Rowan Example')).toBeLessThan(panel.indexOf('Avery Sample'));
		expect(panel).toContain('Finley Mock');
		expect(panel).not.toContain('Dana Organizer');
		expect(panel).toContain('and 2 more');
		expect(panel).toMatch(/Not called, 9 days/);
		expect(panel).toContain('See all 5 below');
	});

	test('the stop key names why people are late, with how many (D2)', async () => {
		await newSignup('p1', 'Rowan Example', 9);
		await newSignup('p2', 'Avery Sample', 8);
		await newSignup('p3', 'Alex Sample', 1);
		const html = await page('/pipeline?stop=1');
		const key = html.slice(html.indexOf('<summary'), html.indexOf('</summary>'));
		expect(key).toContain('2 not called in 3 days');
		expect(key).not.toContain('waited too long');
	});

	test('a dropdown row that needs a giver carries its key; other rows carry none', async () => {
		await person('pd', 'Rowan Example');
		await booked('pd', ahead(9), { has: 'dropoff', sheets: 40 });
		await person('ph', 'Avery Sample');
		await booked('ph', ahead(10), { has: 'have', sheets: 20 });
		const panel = panelOf(await page('/pipeline?stop=4'), 2);
		// G10: the dropdown's key names who moves the paper, and opens as a job.
		expect(panel).toMatch(/<a [^>]*data-job[^>]*>(<!---->)?Choose who drops them off/);
		expect(panel).toMatch(/href="\/petition\/plan\?kind=delivery&amp;person=pd&amp;from=%2Fpipeline%3Fstop%3D2"/);
		expect(panel).not.toContain('Yes, Avery E. has 20');
		expect(panel).toContain('Open stop 2: all 2 people');
	});

	test('the loop line and the closing line read as the spec', async () => {
		// One person at stop 3 (a giver named) and one at stop 7 (signatures back).
		await person('p3', 'Rowan Example');
		await booked('p3', ahead(9), { has: 'dropoff', sheets: 40 });
		await db.update(schema.sheet_plan).set({ giver_kind: 'runner', giver: 'Alex Sample', assigned_at: new Date() }).where(eq(schema.sheet_plan.booking_key, 'b-p3'));
		await person('p7', 'Avery Sample');
		await booked('p7', ahead(-6));
		await db.update(schema.booking).set({ state: 'confirmed', after_done: true, retriever: 'Casey Placeholder', in_field_hands: 25 }).where(eq(schema.booking.source_key, 'b-p7'));
		const body = await page('/pipeline?stop=2');
		expect(text(body)).toContain('From 7, back to 2: 1 person to book again . Someone who books again starts over at Volunteer assigned.');
		// W6: the arrow, and the count is a link to stop 7.
		const loop = body.slice(body.indexOf('class="loop'), body.indexOf('</p>', body.indexOf('class="loop')));
		expect(loop).toContain('↺');
		expect(loop).toMatch(/<a href="\/pipeline\?stop=7"[^>]*>1 person to book again<\/a>/);
		// The closing line goes with the rows: at stop 2 the board stands in their place (spec 8.4).
		expect(body).not.toContain('When a row is done');
		const rows = await page('/pipeline?stop=1');
		expect(rows).toMatch(/When a row is done, that person moves to 2\s+Volunteer assigned\. 0 people\s+are there\./);
		expect(rows).toContain('Go to 2, Volunteer assigned');
		// With the petition off, stop 2 is the check-in stop.
		await setGroup({ petition_on: false });
		expect(await page('/pipeline?stop=1')).toMatch(/When a row is done, that person moves to 2\s+Volunteer assigned\. 1 person\s+is there, waiting for the check-in two days before their shift\./);
	});

	test('the open stop is pressed in; with the petition off the default is the stop with most late, else 2', async () => {
		// With the petition on, the board shows every stop until one is opened (spec 8.1).
		expect((await load('/pipeline?stop=all')).stop).toBeNull();
		await setGroup({ petition_on: false });
		expect((await load('/pipeline')).stop).toBe(2);
		await newSignup('p1', 'Rowan Example', 9);
		const data = await load('/pipeline');
		expect(data.stop).toBe(1);
		const body = render(PipelinePage as never, { props: { data, form: null } as never }).body;
		expect(body).toMatch(/aria-current="step"[^>]*>[\s\S]*?aria-label="Stop 1,/);
	});

	test('a job saved from the Pipeline without script returns to /pipeline?stop=n', async () => {
		await person('pd', 'Rowan Example');
		const ev = await eventFor(db, orgId, { path: '/petition/plan', form: { kind: 'delivery', person: 'pd', other: 'Alex Sample', date: ahead(1), sheets: '40', how: 'knows', from: '/pipeline?stop=2' } });
		const { thrown, returned } = await outcome(() => plan.actions.default(ev));
		expect(returned).toBeUndefined();
		expect(thrown).toMatchObject({ status: 303, location: '/pipeline?stop=2' });
		const outside = await eventFor(db, orgId, { path: '/petition/plan', form: { kind: 'delivery', person: 'pd', other: 'Alex Sample', date: ahead(1), sheets: '40', how: 'knows', from: 'https://example.invalid' } });
		expect((await outcome(() => plan.actions.default(outside))).thrown).toMatchObject({ status: 303, location: '/petition/sheets' });
	});

	test('mirror: no keys; each row says Change it in the workbook', async () => {
		// The rows: with the petition on, stop 2 is the board's (read only in mirror, spec 9).
		await setGroup({ mode: 'mirror', petition_on: false });
		await person('pd', 'Rowan Example');
		await booked('pd', ahead(9), { has: 'dropoff', sheets: 40 });
		const body = await page('/pipeline?stop=2');
		const list = body.slice(body.indexOf('id="stop-list"'));
		expect(list).toContain('Change it in the workbook.');
		expect(list).not.toContain('Choose who drops them off');
		expect(list).not.toContain('data-job');
	});

	test('each key reads its next line in lowercase and has a Who is here toggle (D1, D6)', async () => {
		const body = await page('/pipeline?stop=all');
		const keys = [...body.matchAll(/<summary[\s\S]*?<\/summary>/g)].map((m) => m[0]);
		expect(keys).toHaveLength(7);
		expect(keys[0]).toMatch(/Next: (<!---->)?give them a spot/);
		expect(keys[6]).toMatch(/Next: (<!---->)?book them again/);
		for (const k of keys) {
			expect(k).toMatch(/<span class="more[^"]*">Who is here<\/span>/);
			// The toggle is the last thing on the key.
			expect(k.lastIndexOf('Who is here')).toBeGreaterThan(k.lastIndexOf('Next:'));
		}
	});

	test('stop 2 shows the board, not rows; its dropdown rows carry the sheet badge (P9, spec 8.1)', async () => {
		await person('pd', 'Rowan Example');
		await booked('pd', ahead(9), { has: 'dropoff', sheets: 40 });
		await person('ph', 'Avery Sample');
		await booked('ph', ahead(10), { has: 'have', sheets: 20 });
		await person('pp', 'Jules Specimen');
		await booked('pp', ahead(11), { has: 'pickup', sheets: 30 });
		const body = await page('/pipeline?stop=2');
		expect(body).not.toContain('id="stop-list"');
		expect(body).toContain('aria-label="Needs someone"');
		// The dropdown's rows carry it too.
		expect(panelOf(body, 2)).toMatch(/<b[^>]*>40<\/b>/);
	});

	test('a viewer cannot open the pipeline', async () => {
		const { thrown } = await outcome(() => load('/pipeline', 'viewer'));
		expect(thrown?.status).toBe(403);
	});
});

describe('the stop 3 list as the mockup draws it (M7 to M11)', () => {
	async function atThree() {
		await person('alex', 'Alex Sample', { can_run_sheets: true });
		await person('pl', 'Rowan Example');
		await booked('pl', ahead(6), { has: 'dropoff', sheets: 30 });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: 'pl', runner: 'Alex Sample', runner_key: 'alex', date: ahead(-2), sheets: 30 });
		await person('po', 'Avery Sample');
		await booked('po', ahead(4), { has: 'have', sheets: 20 });
		await db.update(schema.sheet_plan).set({ giver_kind: 'own', giver: 'own', assigned_at: new Date() }).where(eq(schema.sheet_plan.booking_key, 'b-po'));
	}

	test('the late row first, its badge, the red reason under the bar, the sort note', async () => {
		await atThree();
		const body = await page('/pipeline?stop=3');
		const list = body.slice(body.indexOf('id="stop-list"'));
		const words = textOf(list);
		expect(words).toContain('Late handoffs first, then the soonest shift.');
		const rows = (await load('/pipeline?stop=3')).rows as { name: string; lateLine: string | null; steps: { label: string }[] | null }[];
		expect(rows.map((r) => r.name)).toEqual(['Rowan Example', 'Avery Sample']);
		expect(words.indexOf('Rowan Example')).toBeLessThan(words.indexOf('Avery Sample'));
		expect(words).toMatch(/30 sheets drop \w{3} \w{3} \d+/);
		// The bar, then the late reason (red).
		expect(rows[0].lateLine).toMatch(/^Late: due/);
		const rowan = words.slice(words.indexOf('Rowan Example'), words.indexOf('Avery Sample'));
		const bar = rows[0].steps!.map((st) => st.label).join(' ');
		expect(rowan.indexOf(bar)).toBeGreaterThan(-1);
		expect(rowan.indexOf(bar)).toBeLessThan(rowan.indexOf('Late: due'));
		// M11: the shift line has the time.
		expect(words).toMatch(/\w{3} \w{3} \d+, 10 am · Fixture Park/);
	});

	test('own sheets: the green-edged badge and the green line (M8)', async () => {
		await atThree();
		const rows = (await load('/pipeline?stop=3')).rows as { name: string; need: { n: number; tone: string } | null }[];
		expect(rows.find((r) => r.name === 'Avery Sample')?.need).toMatchObject({ n: 20, tone: 'own' });
		const words = textOf(await page('/pipeline?stop=3'));
		const avery = words.slice(words.lastIndexOf('Avery Sample'));
		expect(avery).toMatch(/20 blank sheets on the record.*Nobody needs to bring them/);
		expect(avery).toMatch(/Check in \w{3} \w{3} \d+\./);
	});

	test('the rows under the cards carry the sheet badge: paper, a large number, never red (M2)', async () => {
		await atThree();
		const body = await page('/pipeline?stop=3');
		expect(body.indexOf('id="board"')).toBeLessThan(body.indexOf('id="stop-list"'));
		const rows = (await load('/pipeline?stop=3')).rows as { need: { n: number; unit: string; tone: string } | null }[];
		expect(rows.map((r) => r.need?.n)).toEqual([30, 20]);
		// A badge's edge is a count, their guess, signed or their own: never a late tone.
		for (const r of rows) expect(['need', 'said', 'signed', 'own']).toContain(r.need!.tone);
		const words = textOf(body.slice(body.indexOf('id="stop-list"')));
		expect(words.indexOf('30 sheets')).toBeLessThan(words.indexOf('20 blank sheets'));
	});

	test("a count only the volunteer gave is limonite in stop 2's dropdown, never red (M2)", async () => {
		await person('ph', 'Avery Sample');
		await booked('ph', ahead(10), { has: 'have', sheets: 20 });
		const panel = panelOf(await page('/pipeline?stop=all'), 2);
		expect(panel).toMatch(/<span class="need said[^"]*">\s*<span class="paper-icon[^>]*><\/span>\s*<b[^>]*>20<\/b>/);
		expect(panel).not.toMatch(/class="need[^"]*(late|act|danger)/);
	});

	test('stop 1 says longest wait first (M10)', async () => {
		await newSignup('p1', 'Rowan Example', 2);
		const body = await page('/pipeline?stop=1');
		const words = text(body.slice(body.indexOf('id="stop-list"')));
		expect(words).toContain('Longest wait first.');
		expect(words).not.toContain('priority place');
	});
});

describe('after a save, the page stays where it was (W7)', () => {
	test('row keys keep the view and name the row, so the save comes back to it', async () => {
		await person('pd', 'Rowan Example');
		await booked('pd', ahead(9), { has: 'dropoff', sheets: 40 });
		await person('ph', 'Avery Sample');
		await booked('ph', ahead(10), { has: 'have', sheets: 20 });
		const data = await load('/pipeline?stop=2&all=1');
		const rows = data.rows as { name: string; key: { href: string | null; fields: Record<string, string>; from: string } }[];
		const back = (who: string, i: number) => `/pipeline?stop=2&all=1&saved=${who}&at=${i}#saved`;
		expect(rows[0].key.from).toBe(back('pd', 0));
		expect(rows[0].key.href).toContain(`from=${encodeURIComponent(back('pd', 0))}`);
		expect(rows[1].key.fields).toMatchObject({ from: back('ph', 1), back: back('ph', 1) });
		// The dropdown keeps its own way back.
		const two = (data.stops as { n: number; longest: { key: { from: string } | null }[] }[]).find((s) => s.n === 2)!;
		expect(two.longest[0].key?.from).toBe('/pipeline?stop=2');
	});

	test('the move line shows where the row was, with Go to', async () => {
		await person('pd', 'Rowan Example');
		await booked('pd', ahead(9), { has: 'dropoff', sheets: 40 });
		await person('pe', 'Jules Specimen');
		await booked('pe', ahead(11), { has: 'dropoff', sheets: 30 });
		await setGroup({ petition_on: false });
		const data = { ...(await load('/pipeline?stop=2&all=1&saved=gone&at=1')), frame: { flash: { words: 'Saved. Hollis has 20 sheets of their own.', next: { n: 3, name: 'Sheets assigned to volunteer', words: 'Hollis moved to 3 Sheets assigned to volunteer. Next stop: 1 waiting for a check-in.', href: '/pipeline?stop=3' } } } };
		const body = render(PipelinePage as never, { props: { data, form: null } as never }).body;
		const list = body.slice(body.indexOf('id="stop-list"'));
		const line = list.slice(list.indexOf('id="saved"'));
		expect(text(line)).toMatch(/^[^<]*Saved\. Hollis has 20 sheets of their own\. Hollis moved to 3 Sheets assigned to volunteer\. Next stop: 1 waiting for a check-in\. Go to 3/);
		// It sits where Hollis's row was: after the first row, before the second.
		expect(list.indexOf('Rowan Example')).toBeLessThan(list.indexOf('id="saved"'));
		expect(list.indexOf('id="saved"')).toBeLessThan(list.indexOf('Jules Specimen'));
		expect(line).toMatch(/<a class="key key-row[^"]*" href="\/pipeline\?stop=3">Go to (<!---->)?3<\/a>/);
	});

	test('a row that stays shows the line inside it', async () => {
		await person('pd', 'Rowan Example');
		await booked('pd', ahead(9), { has: 'dropoff', sheets: 40 });
		await setGroup({ petition_on: false });
		const data = { ...(await load('/pipeline?stop=2&saved=pd&at=0')), frame: { flash: { words: 'Saved.', next: { n: 2, name: 'Volunteer assigned', words: 'Rowan is still at 2 Volunteer assigned: no runner yet.', href: '/pipeline?stop=2' } } } };
		const body = render(PipelinePage as never, { props: { data, form: null } as never }).body;
		const row = body.slice(body.indexOf('id="row-pd-'), body.indexOf('</li>', body.indexOf('id="row-pd-')));
		expect(row).toContain('id="saved"');
		expect(text(row)).toContain('Rowan is still at 2 Volunteer assigned: no runner yet.');
	});

	test('the toast at the top leaves the move line to the row on the Pipeline', async () => {
		const state = (await import('$app/state')) as unknown as { page: { url: URL } };
		const was = state.page.url;
		const frame = { orgName: 'Made-up Group', who: 'a@example.test', role: 'organizer', mode: 'moved', petitionOn: true, lastMatched: '', readError: null, toFix: null, workbook: null, flash: { words: 'Saved.' } };
		const draw = () => render(Layout, { props: { data: { frame }, children: createRawSnippet(() => ({ render: () => '<main>page</main>' })) } as never }).body;
		try {
			state.page.url = new URL('http://localhost/pipeline?stop=2&saved=pd&at=0');
			expect(draw()).not.toContain('role="status"');
			state.page.url = new URL('http://localhost/pipeline?stop=2');
			expect(draw()).toContain('role="status"');
		} finally {
			state.page.url = was;
		}
	});

	test('"Yes, Hollis has 20" names the move', async () => {
		const giver = await import('../../src/routes/(app)/petition/giver/+page.server');
		const { saveSheetPlan } = await import('../../src/lib/server/app/sheetPlan');
		await person('ph', 'Hollis Sample');
		await booked('ph', ahead(10));
		await saveSheetPlan(db, orgId, 'o', ['b-ph'], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null });
		const from = '/pipeline?stop=2&all=1&saved=ph&at=0#saved';
		const ev = await eventFor(db, orgId, { path: '/petition/giver', form: { person: 'ph', count: '20', from, back: from } });
		const { thrown } = await outcome(() => giver.actions.own(ev));
		expect(thrown).toMatchObject({ status: 303, location: from });
		const f = JSON.parse((ev as unknown as { cookies: { get: (k: string) => string } }).cookies.get('vhq_flash'));
		expect(f.next).toMatchObject({ n: 3 });
		expect(f.next.words).toMatch(/^Hollis moved to 3 Sheets assigned to volunteer\./);
	});
});

describe('the station words are body text (red team 8)', () => {
	test("the station's Next sentence and late count use the body size", async () => {
		const { readFileSync } = await import('node:fs');
		const css = readFileSync('src/routes/(app)/pipeline/+page.svelte', 'utf8');
		for (const sel of ['.station .next', '.station .late']) {
			const block = css.slice(css.indexOf(`${sel} {`), css.indexOf('}', css.indexOf(`${sel} {`)));
			expect(block, sel).toContain('font-size: var(--fs-body)');
		}
	});
});

describe('the board, Highlights and the saved view (spec 8)', () => {
	// Sunday, December 13th 2026, 6:30 pm in New York, as the mockup's board.
	const NOW = new Date('2026-12-13T23:30:00Z');
	const LEA = 'lea@example.org';
	const K = { lea: 'email:lea', rowan: 'email:rowan', casey: 'email:casey', kai: 'email:kai', morgan: 'email:morgan', taylor: 'email:taylor', sam: 'email:sam', jules: 'email:jules', priya: 'email:priya' };
	let memberId: string;
	const at = (iso: string) => vi.setSystemTime(new Date(iso));
	const shiftAt = async (key: string, date: string, place = 'pl-fix') =>
		db.insert(schema.shift).values({ ...mirrored(key), place_key: place, date, start_time: '10:00', end_time: '12:00', spots: 4 });
	const bookAt = async (key: string, personKey: string, shiftKey: string, o: Partial<typeof schema.booking.$inferInsert> = {}) =>
		db.insert(schema.booking).values({ ...mirrored(key), person_key: personKey, shift_key: shiftKey, state: 'booked', ...o });
	const reported = async (who: string, how: 'pickup' | 'handover', date: string) => {
		await shiftAt(`s-${who}`, date);
		await bookAt(`b-${who}`, who, `s-${who}`, { with_circulator: 50 });
		await db.insert(schema.shift_report).values({ org_id: orgId, booking_key: `b-${who}`, person_key: who, shift_key: `s-${who}`, went: 'yes', signatures: 50, sheets: 5, return_how: how, finished_at: new Date('2026-12-11T22:00:00Z'), answered_by: `volunteer:${who}` });
	};
	const viewIn = async () => (await db.select().from(schema.member).where(eq(schema.member.id, memberId)))[0].pipeline_view;
	const loadAs = async (path: string) => (await pipelineRoute.load(await eventFor(db, orgId, { path, memberId, email: LEA }))) as Record<string, unknown>;
	const pageAs = async (path: string) => render(PipelinePage as never, { props: { data: await loadAs(path), form: null } as never }).body;

	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		at('2026-12-07T15:00:00Z');
		await db.insert(schema.place).values({ ...mirrored('pl-union'), name: 'Union Market', quadrant: 'NE', address: '1309 Mock St NE' });
		[{ id: memberId }] = await db.insert(schema.member).values({ org_id: orgId, email: LEA, role: 'organizer', name: 'Lea Organizer' }).returning();
		await person(K.lea, 'Lea Organizer', { email: LEA, can_run_sheets: true });
		await person(K.rowan, 'Rowan Example', { can_run_sheets: true });
		for (const [k, n] of [
			[K.casey, 'Casey Placeholder'],
			[K.kai, 'Kai Fixture'],
			[K.morgan, 'Morgan Mock'],
			[K.taylor, 'Taylor Test'],
			[K.sam, 'Sam Sample'],
			[K.jules, 'Jules Specimen'],
			[K.priya, 'Priya Sample']
		] as const)
			await person(k, n);
		const { planRun, finishRun } = await import('../../src/lib/server/app/petition');
		const { setWhenWhere } = await import('../../src/lib/server/app/runner');
		// Casey: blank sheets to drop off, no runner yet.
		await shiftAt('s-casey', '2026-12-15', 'pl-union');
		await bookAt('b-casey', K.casey, 's-casey');
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: K.casey, runner: null, runner_key: null, date: '2026-12-15', sheets: 4 });
		// Kai: Rowan has had the run since Thursday, with no when and where.
		await shiftAt('s-kai', '2026-12-15');
		await bookAt('b-kai', K.kai, 's-kai');
		at('2026-12-10T15:00:00Z');
		await planRun(db, orgId, LEA, { kind: 'delivery', personKey: K.kai, runner: 'Rowan Example', runnerKey: K.rowan, date: '2026-12-15', where: null, sheets: 5, runnerKnows: false });
		// Priya: Lea's own run, with when and where.
		await shiftAt('s-priya', '2026-12-14', 'pl-union');
		await bookAt('b-priya', K.priya, 's-priya');
		const priya = await planRun(db, orgId, LEA, { kind: 'delivery', personKey: K.priya, runner: 'Lea Organizer', runnerKey: K.lea, date: '2026-12-14', where: null, sheets: 3, runnerKnows: true });
		if (!priya?.ok) throw new Error('Priya not planned');
		await setWhenWhere(db, orgId, LEA, priya.id, 'Mon 9 am, at the door');
		// Morgan dropped Wednesday's shift and still has 6 blank sheets.
		await shiftAt('s-morgan', '2026-12-16', 'pl-union');
		await bookAt('b-morgan', K.morgan, 's-morgan', { state: 'cancelled' });
		await db.insert(schema.handoff).values({ ...mirrored('h-morgan'), person_key: K.morgan, date: '2026-12-08', what_happened: 'Blank sheets delivered', volunteer: 'Morgan Mock', sheets: 6 });
		// Taylor has not said how Saturday went.
		await shiftAt('s-taylor', '2026-12-12');
		await bookAt('b-taylor', K.taylor, 's-taylor');
		// Sam wants the signed sheets picked up; Jules's were picked up by Lea this week.
		await reported(K.sam, 'pickup', '2026-12-11');
		at(NOW.toISOString());
		const jules = await planRun(db, orgId, LEA, { kind: 'pickup', personKey: K.jules, runner: 'Lea Organizer', runnerKey: K.lea, date: '2026-12-12', where: null, sheets: 5, runnerKnows: true });
		if (!jules?.ok) throw new Error('Jules not planned');
		await finishRun(db, orgId, LEA, jules.id, { sheets: 5, signatures: null, where: null }, '2026-12-12', { runnerKey: K.lea });
	});
	afterEach(() => vi.useRealTimers());

	test('a member with no saved view gets Highlights, with no stop key', async () => {
		expect(await viewIn()).toBeNull();
		const data = await loadAs('/pipeline');
		expect(data.view).toBe('highlights');
		const body = render(PipelinePage as never, { props: { data, form: null } as never }).body;
		expect(text(body)).toContain('Hi Lea');
		expect(body).not.toContain('name="stops"');
		expect(body).not.toContain('Saved: Pipeline opens');
		expect(body).toMatch(/<a [^>]*href="\/pipeline\?view=board&amp;opened=highlights"[^>]*>See the full Pipeline<\/a>/);
	});

	test("Highlights' sentences match spec 8.3 for the seeded cards", async () => {
		const words = text(await pageAs('/pipeline'));
		expect(words).toContain('Sheets today');
		expect(words).toContain('2 sheet runs need a runner.');
		expect(words).toContain("Rowan is taking 5 blank sheets to Kai F., and they haven't picked when and where yet. It's been 3 days.");
		expect(words).toContain("Morgan M. can't make the Wednesday shift at Union Market, and still has 6 blank sheets.");
		expect(words).toContain("Taylor T. hasn't said how the Saturday shift at Fixture Park went.");
		expect(words).toContain('5 signed sheets came back this week.');
		expect(words).toContain('5 things waiting. You see one at a time.');
		expect(words).toContain('Your runs');
		expect(words).toMatch(/Mon 14 Dec ?: 3 blank sheets to Priya S., Northeast\. When and where: Mon 9 am, at the door/);
		const body = await pageAs('/pipeline');
		expect(body).toMatch(/<a class="key key-primary" href="\/pipeline\?view=highlights&amp;card=1&amp;opened=highlights"[^>]*>(<!---->)?Show me the first one(<!---->)?<\/a>/);
		expect(body.match(/key-primary/g)).toHaveLength(1);
	});

	test('Show me the first one: one card per page, Skip, then That\'s all of them', async () => {
		const first = await pageAs('/pipeline?view=highlights&card=1');
		expect(text(first)).toContain('1 of 5 waiting');
		expect(first.match(/<article class="bcard/g)).toHaveLength(1);
		expect(first).toMatch(/href="\/pipeline\?view=highlights&amp;card=2&amp;opened=highlights"[^>]*>Skip, show the next one</);
		const last = await pageAs('/pipeline?view=highlights&card=5');
		expect(last).toMatch(/href="\/pipeline\?view=highlights&amp;card=6&amp;opened=highlights"[^>]*>Skip this one</);
		const end = text(await pageAs('/pipeline?view=highlights&card=6'));
		expect(end).toContain("That's all of them");
		expect(end).toContain('5 things you skipped are still waiting, for later or for someone else.');
	});

	test('?view=board saves board and says so; the next visit opens there with no Saved line', async () => {
		const body = await pageAs('/pipeline?view=board');
		expect(await viewIn()).toBe('board');
		expect(text(body)).toContain('Saved: Pipeline opens on the full board for you from now on.');
		expect(body).toContain('name="stops"');
		const again = await pageAs('/pipeline');
		expect(again).not.toContain('Saved: Pipeline opens');
		expect(text(again)).toContain("Opens on the full Pipeline, since that's where you left it.");
		expect(again).toMatch(/href="\/pipeline\?view=highlights&amp;opened=board"[^>]*>See highlights</);
	});

	test('switching back to the view it opened on saves it with no Saved line', async () => {
		await pageAs('/pipeline?view=board&opened=highlights');
		const back = await pageAs('/pipeline?view=highlights&opened=highlights');
		expect(await viewIn()).toBe('highlights');
		expect(back).not.toContain('Saved: Pipeline opens');
		// Away from where it opened, the line says so.
		await pageAs('/pipeline?view=board&opened=board');
		const away = await pageAs('/pipeline?view=highlights&opened=board');
		expect(text(away)).toContain('Saved: Pipeline opens on Highlights for you from now on.');
	});

	test('every stop: the key counts cards, the three columns, Whose runs, and the line pointing to stops 1, 3 and 7', async () => {
		const body = await pageAs('/pipeline?stop=all');
		const words = text(body);
		expect(body).toContain('aria-label="Needs someone"');
		expect(body).toContain('aria-label="In progress"');
		expect(body).toContain('aria-label="Done this week"');
		expect(body).toContain('aria-label="Whose runs"');
		expect(words).toContain('People who need a spot or a check-in keep their rows: open stop 1, 3 or 7.');
		expect(words).toContain('5 signed sheets back with the campaign.');
		expect(words).toContain('Lea picked up 5 signed sheets from Jules');
		const keys = [...body.matchAll(/<summary[\s\S]*?<\/summary>/g)].map((m) => text(m[0]));
		expect(keys[1]).toContain('1 card'); // Casey P., at 2
		expect(keys[2]).toContain('2 cards'); // Kai F. and Priya, at 3
		expect(keys[0]).toContain('no cards');
		expect(body).not.toContain('id="stop-list"');
	});

	test('Whose runs shows one runner\'s cards', async () => {
		const words = text(await pageAs(`/pipeline?stop=all&who=${encodeURIComponent(K.rowan)}`));
		expect(words).toContain('5 blank sheets to Kai F.');
		expect(words).not.toContain('4 blank sheets to Casey P.');
	});

	test('?stop=1 shows today\'s rows and no board', async () => {
		const body = await pageAs('/pipeline?stop=1');
		expect(body).toContain('id="stop-list"');
		expect(body).not.toContain('aria-label="Needs someone"');
		expect(text(body)).toContain('Stop 1, Volunteer signed up: its people show.');
	});

	test('?stop=3 and ?stop=7 show their cards, then their rows', async () => {
		const three = await pageAs('/pipeline?stop=3');
		expect(three.indexOf('aria-label="Needs someone"')).toBeGreaterThan(0);
		expect(three.indexOf('aria-label="Needs someone"')).toBeLessThan(three.indexOf('id="stop-list"'));
		expect(text(three)).toContain('5 blank sheets to Kai F.');
		expect(text(three)).not.toContain('4 blank sheets to Casey P.');
		expect(text(three)).toContain('Check-ins at this stop');
		expect(text(three)).toContain('Show every stop');
		const seven = await pageAs('/pipeline?stop=7');
		expect(seven.indexOf('aria-label="Done this week"')).toBeLessThan(seven.indexOf('id="stop-list"'));
		expect(text(seven)).toContain('People at this stop');
		expect(text(seven)).toContain('Lea picked up 5 signed sheets from Jules');
		const two = await pageAs('/pipeline?stop=2');
		expect(two).not.toContain('id="stop-list"');
		expect(text(two)).toContain('Stop 2, Volunteer assigned: only its cards show.');
	});

	test('with the petition off the page shows today\'s rows only', async () => {
		await setGroup({ petition_on: false });
		for (const path of ['/pipeline', '/pipeline?view=board', '/pipeline?view=highlights&card=1']) {
			const body = await pageAs(path);
			expect(body).toContain('id="stop-list"');
			expect(body).toContain('name="stops"');
			expect(body).not.toContain('aria-label="Needs someone"');
			expect(body).not.toContain('Sheets today');
		}
	});

	test('a card action works without script: it saves and returns to the page it came from', async () => {
		const cards = (await loadAs('/pipeline?stop=all')).cards as { id: string; title: string }[];
		const casey = cards.find((c) => c.title === '4 blank sheets to Casey P.')!;
		const from = '/pipeline?stop=all';
		const ev = await eventFor(db, orgId, { path: '/pipeline', memberId, email: LEA, form: { card: casey.id, choice: `runner:${K.rowan}`, from } });
		const { thrown } = await outcome(() => pipelineRoute.actions.give(ev));
		expect(thrown).toMatchObject({ status: 303, location: from });
		const f = JSON.parse((ev as unknown as { cookies: { get: (k: string) => string } }).cookies.get('vhq_flash'));
		expect(f.words).toBe("Given to Rowan. It's on Rowan's Sheet runs now, with Casey's number.");
		expect(f.undo).toBeTruthy();
		// A refusal comes back as the words, and an outside address goes to /pipeline.
		const again = await eventFor(db, orgId, { path: '/pipeline', memberId, email: LEA, form: { card: casey.id, choice: `runner:${K.rowan}`, from: 'https://example.invalid' } });
		const r = await outcome(() => pipelineRoute.actions.give(again));
		expect(r.thrown).toMatchObject({ status: 303, location: '/pipeline' });
	});

	test('the card draws its actions as forms: Give it to opens the runners with their load', async () => {
		const body = await pageAs('/pipeline?stop=2');
		const card = body.slice(body.indexOf('<article class="bcard'), body.indexOf('</article>'));
		expect(card).toMatch(/<summary class="key key-action[^"]*">Give it to a runner<\/summary>/);
		expect(card).toMatch(/<button class="key key-row" name="choice" value="runner:email:rowan"[^>]*>Rowan · 1 run<\/button>/);
		expect(card).toContain('action="?/give"');
		expect(text(card)).toContain('Northeast');
	});

	test('no link that carries ?view= is preloaded on hover, since its load saves the view (I1)', async () => {
		const links = (html: string) => [...html.matchAll(/<a [^>]*href="[^"]*view=[^"]*"[^>]*>/g)].map((m) => m[0]);
		const pages = [await pageAs('/pipeline'), await pageAs('/pipeline?view=highlights&card=1'), await pageAs('/pipeline?view=highlights&card=9'), await pageAs('/pipeline?view=board')];
		const all = pages.flatMap(links);
		expect(all.length).toBeGreaterThan(5);
		for (const a of all) expect(a).toContain('data-sveltekit-preload-data="off"');
	});

	test('the page\'s own links carry where the visit opened, so switching back says nothing (M1)', async () => {
		const board = await pageAs('/pipeline?view=board&opened=highlights');
		expect(board).toMatch(/href="\/pipeline\?stop=3&amp;opened=highlights"/);
		expect(board).toMatch(/href="\/pipeline\?stop=all&amp;scope=everyone&amp;opened=highlights"/);
		const three = await pageAs('/pipeline?stop=3&opened=highlights');
		expect(three).toMatch(/href="\/pipeline\?view=highlights&amp;opened=highlights"/);
		const back = await pageAs('/pipeline?view=highlights&opened=highlights');
		expect(back).not.toContain('Saved: Pipeline opens');
		// Where the visit opened on the saved view, the links stay bare.
		expect(await pageAs('/pipeline?stop=all')).not.toContain('opened=board&amp;');
	});

	test('This week and Everyone keep Whose runs (M5)', async () => {
		const body = await pageAs(`/pipeline?stop=all&who=${encodeURIComponent(K.rowan)}`);
		expect(body).toContain(`href="/pipeline?stop=all&amp;who=${encodeURIComponent(K.rowan)}"`);
		expect(body).toContain(`href="/pipeline?stop=all&amp;scope=everyone&amp;who=${encodeURIComponent(K.rowan)}"`);
	});

	test('a card from another group is refused and nothing changes (M3)', async () => {
		const other = await makeOrg(db, 'Another Made-up Group');
		await db.update(schema.org).set({ mode: 'moved', petition_on: true }).where(eq(schema.org.id, other));
		const [run] = await db.insert(schema.sheet_run).values({ org_id: other, kind: 'delivery', person_key: K.casey, runner: null, runner_key: null, date: '2026-12-15', sheets: 4 }).returning();
		for (const [name, form] of [
			['give', { card: `run:${run.id}`, choice: `runner:${K.rowan}` }],
			['done', { card: `run:${run.id}` }],
			['self', { card: `run:${run.id}`, when: 'Mon 9 am' }]
		] as const) {
			const ev = await eventFor(db, orgId, { path: '/pipeline', memberId, email: LEA, form: { ...form, from: '/pipeline?stop=all' } });
			const { thrown } = await outcome(() => (pipelineRoute.actions as Record<string, (e: unknown) => unknown>)[name](ev));
			expect(thrown).toMatchObject({ status: 303, location: '/pipeline?stop=all' });
			const f = JSON.parse((ev as unknown as { cookies: { get: (k: string) => string } }).cookies.get('vhq_flash'));
			expect(f.undo).toBeUndefined();
		}
		const [after] = await db.select().from(schema.sheet_run).where(eq(schema.sheet_run.id, run.id));
		expect(after).toMatchObject({ runner: null, runner_key: null, done_at: null, when_where: null });
	});

	test('a viewer gets 403 on a board action, and a signed-out post goes to sign in (M3)', async () => {
		const form = { card: 'run:00000000-0000-0000-0000-000000000000', choice: `runner:${K.rowan}`, from: '/pipeline' };
		const viewer = await outcome(async () => pipelineRoute.actions.give(await eventFor(db, orgId, { path: '/pipeline', role: 'viewer', form })));
		expect(viewer.thrown?.status).toBe(403);
		const out = await outcome(async () => pipelineRoute.actions.give(await eventFor(db, orgId, { path: '/pipeline', signedOut: true, form })));
		expect(out.thrown).toMatchObject({ status: 303, location: '/' });
	});

	test('with the petition off a board action is refused and nothing changes (M4)', async () => {
		const casey = ((await loadAs('/pipeline?stop=all')).cards as { id: string; title: string }[]).find((c) => c.title === '4 blank sheets to Casey P.')!;
		await setGroup({ petition_on: false });
		const ev = await eventFor(db, orgId, { path: '/pipeline', memberId, email: LEA, form: { card: casey.id, choice: `runner:${K.rowan}`, from: '/pipeline' } });
		expect((await outcome(() => pipelineRoute.actions.give(ev))).thrown).toMatchObject({ status: 303, location: '/pipeline' });
		const f = JSON.parse((ev as unknown as { cookies: { get: (k: string) => string } }).cookies.get('vhq_flash'));
		expect(f.words).toBe('That card has changed. Look again.');
		const [run] = await db.select().from(schema.sheet_run).where(eq(schema.sheet_run.id, casey.id.slice(4)));
		expect(run.runner_key).toBeNull();
	});

	test('mirror with the petition on: the board is read only, and the rows at 3 and 7 say Change it in the workbook (M2, spec 9)', async () => {
		await setGroup({ mode: 'mirror' });
		await person('p3', 'Rowan Example');
		await bookAt('b-p3', 'p3', 's-casey');
		await db.insert(schema.sheet_plan).values({ org_id: orgId, booking_key: 'b-p3', person_key: 'p3', shift_key: 's-casey', has: 'dropoff', sheets: 30, deliver_to: '12 Sample St NE', answered_at: new Date(), answered_by: 'volunteer:p3', giver_kind: 'runner', giver: 'Alex Sample', assigned_at: new Date() });
		for (const n of [3, 7]) {
			const body = await pageAs(`/pipeline?stop=${n}`);
			const boardPart = body.slice(body.indexOf('id="board"'), body.indexOf('id="stop-list"'));
			expect(boardPart).toContain(n === 3 ? '<article class="bcard' : 'Lea picked up 5 signed sheets from Jules');
			expect(boardPart).not.toContain('<form');
			const list = body.slice(body.indexOf('id="stop-list"'));
			expect(list).not.toContain('data-job');
			expect(list).not.toContain('<form');
			if (n === 3) expect(list).toContain('Change it in the workbook.');
		}
	});

	test('in a synced group a run card carries no run actions', async () => {
		await setGroup({ mode: 'synced' });
		const body = await pageAs('/pipeline?stop=2');
		const card = body.slice(body.indexOf('<article class="bcard'), body.indexOf('</article>'));
		expect(card).toContain('4 blank sheets to Casey P.');
		expect(card).not.toContain('<form');
	});
});
