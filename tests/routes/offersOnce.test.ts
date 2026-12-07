import { beforeEach, describe, expect, test, vi } from 'vitest';
import { testDb } from '../helpers/db';
import { seededGroup, WED_EVENING } from '../helpers/seed';
import { eventFor } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
// `offers` is counted, and can be made to fail, while it still does its real work.
vi.mock('../../src/lib/server/app/outbox', async (original) => {
	const real = await original<typeof import('../../src/lib/server/app/outbox')>();
	return { ...real, offers: vi.fn(real.offers) };
});

import { offers } from '../../src/lib/server/app/outbox';
import * as layout from '../../src/routes/(app)/+layout.server';
import * as home from '../../src/routes/(app)/messages/+page.server';
import * as step from '../../src/routes/(app)/messages/[step=step]/+page.server';

const counted = vi.mocked(offers);
let orgId: string;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(WED_EVENING);
	const db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	counted.mockClear();
});

type Frame = { frame: { waiting: number | null } };

describe('offers once per request', () => {
	test('the layout and the step page share one computation', async () => {
		const event = await eventFor(held.db as never, orgId, { path: '/messages/remind', params: { step: 'remind' } });
		const [frame, page] = await Promise.all([layout.load(event as never) as Promise<Frame>, step.load(event as never) as Promise<{ items: unknown[] }>]);
		expect(counted).toHaveBeenCalledTimes(1);
		expect(frame.frame.waiting).toBe(2);
		expect(page.items).toHaveLength(2);
	});

	test('the layout and the step home share one computation', async () => {
		const event = await eventFor(held.db as never, orgId, { path: '/messages' });
		await layout.load(event as never);
		await home.load(event as never);
		expect(counted).toHaveBeenCalledTimes(1);
	});

	test('each request computes its own', async () => {
		await layout.load((await eventFor(held.db as never, orgId, { path: '/schedule' })) as never);
		await layout.load((await eventFor(held.db as never, orgId, { path: '/schedule' })) as never);
		expect(counted).toHaveBeenCalledTimes(2);
	});
});

describe('a failure in offers', () => {
	test('leaves the page up with no pill, and logs only the kind of error', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		counted.mockRejectedValueOnce(new TypeError('made-up value devon@example.org'));
		const data = (await layout.load((await eventFor(held.db as never, orgId, { path: '/schedule' })) as never)) as Frame;
		expect(data.frame.waiting).toBeNull();
		expect(logged).toHaveBeenCalledTimes(1);
		const line = String(logged.mock.calls[0][0]);
		expect(line).toContain('TypeError');
		expect(line).not.toContain('devon@example.org');
		expect(line).not.toContain('made-up value');
		logged.mockRestore();
	});
});
