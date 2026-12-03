import { beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { dismissMessage, reminders, sentMarks } from '../../src/lib/server/app/outbox';
import { undo } from '../../src/lib/server/app/history';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup, WED_EVENING } from '../helpers/seed';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const abouts = async () =>
	(await reminders(db, await group(), WED_EVENING, 'https://app.example.org')).flatMap((d) =>
		d.groups.flatMap((g) => g.each.map((m) => m.about))
	);

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
});

describe('dismissMessage', () => {
	test('hides the message from reminders, writes no contact line, and says so', async () => {
		const before = await abouts();
		expect(before.length).toBeGreaterThan(0);
		const target = before[0];
		const contacts = (await forOrg(db, orgId).select(schema.contact)).length;
		const r = await dismissMessage(db, orgId, 'o@example.org', target, 'reminder');
		expect(r.words).toBe("Dismissed. It won't come back.");
		expect(await abouts()).not.toContain(target);
		expect((await abouts()).length).toBe(before.length - 1);
		expect((await forOrg(db, orgId).select(schema.contact)).length).toBe(contacts);
		const [row] = await forOrg(db, orgId).select(schema.message_sent, eq(schema.message_sent.about, target));
		expect(row.kind).toBe('dismissed');
		expect([...(await sentMarks(db, orgId)).keys()]).toContain(target);
	});

	test('Undo brings it back, and dismissing again hides it again', async () => {
		const target = (await abouts())[0];
		const first = await dismissMessage(db, orgId, 'o@example.org', target, 'reminder');
		const u = await undo(db, orgId, first.change, 'o@example.org');
		expect(u.ok).toBe(true);
		expect(await abouts()).toContain(target);
		const again = await dismissMessage(db, orgId, 'o@example.org', target, 'reminder');
		expect(again.change).not.toBe(first.change);
		expect(await abouts()).not.toContain(target);
	});

	test('works in mirror mode', async () => {
		expect((await group()).mode).not.toBe('moved');
		const target = (await abouts())[0];
		await dismissMessage(db, orgId, 'o@example.org', target, 'reminder');
		expect(await abouts()).not.toContain(target);
	});
});
