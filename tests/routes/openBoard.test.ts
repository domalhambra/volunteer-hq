import { beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as open from '../../src/routes/(app)/schedule/open/+page.server';
import openPage from '../../src/routes/(app)/schedule/open/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-04T14:00:00Z'));
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await db.update(schema.booking).set({ state: 'cancelled' }).where(eq(schema.booking.person_key, 'email:avery@example.org'));
	return () => vi.useRealTimers();
});

describe('the open spots board', () => {
	test('a grid of places by day, priority first, each spot saying who could go in words', async () => {
		await db.update(schema.shift).set({ priority: true }).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.place_key, 'place:example market')));
		const data = await open.load(await eventFor(db, orgId, { path: '/schedule/open' }));
		const body = text(render(openPage as never, { props: { data, form: null } as never }).body);
		expect(body).toContain('Open spots, the next 14 days');
		expect(body).toMatch(/★ Example Market/);
		expect(body).toMatch(/open .*1 ✓/);
		expect(body).toContain('nobody free');
		expect(body).toContain('Tap a spot to see who fits');
	});

	test('shows ★ for Shifts Priority and ◆ for Places Priority', async () => {
		await db.update(schema.shift).set({ priority: true }).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.place_key, 'place:test plaza')));
		await db.update(schema.place).set({ priority: true }).where(eq(schema.place.source_key, 'place:example market'));
		const data = await open.load(await eventFor(db, orgId, { path: '/schedule/open' }));
		const body = text(render(openPage as never, { props: { data, form: null } as never }).body);
		expect(body).toContain('★ Test Plaza');
		expect(body).toContain('◆ Example Market');
	});
});
