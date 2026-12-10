import { beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { render } from 'svelte/server';
import MessageCard from '../../src/lib/components/MessageCard.svelte';
import MessagesPage from '../../src/routes/(app)/messages/+page.svelte';
import { controls } from '../helpers/html';
import { placePerson } from '../../src/lib/server/app/book';
import { bookingMessages, bringBack, offers, dismissMessage, markSent, notSending, reminders, sentMarks, sentToday, undoSent } from '../../src/lib/server/app/outbox';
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
		const r = await dismissMessage(db, orgId, 'o@example.org', target, 'reminder', null);
		expect(r.words).toBe('Not sending this one. Changed your mind? Not sending, at the foot of the page, has Bring it back.');
		expect(await abouts()).not.toContain(target);
		expect((await abouts()).length).toBe(before.length - 1);
		expect((await forOrg(db, orgId).select(schema.contact)).length).toBe(contacts);
		const [row] = await forOrg(db, orgId).select(schema.message_sent, eq(schema.message_sent.about, target));
		expect(row.kind).toBe('dismissed');
		expect([...(await sentMarks(db, orgId, 'America/New_York')).keys()]).not.toContain(target);
	});

	test('Undo brings it back, and dismissing again hides it again', async () => {
		const target = (await abouts())[0];
		const first = await dismissMessage(db, orgId, 'o@example.org', target, 'reminder', null);
		const u = await undo(db, orgId, first.change, 'o@example.org');
		expect(u.ok).toBe(true);
		expect(await abouts()).toContain(target);
		const again = await dismissMessage(db, orgId, 'o@example.org', target, 'reminder', null);
		expect(again.change).not.toBe(first.change);
		expect(await abouts()).not.toContain(target);
		expect((await forOrg(db, orgId).select(schema.contact)).length).toBe(0);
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
		await dismissMessage(db, orgId, 'o', m.about, m.kind, null);
		expect((await list()).map((x) => x.about)).not.toContain(m.about);
	});
});

describe('MessageCard', () => {
	const message = { about: 'x', kind: 'reminder', to: [], bcc: false, subject: 's', body: 'b', personKey: null, toName: null } as never;
	const buttons = (html: string) => controls(html).map((c) => c.text);
	test('Dismiss is offered only where it is asked for, so other screens never show a false "marked sent"', () => {
		expect(buttons(render(MessageCard, { props: { message, title: 't' } }).body)).not.toContain('Dismiss');
		expect(buttons(render(MessageCard, { props: { message, title: 't', dismissable: true } }).body)).toContain('Dismiss');
		// The Messages page's one-email card asks for it.
		const data = { frame: {}, single: true, one: message, sent: {}, back: '/messages', moved: false };
		expect(buttons(render(MessagesPage as never, { props: { data, form: null } as never }).body)).toEqual(expect.arrayContaining(['I sent it', 'Dismiss']));
	});
});


describe('Sent today and Not sending', () => {
	const ZONE = 'America/New_York';
	const NOW = new Date('2025-12-03T23:00:00Z');
	const DEVON = 'email:devon@example.org';
	const waiting = async () => (await offers(db, await group(), WED_EVENING, 'https://app.example.org')).map((o) => o.message.about);

	test('sentToday lists marks since midnight in the zone, newest first, with who sent them', async () => {
		const scoped = forOrg(db, orgId);
		await scoped.insert(schema.message_sent, { about: 'reminder:a', kind: 'reminder', person_key: DEVON, at: new Date('2025-12-03T15:20:00Z'), by: 'o@example.org' });
		await scoped.insert(schema.message_sent, { about: 'reminder-place:s', kind: 'reminder-place', person_key: null, at: new Date('2025-12-03T20:00:00Z'), by: 'x@example.org' });
		await scoped.insert(schema.message_sent, { about: 'booked:old', kind: 'booked', person_key: DEVON, at: new Date('2025-12-03T04:59:00Z'), by: 'o@example.org' });
		await scoped.insert(schema.message_sent, { about: 'report:d', kind: 'dismissed', person_key: DEVON, at: new Date('2025-12-03T16:00:00Z'), by: 'o@example.org' });
		const done = await sentToday(db, orgId, ZONE, NOW, 'o@example.org');
		expect(done.map((d) => d.about)).toEqual(['reminder-place:s', 'reminder:a']);
		expect(done[0]).toMatchObject({ label: 'Reminder, to everyone on a shift', at: '3 pm', mine: false });
		expect(done[1].label).toMatch(/^Reminder, to \w+$/);
		expect(done[1]).toMatchObject({ at: '10:20 am', mine: true });
	});

	test('a dismissed reminder is listed in notSending, returns to offers after bringBack, and bringBack is logged', async () => {
		const target = (await waiting()).find((a) => a.startsWith('reminder:'))!;
		const key = target.replace('reminder:', '');
		const [b] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, key));
		await dismissMessage(db, orgId, 'o@example.org', target, 'reminder', b.person_key);
		const listed = await notSending(db, orgId, WED_EVENING);
		expect(listed).toHaveLength(1);
		expect(listed[0].about).toBe(target);
		expect(listed[0].label).toMatch(/^Reminder, to \w+$/);
		expect(await waiting()).not.toContain(target);
		expect(await bringBack(db, orgId, 'o@example.org', target)).toBe(true);
		expect(await waiting()).toContain(target);
		expect(await notSending(db, orgId, WED_EVENING)).toEqual([]);
		const lines = await forOrg(db, orgId).select(schema.change);
		expect(lines.some((l) => l.words === `Brought back an email: ${listed[0].label}.`)).toBe(true);
		expect(await bringBack(db, orgId, 'o@example.org', target)).toBe(false);
	});

	test('a dismissal 8 days old is not listed', async () => {
		await forOrg(db, orgId).insert(schema.message_sent, { about: 'reminder:old', kind: 'dismissed', person_key: null, at: new Date(NOW.getTime() - 8 * 86_400_000), by: 'o@example.org' });
		await forOrg(db, orgId).insert(schema.message_sent, { about: 'reminder:new', kind: 'dismissed', person_key: null, at: new Date(NOW.getTime() - 6 * 86_400_000), by: 'o@example.org' });
		expect((await notSending(db, orgId, NOW)).map((d) => d.about)).toEqual(['reminder:new']);
	});

	test('undoSent removes the mark and the contact line, and the email returns', async () => {
		const target = (await waiting()).find((a) => a.startsWith('reminder:'))!;
		const [b] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, target.replace('reminder:', '')));
		await markSent(db, orgId, 'o@example.org', { about: target, kind: 'reminder', personKey: b.person_key });
		expect(await waiting()).not.toContain(target);
		const [mark] = await forOrg(db, orgId).select(schema.message_sent, eq(schema.message_sent.about, target));
		const lines = await forOrg(db, orgId).select(schema.contact, eq(schema.contact.person_key, b.person_key));
		expect(lines.filter((c) => c.kind === 'emailed' && c.at.getTime() === mark.at.getTime())).toHaveLength(1);
		expect(await undoSent(db, orgId, 'o@example.org', target)).toBe(true);
		expect(await forOrg(db, orgId).select(schema.message_sent, eq(schema.message_sent.about, target))).toEqual([]);
		expect((await forOrg(db, orgId).select(schema.contact, eq(schema.contact.person_key, b.person_key))).filter((c) => c.kind === 'emailed')).toEqual([]);
		expect(await waiting()).toContain(target);
	});

	test("another organizer's mark cannot be undone, and neither can a dismissal", async () => {
		const target = (await abouts())[0];
		await markSent(db, orgId, 'a@example.org', { about: target, kind: 'reminder', personKey: null });
		expect(await undoSent(db, orgId, 'b@example.org', target)).toBe(false);
		expect(await forOrg(db, orgId).select(schema.message_sent, eq(schema.message_sent.about, target))).toHaveLength(1);
		await forOrg(db, orgId).insert(schema.message_sent, { about: 'reminder:z', kind: 'dismissed', person_key: null, at: new Date(), by: 'b@example.org' });
		expect(await undoSent(db, orgId, 'b@example.org', 'reminder:z')).toBe(false);
	});
});
