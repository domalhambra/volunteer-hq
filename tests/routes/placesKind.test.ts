import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/'), state: {} } }));

import * as places from '../../src/routes/(app)/places/+page.server';
import PlacesPage from '../../src/routes/(app)/places/+page.svelte';

// Made-up places only: the made-up workbook plus one made-up event.
type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await db.insert(schema.event).values({ org_id: orgId, source_key: 'event:sample fair', source_row: 950, event: 'Sample Winter Fair', date: '2025-12-12', bookable: true, private: false });
});

const load = async (path: string) => (await places.load((await eventFor(db, orgId, { path })) as never)) as {
	places: { kind: string; name: string }[];
	kind: string;
	counts: Record<string, number>;
};
const html = async (path: string) => render(PlacesPage as never, { props: { data: await load(path), form: null } as never }).body;

describe('the Places kind filter', () => {
	test('all is the default and lists both kinds', async () => {
		const d = await load('/places');
		expect(d.kind).toBe('all');
		expect(d.places.some((p) => p.kind === 'event')).toBe(true);
		expect(d.places.some((p) => p.kind === 'place')).toBe(true);
		expect(d.counts.all).toBe(d.counts.places + d.counts.events);
	});

	test('events shows only one-time events', async () => {
		const d = await load('/places?kind=events');
		expect(d.places.map((p) => p.name)).toContain('Sample Winter Fair');
		expect(d.places.every((p) => p.kind === 'event')).toBe(true);
		expect(d.places.length).toBe(d.counts.events);
	});

	test('places shows only regular places', async () => {
		const d = await load('/places?kind=places');
		expect(d.places.length).toBeGreaterThan(0);
		expect(d.places.every((p) => p.kind === 'place')).toBe(true);
	});

	test('an unknown kind falls back to all', async () => {
		expect((await load('/places?kind=nope')).kind).toBe('all');
	});

	test('the page draws the three tabs and keeps the kind when searching', async () => {
		const page = await html('/places?kind=events');
		expect(page).toContain('One-time events');
		expect(page).toContain('Regular places');
		expect(page).toMatch(/name="kind" value="events"/);
	});

	test('a search with no match in this kind says so', async () => {
		const page = await html('/places?kind=events&q=zzz');
		expect(page).toContain('No one-time events match');
	});
});
