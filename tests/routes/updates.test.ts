import { beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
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
