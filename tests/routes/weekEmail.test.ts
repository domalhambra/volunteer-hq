import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, outcome } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as weekEmail from '../../src/routes/(app)/week/email/+page.server';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('/week/email', () => {
	test('private places stay hidden unless ?private=1', async () => {
		const [ev] = await db.select().from(schema.event).where(eq(schema.event.org_id, orgId));
		await db.update(schema.event).set({ private: true }).where(eq(schema.event.id, ev.id));

		type Loaded = {
			withPrivate: boolean;
			privateCount: number;
			message: { body: string };
		};
		const hidden = (await weekEmail.load(
			await eventFor(db, orgId, { path: '/week/email?week=2025-12-01' })
		)) as Loaded;
		expect(hidden.withPrivate).toBe(false);
		expect(hidden.privateCount).toBe(1);
		expect(hidden.message.body).toContain('Example Market');
		expect(hidden.message.body).not.toContain(ev.event);

		const shown = (await weekEmail.load(
			await eventFor(db, orgId, { path: '/week/email?week=2025-12-01&private=1' })
		)) as Loaded;
		expect(shown.withPrivate).toBe(true);
		expect(shown.privateCount).toBe(1);
		expect(shown.message.body).toContain(ev.event);
	});

	test('a viewer gets 403 on load, add and remove', async () => {
		const loaded = await outcome(async () =>
			weekEmail.load(await eventFor(db, orgId, { role: 'viewer', path: '/week/email' }))
		);
		expect(loaded.thrown?.status).toBe(403);

		const added = await outcome(async () =>
			weekEmail.actions.add(
				await eventFor(db, orgId, {
					role: 'viewer',
					path: '/week/email',
					form: { name: 'Morgan Fixture', email: 'morgan@example.org' }
				})
			)
		);
		expect(added.thrown?.status).toBe(403);

		const removed = await outcome(async () =>
			weekEmail.actions.remove(
				await eventFor(db, orgId, {
					role: 'viewer',
					path: '/week/email',
					form: { id: '00000000-0000-0000-0000-000000000001' }
				})
			)
		);
		expect(removed.thrown?.status).toBe(403);
	});

	test('adding and removing a recipient works and keeps the query string', async () => {
		const path = '/week/email?week=2025-12-01';

		const bad = await outcome(async () =>
			weekEmail.actions.add(
				await eventFor(db, orgId, { path, form: { name: 'Morgan Fixture', email: 'not-an-email' } })
			)
		);
		expect(bad.returned).toMatchObject({
			status: 400,
			data: { error: 'Write a name and an email address.' }
		});

		const added = await outcome(async () =>
			weekEmail.actions.add(
				await eventFor(db, orgId, {
					path,
					form: { name: ' Morgan Fixture ', email: 'MORGAN@example.org' }
				})
			)
		);
		expect(added.thrown).toMatchObject({ status: 303, location: path });

		const rows = await db
			.select()
			.from(schema.week_recipient)
			.where(eq(schema.week_recipient.org_id, orgId));
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ name: 'Morgan Fixture', email: 'morgan@example.org' });

		const loaded = (await weekEmail.load(await eventFor(db, orgId, { path }))) as {
			recipients: { id: string; name: string; email: string }[];
			message: { to: string[] };
		};
		expect(loaded.recipients).toHaveLength(1);
		expect(loaded.message.to).toEqual(['morgan@example.org']);

		const removed = await outcome(async () =>
			weekEmail.actions.remove(await eventFor(db, orgId, { path, form: { id: rows[0].id } }))
		);
		expect(removed.thrown).toMatchObject({ status: 303, location: path });

		expect(
			await db
				.select()
				.from(schema.week_recipient)
				.where(eq(schema.week_recipient.org_id, orgId))
		).toEqual([]);
	});
});
