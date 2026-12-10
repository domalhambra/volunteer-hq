import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, outcome } from '../helpers/event';
import { placeFrom } from '../../src/lib/server/app/forms';
import PlaceForm from '../../src/lib/components/PlaceForm.svelte';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as newPlace from '../../src/routes/(app)/places/new/+page.server';
import * as place from '../../src/routes/(app)/places/[key]/+page.server';

// Made-up places only. The place form: Part of town saves the Quadrant, Ward saves the Area (2026-12-09).
type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const placeNamed = async (name: string) => (await db.select().from(schema.place).where(and(eq(schema.place.org_id, orgId), eq(schema.place.name, name))))[0];
const weekly = { often: 'weekly', day: '2', start: '09:00', end: '10:00', spots: '2' };

describe('the place form: Ward and Part of town', () => {
	test('reads the ward and the part of town as two fields', () => {
		const form = new FormData();
		form.set('name', 'Sample Corner');
		form.set('quadrant', 'Northeast');
		form.set('ward', 'Ward 5');
		expect(placeFrom(form)).toMatchObject({ quadrant: 'Northeast', ward: 'Ward 5' });
		form.set('ward', '');
		expect(placeFrom(form)).toMatchObject({ ward: null });
		form.set('ward', 'Ward 9');
		expect(placeFrom(form)).toMatchObject({ ward: null });
	});

	test('shows Ward 1 to Ward 8 and a none choice, with the saved ward and part of town checked', () => {
		const { body } = render(PlaceForm, { props: { submit: 'Save', changing: true, values: { name: 'Sample Corner', quadrant: 'Southeast', ward: 'Ward 7' } } });
		const wards = [...body.matchAll(/name="ward" value="([^"]*)"/g)].map((m) => m[1]);
		expect(wards).toEqual(['Ward 1', 'Ward 2', 'Ward 3', 'Ward 4', 'Ward 5', 'Ward 6', 'Ward 7', 'Ward 8', '']);
		expect(body).toMatch(/name="ward" value="Ward 7" checked/);
		expect(body).toMatch(/name="quadrant" value="Southeast" checked/);
		expect(body).not.toMatch(/name="area"/);
		const blank = render(PlaceForm, { props: { submit: 'Add' } }).body;
		expect(blank).toMatch(/name="ward" value="" checked/);
	});

	test('adding a place saves the ward to the Area and the part of town to the Quadrant', async () => {
		const r = await outcome(async () => newPlace.actions.default(await eventFor(db, orgId, { form: { name: 'Sample Corner', quadrant: 'Northeast', ward: 'Ward 5', ...weekly } })));
		expect(r.thrown?.status).toBe(303);
		expect(await placeNamed('Sample Corner')).toMatchObject({ area: 'Ward 5', quadrant: 'Northeast' });
	});

	test('changing a place saves a new ward, keeps the part of town, and the page shows both', async () => {
		const change = (form: Record<string, string>) =>
			outcome(async () => place.actions.change(await eventFor(db, orgId, { params: { key: 'place:test plaza' }, form: { name: 'Test Plaza', ...weekly, ...form } })));
		expect((await change({ quadrant: 'Northeast', ward: 'Ward 6' })).thrown?.status).toBe(303);
		expect(await placeNamed('Test Plaza')).toMatchObject({ area: 'Ward 6', quadrant: 'Northeast' });
		const loaded = (await place.load(await eventFor(db, orgId, { params: { key: 'place:test plaza' } }))) as { values: { ward: string | null; quadrant: string | null } };
		expect(loaded.values).toMatchObject({ ward: 'Ward 6', quadrant: 'Northeast' });
		// No ward chosen clears the ward.
		await change({ quadrant: 'Northeast', ward: '' });
		expect(await placeNamed('Test Plaza')).toMatchObject({ area: null, quadrant: 'Northeast' });
	});

	test('no ward chosen keeps an older Area that names no ward', async () => {
		await db.update(schema.place).set({ area: 'Plaza district' }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.name, 'Test Plaza')));
		await outcome(async () => place.actions.change(await eventFor(db, orgId, { params: { key: 'place:test plaza' }, form: { name: 'Test Plaza', ...weekly, ward: '' } })));
		expect(await placeNamed('Test Plaza')).toMatchObject({ area: 'Plaza district' });
	});
});
