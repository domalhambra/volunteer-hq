import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { whoFits } from '../../src/lib/server/app/refill';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as refill from '../../src/routes/(app)/refill/+page.server';
import refillPage from '../../src/routes/(app)/refill/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const AVERY = 'email:avery@example.org';
// Thursday, December 4, 5:20 pm in New York.
const CANCELLED_AT = new Date('2025-12-04T22:20:00Z');
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

const cancel = async (notes: string | null, at: Date | null = CANCELLED_AT) =>
	db
		.update(schema.booking)
		.set({ state: 'cancelled', answered_at: at, notes })
		.where(and(eq(schema.booking.person_key, AVERY), eq(schema.booking.shift_key, PLAZA_FRI)));

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	// Friday, December 5, 9 am in New York.
	vi.setSystemTime(new Date('2025-12-05T14:00:00Z'));
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
});

afterEach(() => vi.useRealTimers());

describe('who cancelled, when, and why', () => {
	test('opened: the latest cancelled booking on the shift', async () => {
		await cancel('sick');
		const found = await whoFits(db, orgId, PLAZA_FRI);
		expect(found?.opened).toEqual({ who: 'Avery E.', when: CANCELLED_AT, why: 'sick' });
	});

	test('an empty note is no reason', async () => {
		await cancel('  ');
		expect((await whoFits(db, orgId, PLAZA_FRI))?.opened?.why).toBeNull();
	});

	test('no cancelled booking: opened is null', async () => {
		expect((await whoFits(db, orgId, PLAZA_FRI))?.opened).toBeNull();
	});

	test('the page leads with the sentence', async () => {
		await cancel('sick');
		const data = await refill.load(await eventFor(db, orgId, { path: `/refill?shift=${encodeURIComponent(PLAZA_FRI)}` }));
		expect((data as { opened: string | null }).opened).toBe('Avery E. cancelled yesterday at 5:20 pm: sick.');
		const t = text(render(refillPage as never, { props: { data, form: null } as never }).body);
		expect(t).toContain('Avery E. cancelled yesterday at 5:20 pm: sick.');
		expect(t.indexOf('Avery E. cancelled')).toBeLessThan(t.indexOf('People who fit'));
	});

	test('with no reason the sentence ends at the time', async () => {
		await cancel(null);
		const data = (await refill.load(await eventFor(db, orgId, { path: `/refill?shift=${encodeURIComponent(PLAZA_FRI)}` }))) as { opened: string | null };
		expect(data.opened).toBe('Avery E. cancelled yesterday at 5:20 pm.');
	});
});

describe('usual days', () => {
	test('"Every day" on People fits a Friday spot, as on the Home tab', async () => {
		await db.update(schema.person).set({ usual_days: 'Every day' }).where(eq(schema.person.source_key, AVERY));
		const found = await whoFits(db, orgId, PLAZA_FRI);
		expect(found?.fits.find((f) => f.key === AVERY)?.reasons).toContain('Usually does Every day');
	});
});
