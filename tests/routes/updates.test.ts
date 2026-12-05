import { beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { moveOver } from '../../src/lib/server/app/settings';
import { count } from '../../src/lib/server/app/forms';
import { eventFor, outcome } from '../helpers/event';
import { testDb } from '../helpers/db';
import { seededGroup, WED_EVENING } from '../helpers/seed';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as updates from '../../src/routes/(app)/updates/+page.server';
import * as book from '../../src/routes/(app)/book/+page.server';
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
		expect(body).toMatch(/<h2 id="needs-heading">Needs you · \d+<\/h2>/);
		expect(body).toMatch(/<h3>Answers to record · \d+<\/h3>/);
		expect(body).toMatch(/<h3>Open spots after a cancel · \d+<\/h3>/);
		expect(body).not.toMatch(/\d+ of \d+/);
		expect(body).not.toContain('Not now');
		expect(body).toContain('Set aside for today');
		const order = ['Answers to record', 'Open spots after a cancel', 'Say who showed up', 'Booked without their link'].map((h) => body.indexOf(`<h3>${h}`)).filter((i) => i >= 0);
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
		expect(body).toMatch(/<summary>Set aside for today · 1<\/summary>/);
		expect(body).toContain('action="/schedule?/bringback"');
		expect(body).toContain('Bring back');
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
