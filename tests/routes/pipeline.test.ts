import { beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import * as schema from '../../src/lib/server/db/schema';
import { makeOrg, testDb } from '../helpers/db';
import { eventFor, outcome } from '../helpers/event';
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

	test('seven stops in order, each a dropdown, one open at a time, without script', async () => {
		const body = await page('/pipeline');
		expect(body.match(/<details[^>]*name="stops"/g)).toHaveLength(7);
		// W1: all closed on arrival; the shared name keeps one open at a time.
		expect(body.match(/<details[^>]*name="stops"[^>]*open/g)).toBeNull();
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
		expect(panel).toContain('To fix before you call: 2 records</strong>');
		expect(panel).toContain('1 has no phone or email. 1 has no part of town.');
		expect(panel).toContain('Show the 2');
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
		expect(panel).not.toContain('Yes, Avery has 20');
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
		expect(body).toMatch(/When a row is done, that person moves to 3\s+Sheets assigned to volunteer\. 1 person\s+is there, waiting for the check-in two days before their shift\./);
		expect(body).toContain('Go to 3, Sheets assigned to volunteer');
	});

	test('the open stop is pressed in; default is the stop with most late, else 2', async () => {
		expect((await load('/pipeline')).stop).toBe(2);
		await newSignup('p1', 'Rowan Example', 9);
		const data = await load('/pipeline');
		expect(data.stop).toBe(1);
		const body = render(PipelinePage as never, { props: { data, form: null } as never }).body;
		expect(body).toMatch(/aria-current="step"[^>]*>[\s\S]*?aria-label="Stop 1,/);
		expect(body.match(/aria-current="step"/g)).toHaveLength(1);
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
		await setGroup({ mode: 'mirror' });
		await person('pd', 'Rowan Example');
		await booked('pd', ahead(9), { has: 'dropoff', sheets: 40 });
		const body = await page('/pipeline?stop=2');
		const list = body.slice(body.indexOf('id="stop-list"'));
		expect(list).toContain('Change it in the workbook.');
		expect(list).not.toContain('Choose who drops them off');
		expect(list).not.toContain('data-job');
	});

	test('each key reads its next line in lowercase and has a Who is here toggle (D1, D6)', async () => {
		const body = await page('/pipeline');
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

	test('stop 2 rows carry the sheet badge: paper, a large number, the words (P9)', async () => {
		await person('pd', 'Rowan Example');
		await booked('pd', ahead(9), { has: 'dropoff', sheets: 40 });
		await person('ph', 'Avery Sample');
		await booked('ph', ahead(10), { has: 'have', sheets: 20 });
		await person('pp', 'Jules Specimen');
		await booked('pp', ahead(11), { has: 'pickup', sheets: 30 });
		const body = await page('/pipeline?stop=2');
		const list = body.slice(body.indexOf('id="stop-list"'));
		const badge = /<span class="need( said| signed)?[^"]*">\s*<span class="paper-icon[^"]*" aria-hidden="true"><\/span>\s*<b[^>]*>(\d+)<\/b>/g;
		expect([...list.matchAll(badge)].map((m) => m[2])).toEqual(['40', '20', '30']);
		const words = list.replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
		expect(words).toContain('40 sheets needed, we drop them off');
		expect(words).toContain('20 blank sheets their guess, not on the record');
		expect(words).toContain('30 sheets needed, they pick them up');
		// Their guess is limonite; the rest the quiet azurite edge. Never red.
		expect(list).toMatch(/<span class="need said[^"]*">\s*<span class="paper-icon[^>]*><\/span>\s*<b[^>]*>20<\/b>/);
		expect(list).not.toMatch(/class="need[^"]*(late|act|danger)/);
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
		const words = text(list);
		expect(words).toContain('Late handoffs first, then the soonest shift.');
		expect(list.indexOf('Rowan Example')).toBeLessThan(list.indexOf('Avery Sample'));
		expect(words).toMatch(/30 sheets drop \w{3} \w{3} \d+/);
		// The bar, then the late reason in red.
		const rowan = list.slice(list.indexOf('Rowan Example'), list.indexOf('Avery Sample'));
		expect(rowan).toMatch(/<ol class="steps[\s\S]*<\/ol>[\s\S]*<p class="wait late[^"]*">Late: due/);
		// M11: the shift line has the time.
		expect(words).toMatch(/\w{3} \w{3} \d+, 10 am · Fixture Park/);
		expect(list).toMatch(/<ul class="rows paper[^"]*rows3/);
	});

	test('own sheets: the green-edged badge and the green line (M8)', async () => {
		await atThree();
		const list = (await page('/pipeline?stop=3')).slice(0);
		expect(list).toMatch(/<span class="need own[^"]*">\s*<span class="paper-icon[^>]*><\/span>\s*<b[^>]*>20<\/b>/);
		expect(list).toMatch(/<p class="inhand[^"]*">Nobody needs to bring them<\/p>/);
		expect(text(list)).toMatch(/Check in \w{3} \w{3} \d+\./);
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
