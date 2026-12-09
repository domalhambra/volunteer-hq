import { beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, outcome } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as call from '../../src/routes/(app)/people/call/+page.server';
import callPage from '../../src/routes/(app)/people/call/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const AVERY = 'email:avery@example.org';
const DEVON = 'email:devon@example.org';
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-04T14:00:00Z'));
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await db.update(schema.booking).set({ state: 'cancelled' }).where(eq(schema.booking.person_key, AVERY));
	await db.update(schema.person).set({ phone: null, email: null }).where(eq(schema.person.source_key, DEVON));
	return () => vi.useRealTimers();
});

const page = async () => {
	const data = await call.load(await eventFor(db, orgId, { path: '/people/call' }));
	return text(render(callPage as never, { props: { data, form: null } as never }).body);
};

describe('Who to call', () => {
	test('the best call leads, with its spot, its marks and how to reach them', async () => {
		const body = await page();
		expect(body).toContain('Said they are free that day');
		expect(body).toMatch(/Avery Example.*✓ ★ Thu, Dec 4, 9 am to noon, Example Market/);
		expect(body).toContain('Call');
		expect(body).toContain('1 more spot fits');
	});

	test('missing contact details are written in red words, never left blank', async () => {
		const body = await page();
		expect(body).toMatch(/Devon Testwell.*Phone missing.*Email missing/);
		expect(body).toContain('Ask their usual days on the call, or they set them on their Volunteer Scheduling Page');
		expect(body).not.toContain('Ask which days they are free');
	});

	test('before the move it says where to log a call; no change forms', async () => {
		const body = await page();
		expect(body).toContain('type the Status, Last contact and Next step on the People tab');
		expect(body).not.toContain('Left a message');
	});

	test('in a synced group the call log shows and says the workbook keeps Status and Last contact', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const body = await page();
		expect(body).toContain('Left a message');
		expect(body).toContain('The calls you log stay in the app.');
		const r = await outcome(async () => call.actions.contact(await eventFor(db, orgId, { form: { person: AVERY, kind: 'talked' } })));
		expect(r.thrown).toMatchObject({ status: 303 });
		expect(await db.select().from(schema.contact)).toHaveLength(1);
	});

	test('a viewer cannot open it', async () => {
		await expect(call.load(await eventFor(db, orgId, { path: '/people/call', role: 'viewer' }))).rejects.toMatchObject({ status: 403 });
	});
});
