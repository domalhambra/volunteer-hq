import { beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { render } from 'svelte/server';
const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as schema from '../../src/lib/server/db/schema';
import { locate } from '../../src/lib/workbook/shape';
import { parsePeople } from '../../src/lib/workbook/tabs/people';
import { makeWorkbook, withExtraColumn } from '../fixtures/workbook';
import { contactFirst, peopleList, personDetail, personLine, tomorrowGroups } from '../../src/lib/server/app/people';
import * as people from '../../src/routes/(app)/people/+page.server';
import * as bookRoute from '../../src/routes/(app)/book/+page.server';
import * as personRoute from '../../src/routes/(app)/people/[key]/+page.server';
import personPage from '../../src/routes/(app)/people/[key]/+page.svelte';
import peoplePage from '../../src/routes/(app)/people/+page.svelte';
import { undo } from '../../src/lib/server/app/history';
import { addPerson, isHeld, logContact, markReviewed } from '../../src/lib/server/app/personEdit';
import { spotsFor } from '../../src/lib/server/app/refill';
import { memberName, moveOver } from '../../src/lib/server/app/settings';
import { eventFor, outcome } from '../helpers/event';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { controls, elements, textOf } from '../helpers/html';

/** The name line of one person's row on People: their name and its tags. */
const nameLine = (body: string, name: string) =>
	elements(body, 'li')
		.map((li) => elements(li.html, 'p')[0]?.text ?? '')
		.find((line) => line.includes(name));

type Db = Awaited<ReturnType<typeof testDb>>;
// 10 am on Wednesday in New York. Tomorrow is Thursday, 2025-12-04.
const NOW = new Date('2025-12-03T15:00:00Z');
const TODAY = '2025-12-03';
const DEVON = 'email:devon@example.org';
const CASEY = 'email:casey@example.org';
const BLAKE = 'email:blake@example.org';
const AVERY = 'email:avery@example.org';

let db: Db;
let orgId: string;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(NOW);
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	// The made-up workbook has its own Thursday bookings; these tests set up their own.
	await db.delete(schema.booking).where(eq(schema.booking.org_id, orgId));
});

async function shiftOn(key: string, date: string, start: string, end: string) {
	await db.insert(schema.shift).values({ org_id: orgId, source_key: key, source_row: 0, place_key: 'place:test plaza', date, start_time: start, end_time: end, spots: 5 });
}
async function book(key: string, person: string, shift: string, state: schema.BookingState, answeredAt: Date | null = null) {
	await db.insert(schema.booking).values({ org_id: orgId, source_key: key, source_row: 0, person_key: person, shift_key: shift, state, answered_at: answeredAt, source: 'organizer' });
}
const ZONE = 'America/New_York';
const rows = async () => peopleList(db, orgId, ZONE, TODAY, NOW);
const names = (list: { name: string }[]) => list.map((p) => p.name);

describe('Last contact is the day in the group\'s zone', () => {
	test('a call logged at 9 pm in New York is that day, not the next', async () => {
		await db.update(schema.person).set({ last_contact: null }).where(eq(schema.person.source_key, AVERY));
		await db.insert(schema.contact).values({ org_id: orgId, person_key: AVERY, at: new Date('2025-12-04T02:00:00Z'), kind: 'talked', by: 'o@example.org' });
		const row = (await peopleList(db, orgId, ZONE, '2025-12-03', new Date('2025-12-04T02:30:00Z'))).find((p) => p.key === AVERY)!;
		expect(row.lastContact).toBe('2025-12-03');
	});
});

describe('a note is dated in the group\'s zone', () => {
	test('a note written at 9 pm in New York is that day', async () => {
		await db.insert(schema.note).values({ org_id: orgId, person_key: AVERY, at: new Date('2025-12-04T02:00:00Z'), by: 'o@example.org', text: 'Late' });
		const d = (await personDetail(db, orgId, AVERY, ZONE, '', NOW))!;
		expect(d.notes.map((n) => n.day)).toEqual(['2025-12-03']);
	});
});

describe('the evening-before calls', () => {
	test('booked tomorrow and not answered is first in To contact today; confirmed is not', async () => {
		await shiftOn('s:tom', '2025-12-04', '13:00', '15:00');
		await book('b:devon', DEVON, 's:tom', 'booked');
		await book('b:casey', CASEY, 's:tom', 'confirmed');
		// A reminder due today would otherwise come first.
		await db.insert(schema.follow_up).values({ org_id: orgId, person_key: BLAKE, due: TODAY, text: 'Call', created_by: 'x', created_at: NOW } as never);
		const list = await rows();
		const devon = list.find((p) => p.key === DEVON)!;
		const casey = list.find((p) => p.key === CASEY)!;
		expect(devon.tomorrows[0]).toMatchObject({ shiftKey: 's:tom', bookingKey: 'b:devon', where: 'Test Plaza', start: '13:00', answered: false });
		expect(casey.tomorrows[0]).toMatchObject({ answered: true });
		const first = contactFirst(list, TODAY);
		expect(first[0].key).toBe(DEVON);
		expect(first.map((p) => p.key)).not.toContain(CASEY);
		expect(personLine(devon, TODAY)).toBe('Booked tomorrow: Test Plaza, 1 to 3 pm. Has not answered.');
	});

	test('a reminder marked sent does not take the person off tomorrow', async () => {
		await shiftOn('s:tom', '2025-12-04', '13:00', '15:00');
		await book('b:devon', DEVON, 's:tom', 'booked');
		await db.insert(schema.message_sent).values({ org_id: orgId, about: 'reminder:s:tom', kind: 'reminder', person_key: DEVON, at: NOW, by: 'organizer@example.org' });
		expect((await rows()).find((p) => p.key === DEVON)!.tomorrows[0]).toMatchObject({ answered: false });
	});

	test('tomorrow is the next calendar day in the group\'s time zone', async () => {
		await shiftOn('s:tom', '2025-12-04', '13:00', '15:00');
		await book('b:devon', DEVON, 's:tom', 'booked');
		// 11 pm Wednesday in New York is already Thursday in UTC.
		const lateWed = new Date('2025-12-04T04:00:00Z');
		const late = await peopleList(db, orgId, ZONE, '2025-12-03', lateWed);
		expect(late.find((p) => p.key === DEVON)!.tomorrows).toHaveLength(1);
		const onThursday = await peopleList(db, orgId, ZONE, '2025-12-04', new Date('2025-12-04T15:00:00Z'));
		expect(onThursday.find((p) => p.key === DEVON)!.tomorrows).toEqual([]);
	});

	test('a cancellation yesterday for a shift in 3 days is listed after the unanswered, and an old or far one is not', async () => {
		await shiftOn('s:tom', '2025-12-04', '13:00', '15:00');
		await shiftOn('s:soon', '2025-12-06', '10:00', '12:00');
		await shiftOn('s:far', '2025-12-20', '10:00', '12:00');
		await book('b:devon', DEVON, 's:tom', 'booked');
		await book('b:casey', CASEY, 's:soon', 'cancelled', new Date('2025-12-02T15:00:00Z'));
		await book('b:blake', BLAKE, 's:soon', 'cancelled', new Date('2025-11-28T15:00:00Z'));
		await book('b:avery', AVERY, 's:far', 'cancelled', new Date('2025-12-02T15:00:00Z'));
		const list = await rows();
		expect(list.filter((p) => p.justCancelled).map((p) => p.key)).toEqual([CASEY]);
		expect(contactFirst(list, TODAY).slice(0, 2).map((p) => p.key)).toEqual([DEVON, CASEY]);
		expect(personLine(list.find((p) => p.key === CASEY)!, TODAY)).toMatch(/^Cancelled in the last 2 days\./);
	});

	test('a swapped booking is not a cancel, and a real cancel beside it is', async () => {
		await shiftOn('s:soon', '2025-12-06', '10:00', '12:00');
		await book('b:casey', CASEY, 's:soon', 'cancelled', new Date('2025-12-02T15:00:00Z'));
		await book('b:blake', BLAKE, 's:soon', 'cancelled', new Date('2025-12-02T15:00:00Z'));
		await db.update(schema.booking).set({ cancel_reason: 'swapped' }).where(eq(schema.booking.source_key, 'b:blake'));
		expect((await rows()).filter((p) => p.justCancelled).map((p) => p.key)).toEqual([CASEY]);
	});

	test('?group= filters, and the switch bank lists only groups with people', async () => {
		const [students, empty] = await db
			.insert(schema.label)
			.values([
				{ org_id: orgId, kind: 'group', name: 'Students' },
				{ org_id: orgId, kind: 'group', name: 'Nobody here' }
			])
			.returning();
		await db.insert(schema.person_label).values({ org_id: orgId, person_key: DEVON, label_id: students.id });
		const data = (await people.load(await eventFor(db, orgId, { path: `/people?group=${students.id}&show=all` }))) as {
			people: { key: string }[];
			groups: { id: string; name: string }[];
			group: string;
		};
		expect(data.people.map((p) => p.key)).toEqual([DEVON]);
		expect(data.groups.map((g) => g.name)).toEqual(['Students']);
		expect(data.groups.map((g) => g.id)).not.toContain(empty.id);
		const all = (await people.load(await eventFor(db, orgId, { path: '/people?group=nonsense&show=all' }))) as { people: unknown[]; group: string };
		expect(all.group).toBe('');
		expect(all.people.length).toBeGreaterThan(1);
	});
});

describe('Left a message and Can\'t help now', () => {
	beforeEach(async () => {
		await moveOver(db, orgId, NOW);
	});

	test('the forms carry show, group and search, and the redirect rebuilds the view without ?/contact', async () => {
		const event = await eventFor(db, orgId, { path: '/people?/contact', form: { person: BLAKE, kind: 'left-message', show: 'contact', group: 'g1', q: 'bla' } });
		const r = await outcome(async () => people.actions.contact(event));
		expect(r.thrown).toMatchObject({ status: 303, location: '/people?group=g1&show=contact&q=bla' });
		expect(r.thrown?.location).not.toContain('/contact');
		const bare = await outcome(async () => people.actions.contact(await eventFor(db, orgId, { path: '/people?/contact', form: { person: BLAKE, kind: 'left-message' } })));
		expect(bare.thrown).toMatchObject({ status: 303, location: '/people' });
	});

	test('each contact form on a row posts the view it came from', async () => {
		const data = await people.load(await eventFor(db, orgId, { path: '/people?show=all&group=g1&q=a' }));
		const body = render(peoplePage as never, { props: { data, form: null } as never }).body;
		const forms = elements(body, 'form')
			.filter((f) => f.attrs.action === '?/contact')
			.map((f) => Object.fromEntries(elements(f.html, 'input').map((i) => [i.attrs.name, i.attrs.value])));
		expect(forms.length).toBeGreaterThan(0);
		for (const f of forms) expect(f).toMatchObject({ show: 'all', q: 'a' });
	});
});

describe('the People list mailto', () => {
	test('an email read from the workbook is encoded in the Email link', async () => {
		await db.update(schema.person).set({ phone: null, email: 'a@b.org?bcc=x' }).where(eq(schema.person.source_key, AVERY));
		const body = render(peoplePage as never, { props: { data: await people.load(await eventFor(db, orgId, { path: '/people' })), form: null } as never }).body;
		expect(body).toContain('href="mailto:a%40b.org%3Fbcc%3Dx"');
		expect(body).not.toContain('mailto:a@b.org?bcc');
	});
});

describe('Coming and Can\'t make it', () => {
	const stateOf = async (key: string) => (await db.select().from(schema.booking).where(and(eq(schema.booking.org_id, orgId), eq(schema.booking.source_key, key))))[0].state;
	const html = async (path: string) => render(peoplePage as never, { props: { data: await people.load(await eventFor(db, orgId, { path })), form: null } as never }).body;
	const post = (action: 'confirm' | 'cancel', form: Record<string, string>) =>
		outcome(async () => bookRoute.actions[action](await eventFor(db, orgId, { form })));

	beforeEach(async () => {
		await shiftOn('s:tom', '2025-12-04', '13:00', '15:00');
		await book('b:devon', DEVON, 's:tom', 'booked');
	});

	test('in mirror mode the rows show neither button and the book routes answer 403 with nothing written', async () => {
		const body = await html('/people');
		expect(body).not.toContain('Coming</');
		expect(body).not.toContain("Can't make it");
		for (const action of ['confirm', 'cancel'] as const) {
			const before = await db.select().from(schema.change);
			const r = await post(action, { booking: 'b:devon' });
			expect(r.thrown?.status).toBe(403);
			expect(await db.select().from(schema.change)).toEqual(before);
			expect(await stateOf('b:devon')).toBe('booked');
		}
	});

	test('synced shows Can\'t make it and After a call but no Coming', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const body = await html('/people');
		expect(body).not.toContain('Coming</');
		expect(body).toContain("Can't make it");
		// A logged call is the app's own record, so it works in synced too (decisions, 2026-12-07).
		expect(body).toContain('After a call');
	});

	describe('after the move', () => {
		beforeEach(async () => {
			await moveOver(db, orgId, NOW);
		});

		test('the unanswered row offers both buttons and the answered row only Can\'t make it', async () => {
			await shiftOn('s:tom2', '2025-12-04', '16:00', '18:00');
			await book('b:casey', CASEY, 's:tom2', 'confirmed');
			const body = await html('/people?show=all');
			expect(body.match(/>Coming</g)).toHaveLength(1);
			expect(body.match(/>Can't make it</g)).toHaveLength(2);
			expect(body).toContain('Booked tomorrow: Test Plaza, 1 to 3 pm. Has not answered.');
		});

		test('the buttons post the booking to /book with a way back to this view', async () => {
			const body = await html('/people?show=contact&group=g1');
			const forms = [...body.matchAll(/<form[^>]*action="\/book\?\/(confirm|cancel)"[^>]*>([\s\S]*?)<\/form>/g)];
			expect(forms.map((m) => m[1]).sort()).toEqual(['cancel', 'confirm']);
			for (const m of forms) {
				expect(m[2]).toContain('name="booking" value="b:devon"');
				expect(m[2]).toMatch(/name="back" value="\/people\?(?=[^"]*show=contact)/);
			}
		});

		test('Coming confirms through /book and goes back to /people', async () => {
			const event = await eventFor(db, orgId, { form: { booking: 'b:devon', back: '/people?show=contact' } });
			const r = await outcome(async () => bookRoute.actions.confirm(event));
			expect(r.thrown).toMatchObject({ status: 303, location: '/people?show=contact' });
			expect(await stateOf('b:devon')).toBe('confirmed');
		});

		test('Can\'t make it cancels and the person is then listed as just cancelled', async () => {
			const r = await post('cancel', { booking: 'b:devon', back: '/people' });
			expect(r.thrown).toMatchObject({ status: 303, location: '/people' });
			expect(await stateOf('b:devon')).toBe('cancelled');
			const after = await rows();
			expect(names(after.filter((p) => p.tomorrows.length))).toEqual([]);
			expect(after.find((p) => p.key === DEVON)!.justCancelled).toBe(true);
		});
	});
});

describe('the People screen after the review', () => {
	const html = async (path = '/people') => render(peoplePage as never, { props: { data: await people.load(await eventFor(db, orgId, { path })), form: null } as never }).body;
	const text = (body: string) => body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

	test('a person with two shifts tomorrow has two entries and two sets of answers', async () => {
		await shiftOn('shift:a', '2025-12-04', '09:00', '11:00');
		await shiftOn('shift:b', '2025-12-04', '14:00', '16:00');
		await book('b:a', DEVON, 'shift:a', 'booked');
		await book('b:b', DEVON, 'shift:b', 'booked');
		const list = await peopleList(db, orgId, ZONE, TODAY, NOW);
		const devon = list.find((p) => p.key === DEVON)!;
		expect(devon.tomorrows.map((t) => t.shiftKey)).toEqual(['shift:a', 'shift:b']);
		expect(tomorrowGroups(list).map((g) => g.shiftKey)).toEqual(['shift:a', 'shift:b']);
		expect(contactFirst(list, TODAY)[0].key).toBe(DEVON);
		await moveOver(db, orgId, NOW);
		const body = await html();
		expect(body.match(/>Coming</g)).toHaveLength(2);
		expect(body.match(/>Can't make it</g)).toHaveLength(2);
	});

	test('tomorrowGroups lists only unanswered entries, in start order, one group per shift', async () => {
		await shiftOn('shift:late', '2025-12-04', '14:00', '16:00');
		await shiftOn('shift:early', '2025-12-04', '09:00', '11:00');
		await book('b:1', DEVON, 'shift:late', 'booked');
		await book('b:2', CASEY, 'shift:late', 'booked');
		await book('b:3', BLAKE, 'shift:early', 'booked');
		await book('b:4', AVERY, 'shift:early', 'confirmed');
		const groups = tomorrowGroups(await peopleList(db, orgId, ZONE, TODAY, NOW));
		expect(groups.map((g) => [g.shiftKey, g.where, g.start, g.end, g.people.map((p) => p.key)])).toEqual([
			['shift:early', 'Test Plaza', '09:00', '11:00', [BLAKE]],
			['shift:late', 'Test Plaza', '14:00', '16:00', [CASEY, DEVON].sort()]
		]);
	});

	test('the tag reads "Tomorrow: not confirmed", never "No answer"', async () => {
		await shiftOn('s:tom', '2025-12-04', '13:00', '15:00');
		await book('b:devon', DEVON, 's:tom', 'booked');
		await moveOver(db, orgId, NOW);
		const line = nameLine(await html(), 'Devon Testwell');
		expect(line).toContain('Tomorrow: not confirmed');
		expect(line).not.toContain('No answer');
	});

	test('the not-confirmed group has a sub-heading for the shift', async () => {
		await shiftOn('s:tom', '2025-12-04', '13:00', '15:00');
		await book('b:devon', DEVON, 's:tom', 'booked');
		await moveOver(db, orgId, NOW);
		expect(elements(await html(), 'h3').map((h) => h.text)).toContain('Test Plaza, 1 to 3 pm');
	});

	test('the row button reads "Place <first>" and opens the booking screen', async () => {
		await moveOver(db, orgId, NOW);
		const body = await html('/people?show=all');
		const place = controls(body).find((c) => c.text === 'Place Devon');
		expect(place?.attrs.href).toBe(`/book?person=${encodeURIComponent(DEVON)}&from=%2Fpeople`);
		expect(place?.attrs).toHaveProperty('data-job');
		expect(body).not.toContain('Said yes');
	});

	test('call outcomes sit in one After a call menu', async () => {
		await moveOver(db, orgId, NOW);
		const body = await html('/people?show=all');
		const menus = elements(body, 'details').map((d) => [elements(d.html, 'summary')[0]?.text, controls(d.html).map((c) => c.text)]);
		expect(menus.length).toBeGreaterThan(0);
		for (const m of menus) expect(m).toEqual(['After a call', ['Left a message', 'No answer', "Can't help now"]]);
		// Each button posts the outcome its words name.
		const KIND: Record<string, string> = { 'Left a message': 'left-message', 'No answer': 'no-answer', "Can't help now": 'cant-help' };
		for (const d of elements(body, 'details'))
			for (const f of elements(d.html, 'form')) {
				const label = controls(f.html)[0]?.text ?? '';
				const kind = elements(f.html, 'input').find((i) => i.attrs.name === 'kind')?.attrs.value;
				expect(kind, label).toBe(KIND[label]);
			}
	});

	test('the New group explains when New ends', async () => {
		await moveOver(db, orgId, NOW);
		expect(text(await html('/people?show=new'))).toContain('New until the first logged call, text or email, or the first booked shift.');
	});

	test('no ask-who-is-free tool since the pipeline restructure (2026-12-08)', async () => {
		await moveOver(db, orgId, NOW);
		const body = await html();
		// The tools at the top are the two that add people; nothing writes an ask.
		expect(controls(body).slice(0, 2).map((c) => c.text)).toEqual(['Bring in a list', 'Add a person']);
		expect(controls(body).filter((c) => /ask/i.test(c.text) || (c.attrs.href ?? '').includes('ask-free'))).toEqual([]);
	});

	test('a person with no contact reads "No contact yet", with a phone and last contact on one quiet line', async () => {
		await moveOver(db, orgId, NOW);
		await logContact(db, orgId, 'organizer@example.org', BLAKE, 'left-message');
		const body = text(await html('/people?show=all'));
		// Blake has a logged call; Casey has none. Each phone and last contact share one line.
		expect(body).toContain('202 555 0102 · Last contact Dec 3');
		expect(body).toContain('202 555 0103 · No contact yet');
	});
});

describe('New clears at the first contact or booking', () => {
	const flagNew = () =>
		db.update(schema.person).set({ is_new: true }).where(and(eq(schema.person.org_id, orgId), eq(schema.person.source_key, AVERY)));
	const isNew = async () => (await peopleList(db, orgId, ZONE, TODAY, NOW)).find((p) => p.key === AVERY)!.isNew;

	test('at the first logged contact', async () => {
		await flagNew();
		expect(await isNew()).toBe(true);
		await logContact(db, orgId, 'organizer@example.org', AVERY, 'left-message');
		const row = (await peopleList(db, orgId, ZONE, TODAY, NOW)).find((p) => p.key === AVERY)!;
		expect(row.isNew).toBe(false);
		expect(row.contacts).toBe(1);
	});
	test('at the first booked shift', async () => {
		await flagNew();
		await shiftOn('s:fut', '2025-12-10', '10:00', '12:00');
		await book('b:avery', AVERY, 's:fut', 'booked');
		expect(await isNew()).toBe(false);
	});
	test('at a shift that has ended', async () => {
		await flagNew();
		await shiftOn('s:past', '2025-11-20', '10:00', '12:00');
		await book('b:avery', AVERY, 's:past', 'moved');
		expect(await isNew()).toBe(false);
	});
	test('a cancelled booking on an ended shift leaves the person New', async () => {
		await flagNew();
		await shiftOn('s:past', '2025-11-20', '10:00', '12:00');
		await book('b:avery', AVERY, 's:past', 'cancelled');
		expect(await isNew()).toBe(true);
	});
	test('a pencilled or asked booking does not clear New', async () => {
		await flagNew();
		await shiftOn('s:fut', '2025-12-10', '10:00', '12:00');
		await book('b:avery', AVERY, 's:fut', 'pencilled');
		expect(await isNew()).toBe(true);
	});
});

test('memberName falls back to the email before the @', () => {
	expect(memberName({ name: null, email: 'sam@example.org' })).toBe('sam');
	expect(memberName({ name: 'Sam R', email: 'sam@example.org' })).toBe('Sam R');
});

describe('the person page', () => {
	const flat = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
	const html = async () => {
		const event = await eventFor(db, orgId, { path: `/people/${AVERY}`, params: { key: AVERY } });
		return render(personPage as never, { props: { data: await personRoute.load(event as never), form: null } as never }).body;
	};
	const setMode = (mode: 'mirror' | 'synced' | 'moved') => db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
	const formsOf = (body: string) => [...body.matchAll(/<form[^>]*action="\/book\?\/(\w+)"[^>]*>([\s\S]*?)<\/form>/g)];

	beforeEach(async () => {
		await shiftOn('s:conf', '2025-12-08', '10:00', '12:00');
		await shiftOn('s:book', '2025-12-09', '10:00', '12:00');
		await shiftOn('s:pen', '2025-12-10', '10:00', '12:00');
		await book('b:conf', AVERY, 's:conf', 'confirmed');
		await book('b:book', AVERY, 's:book', 'booked');
		await book('b:pen', AVERY, 's:pen', 'pencilled');
	});

	test('the Runner tick stays moved only (403 in synced, no runner box outside moved)', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		await setMode('moved');
		expect(flat(await html())).toContain('Can deliver and pick up petition sheets');
		await setMode('synced');
		const text = flat(await html());
		expect(text).not.toContain('Can deliver and pick up petition sheets');
		expect(text).not.toContain('is not marked as a runner');
		expect(text).not.toContain('delivers and picks up petition sheets');
		// The action is refused outside moved (changer: moved groups only).
		const event = await eventFor(db, orgId, { path: `/people/${AVERY}`, params: { key: AVERY }, form: { on: '0' } });
		expect((await outcome(() => personRoute.actions.runner(event as never))).thrown).toMatchObject({ status: 403 });
	});

	test('each shift has its answers, posting back to the person page', async () => {
		await setMode('moved');
		const body = await html();
		const text = flat(body);
		expect(text).toContain("Avery can't make it");
		expect(text).toContain('Avery is coming');
		expect(text).toContain('Avery said yes');
		expect(text).toContain('Avery said no');
		expect(text).toContain("Can't make it opens the spot again and offers Find someone for this spot.");
		const forms = formsOf(body);
		expect(forms.map((m) => m[1]).sort()).toEqual(['cancel', 'cancel', 'confirm', 'no', 'plusone', 'plusone', 'plusone', 'yes']);
		for (const m of forms) expect(m[2]).toContain(`name="back" value="/people/${encodeURIComponent(AVERY)}"`);
		expect(forms.find((m) => m[1] === 'confirm')![2]).toContain('name="booking" value="b:book"');
	});

	test('synced shows Can\'t make it, Said yes and Said no but no Coming', async () => {
		await setMode('synced');
		const text = flat(await html());
		expect(text).toContain("Avery can't make it");
		expect(text).toContain('Avery said yes');
		expect(text).toContain('Avery said no');
		expect(text).not.toContain('is coming');
		expect(text).not.toContain('Move to another shift');
	});

	test('mirror shows no answers and says where to change it', async () => {
		const body = await html();
		expect(formsOf(body)).toHaveLength(0);
		expect(flat(body)).toContain('Change it in the workbook.');
		expect(flat(body)).not.toContain('can\'t make it');
	});

	describe('answers in a synced group', () => {
		const stateOf = async (key: string) => (await db.select().from(schema.booking).where(eq(schema.booking.source_key, key)))[0].state;
		const post = (action: 'yes' | 'no' | 'cancel' | 'confirm' | 'plusone', booking: string) =>
			outcome(async () => bookRoute.actions[action](await eventFor(db, orgId, { form: { booking, back: `/people/${AVERY}` } })));
		const BACK = { status: 303, location: `/people/${AVERY}` };

		test('Can\'t make it, Said yes and Said no work from the person page and the People row', async () => {
			await setMode('synced');
			// The made-up rows have no workbook row id, so the write is refused with a note, not a 403.
			expect((await post('cancel', 'b:conf')).thrown).toMatchObject(BACK);
			expect((await post('yes', 'b:pen')).thrown?.status).toBe(303);
			expect((await post('no', 'b:pen')).thrown?.status).toBe(303);
			const row = await outcome(async () => bookRoute.actions.cancel(await eventFor(db, orgId, { form: { booking: 'b:book', back: '/people?show=all' } })));
			expect(row.thrown).toMatchObject({ status: 303, location: '/people?show=all' });
		});

		test('a synced Coming is not written as confirmed', async () => {
			await setMode('synced');
			const e = await eventFor(db, orgId, { form: { booking: 'b:book', back: `/people/${AVERY}` } });
			expect((await outcome(async () => bookRoute.actions.confirm(e))).thrown?.status).toBe(303);
			expect(JSON.parse((e as { cookies: { get: (k: string) => string } }).cookies.get('vhq_flash')).words).toBe('You are booked. The shift is confirmed once your sheets are sorted out.');
			expect(await stateOf('b:book')).toBe('booked');
		});

		test('mirror refuses every answer with 403', async () => {
			for (const a of ['yes', 'no', 'cancel', 'confirm'] as const) expect((await post(a, 'b:pen')).thrown?.status).toBe(403);
		});

		test('+1 stays moved only', async () => {
			await setMode('synced');
			expect((await post('plusone', 'b:book')).thrown?.status).toBe(403);
		});
	});

	test('a pencilled shift reads Tentative', async () => {
		const t = textOf(await html());
		expect(t).toContain('Test Plaza, Wednesday, December 10, 10 am to noon Tentative');
		expect(t).not.toMatch(/pencilled/i);
	});

	test('history names who logged each line', async () => {
		await logContact(db, orgId, 'me@example.org', AVERY, 'talked');
		await logContact(db, orgId, 'sam@example.org', AVERY, 'texted');
		const h = (await personDetail(db, orgId, AVERY, 'America/New_York', 'me@example.org'))!.history;
		expect(h.filter((l) => l.by !== 'workbook').map((l) => l.by)).toEqual(['sam', 'you']);
		await db.insert(schema.member).values({ org_id: orgId, email: 'sam@example.org', role: 'organizer', name: 'Sam R' });
		expect((await personDetail(db, orgId, AVERY, 'America/New_York', 'me@example.org'))!.history[0].by).toBe('Sam R');
		await setMode('moved');
		const text = flat(await html());
		expect(text).toContain('logged by Sam R');
		expect(text).toContain('logged by me');
	});

	test('the workbook last contact shows once, as from the workbook, and not when a logged line has that date', async () => {
		await db.update(schema.person).set({ last_contact: '2025-12-01' }).where(eq(schema.person.source_key, AVERY));
		let h = (await personDetail(db, orgId, AVERY, 'America/New_York', 'me@example.org'))!.history;
		expect(h).toEqual([{ date: '2025-12-01', words: 'Last contact', by: 'workbook' }]);
		expect(flat(await html())).toContain('Dec 1 · Last contact · from the workbook');
		await db.update(schema.person).set({ last_contact: NOW.toISOString().slice(0, 10) }).where(eq(schema.person.source_key, AVERY));
		await logContact(db, orgId, 'me@example.org', AVERY, 'talked');
		h = (await personDetail(db, orgId, AVERY, 'America/New_York', 'me@example.org'))!.history;
		expect(h.map((l) => l.by)).toEqual(['you']);
	});

	test('a call logged at 9 pm local shows that day, not the next UTC day', async () => {
		// 9 pm on December 1 in New York is 02:00 UTC on December 2.
		await db.update(schema.person).set({ last_contact: null }).where(eq(schema.person.source_key, AVERY));
		await db.insert(schema.contact).values({ org_id: orgId, person_key: AVERY, at: new Date('2025-12-02T02:00:00Z'), kind: 'talked', by: 'me@example.org' });
		const h = (await personDetail(db, orgId, AVERY, 'America/New_York', 'me@example.org'))!.history;
		expect(h.map((l) => l.date)).toEqual(['2025-12-01']);
		expect(flat(await html())).toContain('Dec 1 · We talked');
		// The "You last talked" line on the page reads the same day.
		const event = await eventFor(db, orgId, { path: '/people/x', params: { key: AVERY } });
		expect(((await personRoute.load(event as never)) as { lastWords: string }).lastWords).toContain('Dec 1');
	});

	test('with 15 logged lines and a workbook line, History shows the 12 newest and still the workbook line', async () => {
		await db.update(schema.person).set({ last_contact: '2025-10-01' }).where(eq(schema.person.source_key, AVERY));
		for (let i = 0; i < 15; i++)
			await db.insert(schema.contact).values({ org_id: orgId, person_key: AVERY, at: new Date(Date.UTC(2025, 10, 1 + i, 15)), kind: 'texted', by: 'me@example.org' });
		const text = flat(await html());
		const lines = text.match(/(Nov|Oct) \d+ · [A-Za-z ]+ · (logged by \w+|from the workbook)/g) ?? [];
		expect(lines).toHaveLength(13);
		expect(lines[0]).toContain('Nov 15');
		expect(lines[11]).toContain('Nov 4');
		expect(lines[12]).toBe('Oct 1 · Last contact · from the workbook');
		expect(text).not.toContain('Nov 3 ·');
	});

});

describe('spots that fit', () => {
	const NEXT_FRI = '2025-12-12';
	beforeEach(async () => {
		await db.delete(schema.shift).where(eq(schema.shift.org_id, orgId));
	});

	test('spots that fit list up to 5 open spots, best fit first', async () => {
		await db.update(schema.place).set({ priority: false }).where(eq(schema.place.org_id, orgId));
		await db.delete(schema.priority_star).where(eq(schema.priority_star.org_id, orgId));
		// Avery: usual Thu, Fri; will go to Ward 6 (Example Market); free Thu and Fri the week of Dec 1.
		for (let i = 0; i < 7; i++) await shiftOn(`s:fri${i}`, '2025-12-05', `${String(8 + i).padStart(2, '0')}:00`, `${String(9 + i).padStart(2, '0')}:00`);
		await db.insert(schema.shift).values({ org_id: orgId, source_key: 's:market', source_row: 0, place_key: 'place:example market', date: NEXT_FRI, start_time: '09:00', end_time: '10:00', spots: 2 });
		await shiftOn('s:sun', '2025-12-07', '09:00', '10:00');
		const spots = await spotsFor(db, orgId, AVERY, TODAY, 'America/New_York');
		expect(spots).toHaveLength(5);
		expect(spots.map((s) => s.shiftKey)).not.toContain('s:sun');
		expect(spots[0].reasons.join(' ')).toContain('Free Fri mornings');
		const market = await spotsFor(db, orgId, AVERY, TODAY, 'America/New_York', { limit: 100 });
		const m = market.find((s) => s.shiftKey === 's:market')!;
		expect(m.reasons).toEqual(['Usually does Thu, Fri', 'Ward 6']);
		expect(market.findIndex((s) => s.shiftKey === 's:market')).toBeGreaterThan(0);
		expect(market.every((s, i) => i === 0 || market[i - 1].score >= s.score)).toBe(true);
	});

	test('a shift that has already started today is left out', async () => {
		await shiftOn('s:early', '2025-12-05', '08:00', '09:00');
		await shiftOn('s:late', '2025-12-05', '11:00', '12:00');
		// 10:30 am in New York on Friday, December 5: the 8 o'clock shift is under way, the 11 o'clock is not.
		const now = new Date('2025-12-05T15:30:00Z');
		const keys = (await spotsFor(db, orgId, AVERY, '2025-12-05', 'America/New_York', { now })).map((x) => x.shiftKey);
		expect(keys).toContain('s:late');
		expect(keys).not.toContain('s:early');
		// A group in another zone has a different clock: 10:30 in New York is 07:30 in Los Angeles, so neither has started.
		const la = (await spotsFor(db, orgId, AVERY, '2025-12-05', 'America/Los_Angeles', { now })).map((x) => x.shiftKey);
		expect(la).toEqual(expect.arrayContaining(['s:early', 's:late']));
	});

	test('a full spot, or one the person holds, is left out', async () => {
		await shiftOn('s:held', '2025-12-05', '09:00', '10:00');
		await book('b:held', AVERY, 's:held', 'booked');
		expect((await spotsFor(db, orgId, AVERY, TODAY, 'America/New_York')).map((s) => s.shiftKey)).toEqual([]);
	});

	test('no fitting spot says so on the person page', async () => {
		await shiftOn('s:sun', '2025-12-07', '09:00', '10:00');
		const event = await eventFor(db, orgId, { path: '/people/x', params: { key: AVERY } });
		const body = render(personPage as never, { props: { data: await personRoute.load(event as never), form: null } as never }).body;
		expect(body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')).toContain("No open spot fits Avery's free times in the next two weeks.");
	});

	test('the person page lists the spot, Put Avery here, and the link to every open spot', async () => {
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		await shiftOn('s:fri', '2025-12-05', '09:00', '10:00');
		const event = await eventFor(db, orgId, { path: '/people/x', params: { key: AVERY } });
		const body = render(personPage as never, { props: { data: await personRoute.load(event as never), form: null } as never }).body;
		expect(body).toContain(`/book?person=${encodeURIComponent(AVERY)}&amp;shift=s%3Afri`);
		expect(body).toContain('Put Avery here');
		expect(body).toContain('See every open spot, sorted by fit for Avery');
	});

	test('the booking screen with a person orders shifts by fit', async () => {
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		// At Test Plaza: Mon is no fit, Fri is a usual day and a free day.
		await shiftOn('s:mon', '2025-12-08', '09:00', '10:00');
		await shiftOn('s:fri', '2025-12-12', '09:00', '10:00');
		await shiftOn('s:tue', '2025-12-09', '09:00', '10:00');
		const place = (await bookRoute.load(await eventFor(db, orgId, { path: '/book', form: {} }).then((e: any) => ({ ...e, url: new URL('http://localhost/book?person=' + encodeURIComponent(AVERY) + '&place=place:test%20plaza') })))) as unknown as { shifts: { key: string }[] };
		expect(place.shifts.map((s) => s.key)).toEqual(['s:fri', 's:mon', 's:tue']);
		const all = (await bookRoute.load(await eventFor(db, orgId, { path: '/book' }).then((e: any) => ({ ...e, url: new URL('http://localhost/book?person=' + encodeURIComponent(AVERY)) })))) as unknown as { fits: { shiftKey: string }[] };
		expect(all.fits.map((f) => f.shiftKey)).toEqual(['s:fri']);
	});

	test('at least 16 priority spots show before any cap, ranked star then place ahead of ordinary spots', async () => {
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		await db.update(schema.place).set({ priority: false }).where(eq(schema.place.org_id, orgId));
		await db.delete(schema.priority_star).where(eq(schema.priority_star.org_id, orgId));
		// 18 priority spots on Avery's free Friday (2025-12-12): 8 ★ (Priority data) + 10 ◆ (Places.Priority), plus 3 non-priority higher-score/same-score spots.
		for (let i = 1; i <= 10; i++) {
			const placeKey = `place:priority place ${i}`;
			await db.insert(schema.place).values({ org_id: orgId, source_key: placeKey, source_row: 0, name: `Priority Place ${i}`, priority: true });
			await db.insert(schema.shift).values({ org_id: orgId, source_key: `s:p${i}`, source_row: 0, place_key: placeKey, date: NEXT_FRI, start_time: '09:00', end_time: '10:00', spots: 1 });
		}
		for (let i = 1; i <= 8; i++) {
			const placeKey = `place:star place ${i}`;
			await db.insert(schema.place).values({ org_id: orgId, source_key: placeKey, source_row: 0, name: `Star Place ${i}` });
			await db.insert(schema.priority_star).values({ org_id: orgId, place: `Star Place ${i}`, place_key: placeKey, date: NEXT_FRI, row_number: i });
			await db.insert(schema.shift).values({ org_id: orgId, source_key: `s:star${i}`, source_row: 0, place_key: placeKey, date: NEXT_FRI, start_time: '09:00', end_time: '10:00', spots: 1 });
		}
		for (let i = 1; i <= 3; i++) {
			await shiftOn(`s:reg${i}`, '2025-12-05', `${String(9 + i).padStart(2, '0')}:00`, `${String(10 + i).padStart(2, '0')}:00`);
		}
		const spots = await spotsFor(db, orgId, AVERY, TODAY, 'America/New_York');
		expect(spots).toHaveLength(18);
		expect(spots.slice(0, 8).every((s) => s.priority === 'star')).toBe(true);
		expect(spots.slice(8, 18).every((s) => s.priority === 'place')).toBe(true);
		const bookData = (await bookRoute.load(await eventFor(db, orgId, { path: '/book' }).then((e: any) => ({ ...e, url: new URL('http://localhost/book?person=' + encodeURIComponent(AVERY)) })))) as unknown as { fits: { shiftKey: string; priority: string | null }[] };
		expect(bookData.fits.filter((f) => f.priority !== null)).toHaveLength(18);
		expect(bookData.fits.slice(0, 8).every((f) => f.priority === 'star')).toBe(true);
		expect(bookData.fits.slice(8, 18).every((f) => f.priority === 'place')).toBe(true);
	});
});

describe('Reviewed: a new sign-up is held until an organizer looks at it', () => {
	const personOf = async (key: string) => (await db.select().from(schema.person).where(eq(schema.person.source_key, key)))[0];
	const signUp = async (key: string, tab: string) => {
		await db.insert(schema.person).values({ org_id: orgId, source_key: key, source_row: 0, name: 'Taylor Made', email: 'taylor@example.org', source_tab: tab, is_new: true });
		return personOf(key);
	};

	test('a person an organizer adds is not held', async () => {
		const added = await addPerson(db, orgId, 'o@example.org', { name: 'Robin Made', email: 'robin@example.org' });
		expect(isHeld(await personOf(added.key))).toBe(false);
	});

	test('someone from the Onboarding form or the sign-up page is held; one from People is not', async () => {
		expect(isHeld(await signUp('email:t1@example.org', 'Signups'))).toBe(true);
		expect(isHeld(await signUp('email:t2@example.org', 'Form responses (raw)'))).toBe(true);
		expect(isHeld(await signUp('email:t3@example.org', 'Sign-up page'))).toBe(true);
		expect(isHeld(await signUp('email:t4@example.org', 'Imported list'))).toBe(false);
		expect(isHeld(await personOf(AVERY))).toBe(false);
	});

	test('Mark reviewed lets them through, records who, and Undo holds them again', async () => {
		await signUp('email:t1@example.org', 'Signups');
		const done = await markReviewed(db, orgId, 'dana@example.org', 'email:t1@example.org');
		expect(done?.words).toBe('Saved. Marked Taylor M. reviewed.');
		const after = await personOf('email:t1@example.org');
		expect(isHeld(after)).toBe(false);
		expect(after.reviewed_by).toBe('dana@example.org');
		expect(after.reviewed_at).toBeInstanceOf(Date);
		expect(await markReviewed(db, orgId, 'dana@example.org', 'email:nobody@example.org')).toBeNull();

		expect(await undo(db, orgId, done!.change!, 'dana@example.org')).toMatchObject({ ok: true });
		const undone = await personOf('email:t1@example.org');
		expect(isHeld(undone)).toBe(true);
		expect(undone.reviewed_at).toBeNull();
		expect(undone.reviewed_by).toBeNull();
	});

	test('a second mark writes nothing and keeps the first reviewer', async () => {
		await signUp('email:t1@example.org', 'Signups');
		const first = await markReviewed(db, orgId, 'dana@example.org', 'email:t1@example.org');
		const at = (await personOf('email:t1@example.org')).reviewed_at;
		const changes = (await db.select().from(schema.change)).length;
		const again = await markReviewed(db, orgId, 'lea@example.org', 'email:t1@example.org');
		expect(again).toEqual({ words: 'Taylor M. is already reviewed.' });
		const after = await personOf('email:t1@example.org');
		expect(after.reviewed_by).toBe('dana@example.org');
		expect(after.reviewed_at).toEqual(at);
		expect((await db.select().from(schema.change)).length).toBe(changes);
		// The first mark still undoes cleanly.
		expect(await undo(db, orgId, first!.change!, 'dana@example.org')).toMatchObject({ ok: true });
		expect(isHeld(await personOf('email:t1@example.org'))).toBe(true);
	});

	test('the person page offers Mark reviewed as its one primary action while held, and not after', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		await signUp('email:t1@example.org', 'Signups');
		const html = async () => {
			const event = await eventFor(db, orgId, { path: '/people/x', params: { key: 'email:t1@example.org' } });
			return render(personPage as never, { props: { data: await personRoute.load(event as never), form: null } as never }).body;
		};
		const held = await html();
		expect(held).toContain('Mark reviewed');
		expect(held.match(/key-primary/g)).toHaveLength(1);
		const event = await eventFor(db, orgId, { path: '/people/x', params: { key: 'email:t1@example.org' }, form: {} });
		expect((await outcome(() => personRoute.actions.reviewed(event as never))).thrown).toMatchObject({ status: 303 });
		expect(await html()).not.toContain('Mark reviewed');
	});
});

describe('Away until on People', () => {
	const serialOf = (iso: string) => (Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000;

	test('a People grid with Away until = 2026-12-20 gives awayUntil: "2026-12-20"', () => {
		const wb = withExtraColumn(makeWorkbook(), 'People', 'Away until', 6);
		wb['People'][1][6] = serialOf('2026-12-20');
		const located = locate(wb);
		expect(located.ok).toBe(true);
		if (!located.ok) return;
		const { rows } = parsePeople(wb['People'], located.columns.people);
		expect(rows[0].awayUntil).toBe('2026-12-20');
	});

	test('a People grid without Away until gives awayUntil: null', () => {
		const wb = makeWorkbook();
		const located = locate(wb);
		expect(located.ok).toBe(true);
		if (!located.ok) return;
		const { rows } = parsePeople(wb['People'], located.columns.people);
		expect(rows[0].awayUntil).toBeNull();
	});
});
