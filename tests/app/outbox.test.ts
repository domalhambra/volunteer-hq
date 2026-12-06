import { beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { render } from 'svelte/server';
import { readFileSync } from 'node:fs';
import MessageCard from '../../src/lib/components/MessageCard.svelte';
import { placePerson } from '../../src/lib/server/app/book';
import { bookingMessages, dismissMessage, reminders, sentMarks } from '../../src/lib/server/app/outbox';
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

describe('sentMarks', () => {
	test('a message marked sent at 9 pm in New York shows that day, not the next', async () => {
		await forOrg(db, orgId).insert(schema.message_sent, { about: 'x:late', kind: 'emailed', person_key: null, at: new Date('2025-12-04T02:00:00Z'), by: 'o@example.org' });
		expect((await sentMarks(db, orgId, 'America/New_York')).get('x:late')).toBe('Dec 3');
		expect((await sentMarks(db, orgId, 'Pacific/Auckland')).get('x:late')).toBe('Dec 4');
	});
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
		expect([...(await sentMarks(db, orgId, 'America/New_York')).keys()]).not.toContain(target);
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
		expect((await forOrg(db, orgId).select(schema.contact)).length).toBe(0);
	});

	test('works in mirror mode', async () => {
		expect((await group()).mode).not.toBe('moved');
		const target = (await abouts())[0];
		await dismissMessage(db, orgId, 'o@example.org', target, 'reminder');
		expect(await abouts()).not.toContain(target);
	});
});

describe("the reminder's sheets line", () => {
	const bodies = async () =>
		(await reminders(db, await group(), WED_EVENING, 'https://app.example.org')).flatMap((d) => d.groups.flatMap((g) => g.each.map((m) => m.body)));

	test('none with the petition off', async () => {
		expect((await bodies()).some((b) => /petition sheets|your sheets|sheets you printed/.test(b))).toBe(false);
	});

	test('with the petition on, a mirror group is asked to reply and a moved group gets the link', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const mirror = await bodies();
		expect(mirror.length).toBeGreaterThan(0);
		expect(mirror.every((b) => b.includes('Do you have petition sheets? Reply and tell us.'))).toBe(true);
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		const moved = await bodies();
		expect(moved.every((b) => /Do you have petition sheets\? Tell us here: https:\/\/app\.example\.org\/v\/[^\s]+\/sheets\?booking=/.test(b))).toBe(true);
	});

	test("a booking with an answer carries that answer's line", async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const [b] = await db.select().from(schema.booking).where(eq(schema.booking.person_key, 'email:avery@example.org'));
		await db.insert(schema.sheet_plan).values({ org_id: orgId, booking_key: b.source_key, person_key: b.person_key, shift_key: b.shift_key, answered_at: WED_EVENING, answered_by: 'dana@example.org', has: 'print' });
		const day = (await reminders(db, await group(), WED_EVENING, 'https://app.example.org')).flatMap((d) => d.groups.flatMap((g) => g.each));
		expect(day.find((m) => m.about === `reminder:${b.source_key}`)?.body).toContain('Bring the sheets you printed.');
	});
});

describe('bookingMessages', () => {
	test('a dismissed "You\'re booked" is not offered again', async () => {
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		const [anyShift] = (await db.select().from(schema.shift).where(eq(schema.shift.org_id, orgId))).filter((x) => x.place_key);
		const [shift] = await db
			.insert(schema.shift)
			.values({ org_id: orgId, source_key: 'shift:dismiss-test', source_row: 0, place_key: anyShift.place_key, date: '2025-12-10', start_time: '10:00', end_time: '12:00', spots: 3 })
			.returning();
		const [p] = (await db.select().from(schema.person).where(eq(schema.person.org_id, orgId))).filter((x) => x.name && x.email);
		const r = await placePerson(db, orgId, 'America/New_York', { personKey: p.source_key, shiftKey: shift.source_key, source: 'organizer', by: 'o', now: new Date('2025-12-01T12:00:00Z') });
		expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
		const list = () => group().then((g) => bookingMessages(db, g, WED_EVENING, 'https://app.example.org'));
		const [m] = await list();
		expect(m).toBeTruthy();
		await dismissMessage(db, orgId, 'o', m.about, m.kind);
		expect((await list()).map((x) => x.about)).not.toContain(m.about);
	});
});

describe('MessageCard', () => {
	const message = { about: 'x', kind: 'reminder', to: [], bcc: false, subject: 's', body: 'b', personKey: null, toName: null } as never;
	test('Dismiss is offered only where it is asked for, so other screens never show a false "marked sent"', () => {
		expect(render(MessageCard, { props: { message, title: 't' } }).body).not.toContain('/messages?/dismiss');
		expect(render(MessageCard, { props: { message, title: 't', dismissable: true } }).body).toContain('/messages?/dismiss');
		const page = readFileSync('src/routes/(app)/messages/+page.svelte', 'utf8');
		expect((page.match(/<MessageCard/g) ?? []).length).toBe((page.match(/dismissable \/>/g) ?? []).length);
	});
});
