import { beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { moveOver } from '../../src/lib/server/app/settings';
import { count } from '../../src/lib/server/app/forms';
import { controls, elements, textOf } from '../helpers/html';
import { eventFor, outcome } from '../helpers/event';
import { testDb } from '../helpers/db';
import { seededGroup, WED_EVENING } from '../helpers/seed';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as updates from '../../src/routes/(app)/updates/+page.server';
import * as book from '../../src/routes/(app)/book/+page.server';
import * as changes from '../../src/routes/(app)/changes/+page.server';
import { actions as personActions } from '../../src/routes/(app)/people/[key]/+page.server';
import * as schedule from '../../src/routes/(app)/schedule/+page.server';
import schedulePage from '../../src/routes/(app)/schedule/+page.svelte';
import updatesPage from '../../src/routes/(app)/updates/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
let memberId: string;

/** A signed-in organizer event whose member is a stored row, as Updates keeps a window per member. */
const load = async (path: string) => {
	const ev = (await eventFor(db, orgId, { path })) as unknown as { locals: { member: { id: string } } };
	ev.locals.member.id = memberId;
	return updates.load(ev as never);
};

const signup = (key: string, row: number, name: string, person: string) =>
	forOrg(db, orgId).insert(schema.signup_answer, {
		source_key: key, source_row: row, tab: 'Signups', person_key: person, name, email: null, phone: null,
		submitted_on: '2025-12-03', came_in_by: 'Signups', answers: []
	});

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(WED_EVENING);
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await moveOver(db, orgId, new Date());
	await db.delete(schema.signup_answer).where(eq(schema.signup_answer.org_id, orgId));
	[{ id: memberId }] = await db.insert(schema.member).values({ org_id: orgId, email: 'o@example.org', role: 'organizer' }).returning();
});

describe('Updates: keys and landmarks', () => {
	test('two sign-ups by the same short name on one day get two keys', async () => {
		await signup('s1', 1, 'Sam Rivera', 'email:sam1@example.org');
		await signup('s2', 2, 'Sam Rowe', 'email:sam2@example.org');
		await signup('s3', 3, 'Sam Rivera', 'email:sam1@example.org');
		const data = (await load('/updates')) as { days: { lines: { key: string; words: string }[] }[] };
		const lines = data.days.flatMap((d) => d.lines).filter((l) => l.key.startsWith('signup:'));
		expect(lines).toHaveLength(3);
		expect(new Set(lines.map((l) => l.key)).size).toBe(3);
		expect(lines.map((l) => l.key).sort()).toEqual(['signup:s1', 'signup:s2', 'signup:s3']);
	});

	const html = async (path = '/updates') => render(updatesPage as never, { props: { data: await load(path), form: null } as never }).body;

	test('every action on the page asks to come back to Updates, and the needs list is one landmark', async () => {
		const body = await html();
		const forms = [...body.matchAll(/<form[^>]*action="([^"]*)"[^>]*>([\s\S]*?)<\/form>/g)].filter((m) => !m[1].startsWith('/changes'));
		expect(forms.length).toBeGreaterThan(1);
		for (const [, action, inner] of forms) expect(inner, action).toMatch(/name="back" value="\/updates"/);
		expect(forms.some(([, a]) => a === '/schedule?/notnow')).toBe(true);
		expect(body.match(/<section[^>]*aria-labelledby="needs-heading"/g)).toHaveLength(1);
		expect(body.match(/aria-label="Needs you"/g)).toBeNull();
	});

	test('"You can undo any change" is said only after the move', async () => {
		expect(await html()).toContain('You can undo any change.');
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		expect(await html()).not.toContain('You can undo any change');
	});
});

describe('Not now and Leave it open honor back', () => {
	const post = (action: 'notnow' | 'leave', form: Record<string, string>) =>
		outcome(async () => schedule.actions[action](await eventFor(db, orgId, { form })));
	const ITEM = 'opened:shift:place:example market:2025-12-04:09:00-12:00';

	test('a local path is honored', async () => {
		expect((await post('notnow', { item: 'x', back: '/updates' })).thrown).toMatchObject({ status: 303, location: '/updates' });
		expect((await post('leave', { item: ITEM, back: '/updates' })).thrown).toMatchObject({ status: 303, location: '/updates' });
	});

	test('no back, an outside address or a protocol-relative one goes to the schedule', async () => {
		for (const back of [undefined, 'https://example.org/', '//example.org/']) {
			const form = { item: 'x', ...(back ? { back } : {}) };
			expect((await post('notnow', form)).thrown, String(back)).toMatchObject({ location: '/schedule' });
			expect((await post('leave', { ...form, item: ITEM })).thrown, String(back)).toMatchObject({ location: '/schedule' });
		}
	});
});

describe('Updates: grouped lists, answers by mode, set aside', () => {
	const html = async (path = '/updates') => render(updatesPage as never, { props: { data: await load(path), form: null } as never }).body;
	const setMode = (mode: 'mirror' | 'synced' | 'moved') => db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
	const pencil = async (n: number) => {
		const [s] = await db.select().from(schema.shift).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.date, '2025-12-04')));
		for (let i = 0; i < n; i++)
			await db.insert(schema.booking).values({ org_id: orgId, source_key: `b:more${i}`, source_row: 800 + i, person_key: `email:more${i}@example.org`, shift_key: s.source_key, state: 'pencilled', source: 'organizer' });
	};
	const needsFormPosts = (body: string) => [...body.matchAll(/<form[^>]*action="(\/book\?\/[a-z]+)"/g)].map((m) => m[1]);
	const answers = async () => {
		await db.update(schema.booking).set({ state: 'pencilled' }).where(eq(schema.booking.org_id, orgId));
	};

	test('one list per kind with counts, one total, and no "1 of N"', async () => {
		const body = await html();
		const data = (await load('/updates')) as { total: number; groups: { kind: string; rows: unknown[]; more: number }[] };
		const h3 = elements(body, 'h3').map((h) => h.text);
		const count = (kind: string) => { const g = data.groups.find((x) => x.kind === kind)!; return g.rows.length + g.more; };
		// The total is every item in every group, not a number the page is trusted to have right.
		const sum = data.groups.reduce((n, g) => n + g.rows.length + g.more, 0);
		expect(sum).toBeGreaterThan(0);
		expect(elements(body, 'h2').map((h) => h.text)).toContain(`Needs you · ${sum}`);
		expect(h3).toContain(`Answers to record · ${count('answers')}`);
		expect(h3).toContain(`Open spots after a cancel · ${count('opened')}`);
		expect(textOf(body)).not.toMatch(/\d+ of \d+/);
		expect(body).not.toContain('Not now');
		expect(body).toContain('Set aside for today');
		const order = ['Answers to record', 'Open spots after a cancel', 'Say who showed up', 'Booked without their link'].map((h) => h3.findIndex((t) => t.startsWith(h))).filter((i) => i >= 0);
		expect(order.length).toBeGreaterThanOrEqual(2);
		expect(order).toEqual([...order].sort((a, b) => a - b));
	});

	test('a group longer than 4 shows 4 rows and "Show n more" with ?all=<kind>', async () => {
		await pencil(6);
		const data = (await load('/updates')) as { groups: { kind: string; rows: unknown[]; more: number }[] };
		const g = data.groups.find((x) => x.kind === 'answers')!;
		expect(g.rows).toHaveLength(4);
		expect(g.more).toBeGreaterThanOrEqual(2);
		const body = await html();
		expect(body).toContain(`<a href="/updates?all=answers">Show ${g.more} more</a>`);
		const all = (await load('/updates?all=answers')) as { groups: { kind: string; rows: unknown[]; more: number }[] };
		const open = all.groups.find((x) => x.kind === 'answers')!;
		expect(open.more).toBe(0);
		expect(open.rows).toHaveLength(g.rows.length + g.more);
		expect(await html('/updates?all=answers')).not.toContain('/updates?all=answers"');
	});

	test('Set aside for today puts the item in a fold with Bring back, and Bring back returns it', async () => {
		await answers();
		const before = (await load('/updates')) as { total: number; groups: { rows: { id: string }[] }[] };
		const id = before.groups[0].rows[0].id;
		const aside = await outcome(async () => schedule.actions.notnow(await eventFor(db, orgId, { form: { item: id, back: '/updates' } })));
		expect(aside.thrown).toMatchObject({ status: 303, location: '/updates' });
		let body = await html();
		expect(elements(body, 'summary').map((e) => e.text)).toContain('Set aside for today · 1');
		const bring = elements(body, 'form').find((f) => controls(f.html).some((c) => c.text.startsWith('Bring back')));
		expect(bring?.attrs.action).toBe('/schedule?/bringback');
		expect(elements(bring!.html, 'input').find((i) => i.attrs.name === 'item')?.attrs.value).toBe(id);
		const back = await outcome(async () => schedule.actions.bringback(await eventFor(db, orgId, { form: { item: id, back: '/updates' } })));
		expect(back.thrown).toMatchObject({ status: 303, location: '/updates' });
		body = await html();
		expect(body).not.toContain('Set aside for today ·');
		expect(body).not.toContain('Bring back');
	});

	test('Bring back is an organizer action in every mode: it only deletes the snooze row', async () => {
		for (const mode of ['mirror', 'synced', 'moved'] as const) {
			await setMode(mode);
			await forOrg(db, orgId).insert(schema.snooze, { item: 'pencil:x', until: new Date('2026-01-01T00:00:00Z') });
			const r = await outcome(async () => schedule.actions.bringback(await eventFor(db, orgId, { form: { item: 'pencil:x' } })));
			expect(r.thrown, mode).toMatchObject({ status: 303 });
			expect(await forOrg(db, orgId).select(schema.snooze)).toEqual([]);
		}
		const none = await outcome(async () => schedule.actions.bringback(await eventFor(db, orgId, { form: {} })));
		expect(none.returned).toMatchObject({ status: 400 });
		const viewer = await outcome(async () => schedule.actions.bringback(await eventFor(db, orgId, { role: 'viewer', form: { item: 'x' } })));
		expect(viewer.thrown?.status).toBe(403);
	});

	test('synced: answer buttons, no Coming, and each answer a row posts is not a 403', async () => {
		await setMode('synced');
		await answers();
		const body = await html();
		expect(body).toContain('>Said yes<');
		expect(body).toContain('>Said no<');
		expect(body).not.toContain('>Coming<');
		expect(needsFormPosts(body)).not.toContain('/book?/confirm');
		// Make one booking a booked, unanswered one: its row offers Can't make it.
		const [b] = await db.select().from(schema.booking).where(eq(schema.booking.org_id, orgId));
		await db.update(schema.booking).set({ state: 'booked' }).where(eq(schema.booking.id, b.id));
		const rows = ((await load('/updates')) as { groups: { rows: { actions: ({ post?: string; fields?: Record<string, string> })[] }[] }[] }).groups.flatMap((g) => g.rows);
		const posts = rows.flatMap((r) => r.actions).filter((a) => a.post?.startsWith('/book?/'));
		expect(posts.length).toBeGreaterThan(0);
		for (const a of posts) {
			const name = a.post!.split('/').pop() as 'yes' | 'no' | 'cancel';
			expect(['yes', 'no', 'cancel'], a.post).toContain(name);
			const r = await outcome(async () => book.actions[name](await eventFor(db, orgId, { form: { ...a.fields!, back: '/updates' } })));
			expect(r.thrown, a.post).toMatchObject({ status: 303, location: '/updates' });
		}
	});

	test('moved: Coming and Can\'t make it show on an unanswered booking', async () => {
		// Past 9 pm the evening before, a booked person who has not answered needs you.
		vi.setSystemTime(new Date('2025-12-04T02:30:00Z'));
		await db.update(schema.booking).set({ state: 'booked' }).where(eq(schema.booking.org_id, orgId));
		const body = await html();
		expect(body).toContain('>Coming<');
		expect(body).toContain("Can't make it<");
	});

	test('mirror: no answer buttons, the words end with the workbook line, details stay in the menu', async () => {
		await setMode('mirror');
		await answers();
		const body = await html();
		expect(needsFormPosts(body)).toEqual([]);
		expect(body).not.toContain('>Said yes<');
		expect(body).toContain('Change it in the workbook.');
		expect(body).toMatch(/<a [^>]*href="\/people\/[^"]*"[^>]*>(<!---->)?See Avery(&#39;|')s details/);
	});

	test('the schedule card says Set aside for today too', async () => {
		await answers();
		const data = await schedule.load(await eventFor(db, orgId, { path: '/schedule' }));
		const body = render(schedulePage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain('Set aside for today');
		expect(body).not.toContain('Not now');
	});
});

describe('count', () => {
	test('finite, never below zero, rounded; blank and non-numbers are null', () => {
		expect(count('12')).toBe(12);
		expect(count(' 11.6 ')).toBe(12);
		expect(count('-4')).toBe(0);
		expect(count('')).toBeNull();
		expect(count(null)).toBeNull();
		expect(count('Infinity')).toBeNull();
		expect(count('-Infinity')).toBeNull();
		expect(count('NaN')).toBeNull();
		expect(count('abc')).toBeNull();
	});
});

describe('the day view', () => {
	test('a pencilled person\'s said yes and said no forms return to the day being viewed', async () => {
		await db.update(schema.booking).set({ state: 'pencilled' }).where(eq(schema.booking.org_id, orgId));
		const data = await schedule.load(await eventFor(db, orgId, { path: '/schedule?day=2025-12-04' }));
		const body = render(schedulePage as never, { props: { data, form: null } as never }).body;
		const forms = [...body.matchAll(/<form[^>]*action="\/book\?\/(yes|no)"[^>]*>([\s\S]*?)<\/form>/g)];
		// The needs card above the day has its own yes form, which comes back to the schedule.
		const backed = forms.filter(([, , inner]) => /name="back" value="\/schedule\?day=2025-12-04"/.test(inner)).map(([, which]) => which);
		expect(backed).toEqual(expect.arrayContaining(['yes', 'no']));
	});
});

describe('getting signatures back on Updates (8.4, 9, C5)', () => {
	// Today is Wednesday, December 3. Saturday's shift at Sample Farmers Market ended four days ago.
	const PLACE = 'app:place-sfm';
	const SAT = 'app:shift-sat';
	const FINLEY = 'email:finley@example.org';
	const AVERY = 'email:avery.sample@example.org';
	const q = encodeURIComponent;
	type Data = { groups: { kind: string; heading: string; rows: { id: string; words: string; actions: { label: string; href?: string }[] }[] }[] };
	const needs = async () => ((await load('/updates')) as Data).groups.flatMap((g) => g.rows);
	const scoped = () => forOrg(db, orgId);

	async function saturday(petitionOn = true) {
		await db.update(schema.org).set({ petition_on: petitionOn }).where(eq(schema.org.id, orgId));
		await scoped().insert(schema.place, { source_key: PLACE, source_row: 0, name: 'Sample Farmers Market' });
		await scoped().insert(schema.shift, { source_key: SAT, source_row: 0, place_key: PLACE, date: '2025-11-29', start_time: '10:00', end_time: '12:00', spots: 4 });
		for (const [key, name] of [[FINLEY, 'Finley Mock'], [AVERY, 'Avery Sample']])
			await scoped().insert(schema.person, { source_key: key, source_row: 0, name, phone: '202-555-0111', home_address: '12 Sample St NE' });
	}
	const book = (person: string, key: string) => scoped().insert(schema.booking, { source_key: key, source_row: 0, person_key: person, shift_key: SAT, state: 'confirmed' });
	const report = (person: string, key: string, r: Partial<typeof schema.shift_report.$inferInsert>) =>
		scoped().insert(schema.shift_report, { booking_key: key, person_key: person, shift_key: SAT, went: 'yes', answered_by: `volunteer:${person}`, finished_at: new Date('2025-11-29T20:00:00Z'), ...r });
	const out = (person: string, sheets: number, date = '2025-11-10') =>
		scoped().insert(schema.handoff, { source_key: `h:${person}:${date}`, source_row: 0, person_key: person, date, what_happened: 'Blank sheets delivered', sheets });

	test('report-missing replaces after for a shift whose bookings can report', async () => {
		await saturday(false);
		await book(FINLEY, 'b:finley');
		const rows = await needs();
		expect(rows.some((r) => r.id === `after:${SAT}`)).toBe(false);
		const item = rows.find((r) => r.id === 'report-missing:b:finley')!;
		expect(item.words).toBe('No report from Finley for Saturday at Sample Farmers Market.');
		expect(item.actions).toEqual([
			{ label: 'Write the ask', href: `/messages?only=${q('report:b:finley')}&from=${q('/updates')}` },
			{ label: "Enter Finley's report", href: `/people/${q(FINLEY)}/report?booking=${q('b:finley')}&from=${q('/updates')}` }
		]);
		const data = (await load('/updates')) as Data;
		const kinds = data.groups.map((g) => g.kind);
		expect(data.groups.find((g) => g.kind === 'reports')?.heading).toBe('Signature collection reports to chase · 1');
		expect(kinds.indexOf('reports')).toBeLessThan(kinds.indexOf('after') < 0 ? Infinity : kinds.indexOf('after'));
		// A report in: no item, and no after item either while the after-record is done.
		await report(FINLEY, 'b:finley', { went: 'no' });
		await scoped().update(schema.booking, { after_done: true, attendance: 'no-show' }, eq(schema.booking.source_key, 'b:finley'));
		expect((await needs()).some((r) => r.id.startsWith('report-missing:'))).toBe(false);
		// Synced asks too; mirror cannot ask for a report.
		await scoped().delete(schema.shift_report, eq(schema.shift_report.booking_key, 'b:finley'));
		await scoped().update(schema.booking, { after_done: false, attendance: null }, eq(schema.booking.source_key, 'b:finley'));
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		expect((await needs()).some((r) => r.id === 'report-missing:b:finley')).toBe(true);
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		expect((await needs()).some((r) => r.id.startsWith('report-missing:'))).toBe(false);
	});

	test('pickup-unplanned and return-unsure replace petition-held for a person with a report', async () => {
		await saturday();
		await out(FINLEY, 40);
		await out(AVERY, 20);
		expect((await needs()).some((r) => r.id.startsWith('petition-held'))).toBe(true);
		await book(FINLEY, 'b:finley');
		await book(AVERY, 'b:avery');
		await scoped().update(schema.booking, { with_circulator: 34, signatures: 34 }, eq(schema.booking.source_key, 'b:finley'));
		await scoped().update(schema.booking, { with_circulator: 12, signatures: 12 }, eq(schema.booking.source_key, 'b:avery'));
		await report(FINLEY, 'b:finley', { signatures: 34, return_how: 'pickup', return_where: '12 Sample St NE', return_when: 'after 5 pm' });
		await report(AVERY, 'b:avery', { signatures: 12, return_how: 'unsure' });
		const rows = await needs();
		expect(rows.some((r) => r.id.startsWith('petition-held'))).toBe(false);
		const pickup = rows.find((r) => r.id === 'pickup-unplanned:b:finley')!;
		expect(pickup.words).toBe('Pick up 34 signatures from Finley at 12 Sample St NE, after 5 pm.');
		expect(pickup.actions[0]).toEqual({ label: 'Plan the pickup', href: `/petition/plan?kind=pickup&person=${q(FINLEY)}` });
		const unsure = rows.find((r) => r.id === 'return-unsure:b:avery')!;
		expect(unsure.words).toBe('Avery has 12 signatures and no way back for them yet.');
		expect(unsure.actions).toEqual([{ label: 'Call or text Avery', href: `/people/${q(AVERY)}` }]);
		const data = (await load('/updates')) as Data;
		expect(data.groups.find((g) => g.kind === 'collect')?.heading).toBe('Signatures to collect · 2');
		// A runner on the pickup plans it: the item goes.
		await scoped().insert(schema.sheet_run, { kind: 'pickup', person_key: FINLEY, runner: 'Alex Sample', date: '2025-12-04' });
		expect((await needs()).some((r) => r.id === 'pickup-unplanned:b:finley')).toBe(false);
	});

	test('blank-back replaces petition-held for a person whose report has no signatures (G20)', async () => {
		await saturday();
		await db.update(schema.org).set({ drop_spots: [{ name: 'office front desk', taker: null }] }).where(eq(schema.org.id, orgId));
		// Held past the overdue days, so petition-held is up.
		await out(FINLEY, 40, '2025-11-10');
		expect((await needs()).some((r) => r.id.startsWith(`petition-held:${FINLEY}:`))).toBe(true);
		await book(FINLEY, 'b:finley');
		await report(FINLEY, 'b:finley', { signatures: 0, return_how: 'dropoff', return_where: 'office front desk' });
		const rows = await needs();
		expect(rows.some((r) => r.id === 'blank-back:b:finley')).toBe(true);
		expect(rows.some((r) => r.id.startsWith(`petition-held:${FINLEY}:`))).toBe(false);
	});

	test('blank-back and blank-mismatch carry the spec words', async () => {
		await saturday();
		await db.update(schema.org).set({ drop_spots: [{ name: 'office front desk', taker: null }] }).where(eq(schema.org.id, orgId));
		await out(FINLEY, 40, '2025-11-27');
		await out(AVERY, 30, '2025-11-27');
		await book(FINLEY, 'b:finley');
		await book(AVERY, 'b:avery');
		await report(FINLEY, 'b:finley', { signatures: 0, return_how: 'dropoff', return_where: 'office front desk' });
		await report(AVERY, 'b:avery', { went: 'no', return_how: 'none' });
		const rows = await needs();
		const back = rows.find((r) => r.id === 'blank-back:b:finley')!;
		expect(back.words).toBe('Blank sheets to bring back: Finley has 40 and will drop them at the office front desk.');
		expect(back.actions.map((a) => a.label)).toEqual(['Got them', 'Call or text Finley']);
		// A drop-off presets "left at a drop spot"; a pickup leaves the kind to the organizer.
		expect(back.actions[0]).toEqual({ label: 'Got them', href: `/petition/handoff?person=${q(FINLEY)}&kind=left-at-drop-spot&sheets=40` });
		await scoped().update(schema.shift_report, { return_how: 'pickup', return_where: '12 Sample St NE' }, eq(schema.shift_report.booking_key, 'b:finley'));
		expect((await needs()).find((r) => r.id === 'blank-back:b:finley')!.actions[0]).toEqual({ label: 'Got them', href: `/petition/handoff?person=${q(FINLEY)}&sheets=40` });
		await scoped().update(schema.shift_report, { return_how: 'dropoff', return_where: 'office front desk' }, eq(schema.shift_report.booking_key, 'b:finley'));
		const mismatch = rows.find((r) => r.id === `blank-mismatch:${AVERY}`)!;
		expect(mismatch.words).toBe('Avery says they have no sheets. The record shows 30 out since Nov 27.');
		expect(mismatch.actions).toEqual([{ label: "See Avery's details", href: `/people/${q(AVERY)}` }]);
		// Keeping them is custody, not a return: neither item.
		await scoped().update(schema.shift_report, { return_how: 'keep', return_where: null }, eq(schema.shift_report.booking_key, 'b:finley'));
		expect((await needs()).some((r) => r.id === 'blank-back:b:finley')).toBe(false);
		// Sheets back on the record end the return.
		await scoped().update(schema.shift_report, { return_how: 'dropoff', return_where: 'office front desk' }, eq(schema.shift_report.booking_key, 'b:finley'));
		await scoped().insert(schema.handoff, { source_key: 'h:back', source_row: 0, person_key: FINLEY, date: '2025-12-01', what_happened: 'Sheets left at a drop spot', sheets: 40 });
		expect((await needs()).some((r) => r.id === 'blank-back:b:finley')).toBe(false);
	});

	test('a keeper sees Sheets coming to you with Got them from Alex; another member does not', async () => {
		await saturday();
		const [keeper] = await db.insert(schema.member).values({ org_id: orgId, email: 'dana@example.org', role: 'organizer', name: 'Dana Organizer' }).returning();
		await db.update(schema.org).set({ drop_spots: [{ name: 'Office front desk', taker: 'dana@example.org' }] }).where(eq(schema.org.id, orgId));
		await book(FINLEY, 'b:finley');
		await scoped().update(schema.booking, { with_circulator: 34, signatures: 34 }, eq(schema.booking.source_key, 'b:finley'));
		await report(FINLEY, 'b:finley', { signatures: 34, return_how: 'pickup', return_where: '12 Sample St NE' });
		await scoped().insert(schema.sheet_run, { kind: 'pickup', person_key: FINLEY, runner: 'Alex Sample', date: '2025-12-01', done_at: new Date('2025-12-01T18:00:00Z') });
		const as = async (memberId: string, email: string) => {
			const ev = (await eventFor(db, orgId, { path: '/updates' })) as unknown as { locals: { member: { id: string; email: string } } };
			ev.locals.member.id = memberId;
			ev.locals.member.email = email;
			return (await updates.load(ev as never)) as Data;
		};
		const mine = await as(keeper.id, 'dana@example.org');
		const coming = mine.groups.find((g) => g.kind === 'coming')!;
		expect(coming.heading).toBe('Sheets coming to you · 1');
		expect(coming.rows[0].words).toBe('Alex is bringing 34 signatures from Finley.');
		expect(coming.rows[0].actions.map((a) => a.label)).toEqual(['Got them from Alex']);
		// The pickup is no longer unplanned: it is with Alex.
		expect(mine.groups.flatMap((g) => g.rows).some((r) => r.id === 'pickup-unplanned:b:finley')).toBe(false);
		const other = await as(memberId, 'o@example.org');
		expect(other.groups.some((g) => g.kind === 'coming')).toBe(false);
	});
});

describe('Updates: the Sheet log keys (W5, W11, W12)', () => {
	const setMode = (mode: 'mirror' | 'synced' | 'moved') => db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
	const html = async () => render(updatesPage as never, { props: { data: await load('/updates'), form: null } as never }).body;
	const stackRow = async (id: string) => (await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.id, id)))[0];

	/** A cancelled booking whose plan is still on a stack that holds a made-up Sheet log row. */
	async function cancelledOnLog() {
		const [b] = await forOrg(db, orgId).select(schema.booking);
		await forOrg(db, orgId).update(schema.booking, { state: 'cancelled' }, eq(schema.booking.source_key, b.source_key));
		const [s] = await forOrg(db, orgId).insert(schema.sheet_stack, { person_key: b.person_key, sheet_log_id: 'S9001', sheets: 40, opened_at: new Date() });
		const [p] = await forOrg(db, orgId).insert(schema.sheet_plan, {
			booking_key: b.source_key, person_key: b.person_key, shift_key: b.shift_key, has: 'dropoff', sheets: 40,
			answered_at: new Date(), answered_by: 'o@example.org', stack_id: s.id
		});
		return { booking: b.source_key, plan: p.id, stack: s.id };
	}

	test('Link again is a row of its own group, posts to Updates and comes back with Undo', async () => {
		await setMode('synced');
		const [person] = await forOrg(db, orgId).select(schema.person);
		const [s] = await forOrg(db, orgId).insert(schema.sheet_stack, { person_key: person.source_key, sheets: 40, opened_at: new Date(), unlinked_at: new Date() });
		const data = (await load('/updates')) as { groups: { kind: string; heading: string; rows: { id: string }[] }[] };
		const group = data.groups.find((g) => g.kind === 'sheetlog');
		expect(group?.heading).toBe('The Sheet log · 1');
		expect(group?.rows.map((r) => r.id)).toEqual([`stack-changed:${s.id}`]);
		const body = await html();
		expect(body).toContain('action="/updates?/linkagain"');
		const ev = await eventFor(db, orgId, { form: { stack: s.id, back: '/updates' } });
		const r = await outcome(async () => updates.actions.linkagain(ev));
		expect(r.thrown).toMatchObject({ status: 303, location: '/updates' });
		expect((await stackRow(s.id)).unlinked_at).toBeNull();
		const said = JSON.parse((ev as unknown as { cookies: { get: (k: string) => string } }).cookies.get('vhq_flash'));
		expect(said.words).toMatch(/^Linked .+'s stack on the Sheet log again\.$/);
		expect(said.undo).toBeTruthy();
		// Pressed again, or posted with no stack, it is refused with words.
		const again = await outcome(async () => updates.actions.linkagain(await eventFor(db, orgId, { form: { stack: s.id } })));
		expect(again.returned).toMatchObject({ status: 400, data: { error: 'That stack is linked already.' } });
		const none = await outcome(async () => updates.actions.linkagain(await eventFor(db, orgId, { form: { stack: 'not-a-stack' } })));
		expect(none.returned).toMatchObject({ status: 400 });
	});

	test('Clear the app\'s cells and Keep it take the plan off the stack, and /changes Undo puts it back', async () => {
		await setMode('synced');
		const c = await cancelledOnLog();
		const body = await html();
		expect(body).toContain('action="/updates?/clearcells"');
		expect(body).toContain('action="/updates?/keepstack"');
		const ev = await eventFor(db, orgId, { form: { booking: c.booking, back: '/updates' } });
		expect((await outcome(async () => updates.actions.clearcells(ev))).thrown).toMatchObject({ status: 303, location: '/updates' });
		let [p] = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.id, c.plan));
		expect(p.stack_id).toBeNull();
		const said = JSON.parse((ev as unknown as { cookies: { get: (k: string) => string } }).cookies.get('vhq_flash'));
		const undone = await outcome(async () => changes.actions.undo(await eventFor(db, orgId, { form: { change: said.undo } })));
		expect(undone.thrown).toMatchObject({ status: 303 });
		[p] = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.id, c.plan));
		expect(p.stack_id).toBe(c.stack);
		expect((await outcome(async () => updates.actions.keepstack(await eventFor(db, orgId, { form: { booking: c.booking } })))).thrown).toMatchObject({ status: 303 });
		[p] = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.id, c.plan));
		expect(p.stack_id).toBeNull();
	});

	test('A plan for the shift day is no alarm; a later day is, until the shift is past (I1)', async () => {
		await setMode('synced');
		const [b] = await forOrg(db, orgId).select(schema.booking);
		const [s] = await forOrg(db, orgId).insert(schema.sheet_stack, { person_key: b.person_key, sheet_log_id: 'S9002', sheets: 30, opened_at: new Date() });
		const [p] = await forOrg(db, orgId).insert(schema.sheet_plan, {
			booking_key: b.source_key, person_key: b.person_key, shift_key: b.shift_key, has: 'pickup', sheets: 30,
			answered_at: new Date(), answered_by: 'o@example.org', stack_id: s.id
		});
		const ahead = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
		const dayAfter = new Date(Date.now() + 11 * 86_400_000).toISOString().slice(0, 10);
		const setShift = (date: string) => forOrg(db, orgId).update(schema.shift, { date }, eq(schema.shift.source_key, b.shift_key));
		const setDay = (giver_day: string) => forOrg(db, orgId).update(schema.sheet_plan, { giver_day }, eq(schema.sheet_plan.id, p.id));
		const listed = async () => {
			const data = (await load('/updates')) as { groups: { kind: string; rows: { id: string }[] }[] };
			return data.groups.flatMap((g) => g.rows).some((r) => r.id === `stack-cancelled:${b.source_key}`);
		};
		await setShift(ahead);
		await setDay(ahead);
		expect(await listed()).toBe(false);
		await setDay(dayAfter);
		expect(await listed()).toBe(true);
		await setShift('2025-01-04');
		await setDay('2025-01-05');
		expect(await listed()).toBe(false);
	});

	test('Link again on the person page links each dropped stack and comes back to the person', async () => {
		await setMode('synced');
		const [person] = await forOrg(db, orgId).select(schema.person);
		const key = person.source_key;
		const insert = async () =>
			(await forOrg(db, orgId).insert(schema.sheet_stack, { person_key: key, sheets: 40, opened_at: new Date(), unlinked_at: new Date() }))[0].id;
		const one = await insert();
		let ev = await eventFor(db, orgId, { params: { key }, form: {} });
		let r = await outcome(async () => personActions.linkagain(ev));
		expect(r.thrown).toMatchObject({ status: 303, location: `/people/${encodeURIComponent(key)}` });
		expect((await stackRow(one)).unlinked_at).toBeNull();
		let said = JSON.parse((ev as unknown as { cookies: { get: (k: string) => string } }).cookies.get('vhq_flash'));
		expect(said.words).toMatch(/^Linked .+'s stack on the Sheet log again\.$/);
		expect(said.undo).toBeTruthy();
		// Two dropped stacks: each is linked again, and the note counts them.
		const a = await insert();
		const b = await insert();
		ev = await eventFor(db, orgId, { params: { key }, form: {} });
		r = await outcome(async () => personActions.linkagain(ev));
		expect(r.thrown).toMatchObject({ status: 303 });
		expect((await stackRow(a)).unlinked_at).toBeNull();
		expect((await stackRow(b)).unlinked_at).toBeNull();
		said = JSON.parse((ev as unknown as { cookies: { get: (k: string) => string } }).cookies.get('vhq_flash'));
		expect(said.words).toBe('Linked 2 stacks on the Sheet log again.');
		// Nothing left to link, or a group that is not synced.
		const none = await outcome(async () => personActions.linkagain(await eventFor(db, orgId, { params: { key }, form: {} })));
		expect(none.returned).toMatchObject({ status: 400 });
		await setMode('moved');
		const moved = await outcome(async () => personActions.linkagain(await eventFor(db, orgId, { params: { key }, form: {} })));
		expect(moved.thrown?.status).toBe(403);
	});

	test('the Sheet log keys are for a synced group only', async () => {
		for (const mode of ['moved', 'mirror'] as const) {
			await setMode(mode);
			for (const key of ['linkagain', 'clearcells', 'keepstack'] as const) {
				const r = await outcome(async () => updates.actions[key](await eventFor(db, orgId, { form: { stack: 'x', booking: 'x' } })));
				expect(r.thrown?.status, `${mode} ${key}`).toBe(403);
			}
		}
		const viewer = await outcome(async () => updates.actions.linkagain(await eventFor(db, orgId, { role: 'viewer', form: { stack: 'x' } })));
		expect(viewer.thrown?.status).toBe(403);
	});
});
