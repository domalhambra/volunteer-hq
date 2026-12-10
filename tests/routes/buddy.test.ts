import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, outcome } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as mine from '../../src/routes/(public)/v/[token]/+page.server';
import minePage from '../../src/routes/(public)/v/[token]/+page.svelte';
import { render } from 'svelte/server';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken } from '../../src/lib/server/app/tokens';
import { BUDDY_PAIR, BUDDY_THANKS } from '../../src/lib/server/app/buddy';
import { placePerson } from '../../src/lib/server/app/book';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const BLAKE = 'email:blake@example.org';
const DEVON = 'email:devon@example.org';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await moveOver(db, orgId, new Date());
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const nameOf = async (key: string) => (await db.select().from(schema.person).where(eq(schema.person.source_key, key)))[0];
const save = async (key: string, form: Record<string, string>) => {
	const token = await personToken(db, orgId, key);
	return outcome(async () => mine.actions.buddy(await eventFor(db, orgId, { params: { token }, path: `/v/${token}`, form })));
};
const page = async (key: string) => {
	const token = await personToken(db, orgId, key);
	return (await mine.load(await eventFor(db, orgId, { params: { token }, path: `/v/${token}` }))) as {
		buddyAsks: { first: string; shiftKey: string; words: string; open: number }[];
		hasBuddyRequest: boolean;
	};
};
const doneWords = (r: Awaited<ReturnType<typeof save>>) =>
	decodeURIComponent(new URL(`http://x${(r.thrown as { location: string }).location}`).searchParams.get('done') ?? '');

describe('Requested buddy on the own link', () => {
	test('a matching name and a name that matches no one get the same thanks', async () => {
		const devon = (await nameOf(DEVON)).name!;
		const a = await save(BLAKE, { buddy: `  ${devon.toLowerCase()} ` });
		expect(doneWords(a)).toBe(BUDDY_THANKS);
		expect((await nameOf(BLAKE)).requested_buddy).toBe(devon.toLowerCase());
		const b = await save(BLAKE, { buddy: 'Sammy S.' });
		expect(doneWords(b)).toBe(BUDDY_THANKS);
		expect((await nameOf(BLAKE)).requested_buddy).toBe('Sammy S.');
	});

	test('blank is refused; Remove my request clears it', async () => {
		expect((await save(BLAKE, { buddy: '   ' })).returned).toMatchObject({ status: 400 });
		await save(BLAKE, { buddy: 'Sammy S.' });
		expect((await page(BLAKE)).hasBuddyRequest).toBe(true);
		const token = await personToken(db, orgId, BLAKE);
		const data = await mine.load(await eventFor(db, orgId, { params: { token }, path: `/v/${token}` }));
		const body = render(minePage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain('We have your buddy request. To change it, type a different name and tap Save.');
		expect(body).toContain('Remove my request');
		expect(body).not.toContain('Sammy');
		await save(BLAKE, { clear: '1' });
		expect((await nameOf(BLAKE)).requested_buddy).toBeNull();
		expect((await page(BLAKE)).hasBuddyRequest).toBe(false);
	});

	test("the asker's own page never shows the name typed or any other name", async () => {
		const devon = (await nameOf(DEVON)).name!;
		await save(BLAKE, { buddy: devon });
		const data = JSON.stringify(await page(BLAKE));
		expect(data).not.toContain(devon);
		expect(data).not.toContain(devon.split(' ')[0]);
	});

	test("the buddy's page names the asker by first name, on a shift with a spot to take", async () => {
		const devon = (await nameOf(DEVON)).name!;
		const blake = (await nameOf(BLAKE)).name!;
		expect((await page(DEVON)).buddyAsks).toEqual([]);
		await save(BLAKE, { buddy: devon });
		// Blake's seeded shifts are full: nothing to take, so nothing shows.
		expect((await page(DEVON)).buddyAsks).toEqual([]);
		const placed = await placePerson(db, orgId, 'America/New_York', { personKey: BLAKE, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		expect(placed.ok).toBe(true);
		const asks = (await page(DEVON)).buddyAsks;
		expect(asks.map((a) => a.shiftKey)).toEqual([PLAZA_FRI]);
		for (const a of asks) {
			expect(a.first).toBe(blake.split(' ')[0]);
			expect(a.words).toMatch(/^Test Plaza, /);
			expect(JSON.stringify(a)).not.toContain(blake);
			expect(a.open).toBeGreaterThan(0);
		}
	});

	test('a name that matches no one shows on no one\'s page', async () => {
		await placePerson(db, orgId, 'America/New_York', { personKey: BLAKE, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		await save(BLAKE, { buddy: 'Sammy S.' });
		for (const key of [DEVON, 'email:avery@example.org', 'email:casey@example.org']) {
			expect((await page(key)).buddyAsks).toEqual([]);
		}
	});
});

describe('Requested buddy for organizers (moved group)', () => {
	const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];

	test('a name that matches no one is a needs-you item with Pick the right person and Add them to People', async () => {
		const { needsFor } = await import('../../src/lib/server/app/needs');
		await save(BLAKE, { buddy: 'Sammy S.' });
		const items = (await needsFor(db, await group(), new Date())).items.filter((i) => i.kind === 'buddy');
		const blake = (await nameOf(BLAKE)).name!;
		expect(items).toHaveLength(1);
		expect(items[0].words).toBe(`${blake} asked for a buddy named "Sammy S." No one on People has that name.`);
		expect(items[0].actions.map((a) => a.label)).toEqual(['Pick the right person', 'Add them to People']);
		expect(items[0].actions[1]).toMatchObject({ href: expect.stringContaining('/people/new?name=Sammy%20S.') });
	});

	test('a matched name is no item, and fixing the name clears the item', async () => {
		const { needsFor } = await import('../../src/lib/server/app/needs');
		await save(BLAKE, { buddy: 'Sammy S.' });
		await save(BLAKE, { buddy: (await nameOf(DEVON)).name! });
		expect((await needsFor(db, await group(), new Date())).items.filter((i) => i.kind === 'buddy')).toEqual([]);
	});

	test('the schedule shows "with <first>" on the asker\'s row, and the booking offer names the buddy', async () => {
		const { describeShiftByKey } = await import('../../src/lib/server/app/schedule');
		const { buddyOffer } = await import('../../src/lib/server/app/buddy');
		const devon = (await nameOf(DEVON)).name!;
		await save(BLAKE, { buddy: devon });
		await placePerson(db, orgId, 'America/New_York', { personKey: BLAKE, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		const s = await describeShiftByKey(db, orgId, PLAZA_FRI, 'America/New_York');
		expect(s!.people.find((p) => p.personKey === BLAKE)!.buddy).toBe(devon.split(' ')[0]);
		const offer = await buddyOffer(db, await group(), BLAKE, PLAZA_FRI, '/schedule');
		expect(offer).toMatchObject({ book: { label: `Book ${devon.split(' ')[0]} too`, person: DEVON, shift: PLAZA_FRI } });
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		expect((await buddyOffer(db, await group(), BLAKE, PLAZA_FRI, '/schedule'))!.words).toContain('is on this shift too');
	});

	test('no offer when the request matches no one', async () => {
		const { buddyOffer } = await import('../../src/lib/server/app/buddy');
		await save(BLAKE, { buddy: 'Sammy S.' });
		expect(await buddyOffer(db, await group(), BLAKE, PLAZA_FRI, '/schedule')).toBeNull();
	});
});

describe('Want a buddy? when booking (2026-12-07 call)', () => {
	const book = async (key: string, form: Record<string, string | string[]>) => {
		const token = await personToken(db, orgId, key);
		return outcome(async () => mine.actions.book((await eventFor(db, orgId, { params: { token }, path: `/v/${token}`, form })) as never));
	};
	const noteOf = (r: Awaited<ReturnType<typeof book>>) =>
		new URL(`http://x${(r.thrown as { location: string }).location}`).searchParams.get('note') ?? '';
	const bookingOf = async (key: string) =>
		(await db.select().from(schema.booking).where(eq(schema.booking.person_key, key))).find((b) => b.shift_key === PLAZA_FRI);

	test('Check and book asks it, with the optional name box after Yes', async () => {
		const token = await personToken(db, orgId, DEVON);
		const data = await mine.load(await eventFor(db, orgId, { params: { token }, path: `/v/${token}?pick=${encodeURIComponent(PLAZA_FRI)}&step=check` }));
		const body = render(minePage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain('If somebody is available, would you prefer to go with a buddy or alone?');
		expect(body).toContain('With a buddy<');
		expect(body).toContain('Alone<');
		expect(body).toMatch(/name="buddy" value="yes"/);
		expect(body).toMatch(/name="buddy" value="no"/);
		expect(body).toContain('Anyone in mind?');
		expect(body).toContain('(optional)');
		expect(body).toMatch(/id="mate" name="mate"/);
	});

	test('Yes with a name books, saves the answer and the Requested buddy, and thanks the same way matched or not', async () => {
		const devon = (await nameOf(DEVON)).name!;
		const r = await book(BLAKE, { pick: [PLAZA_FRI], buddy: 'yes', mate: ` ${devon} ` });
		expect(r.thrown).toMatchObject({ status: 303 });
		expect(noteOf(r)).toBe(BUDDY_THANKS);
		expect((await bookingOf(BLAKE))?.wants_buddy).toBe(true);
		expect((await nameOf(BLAKE)).requested_buddy).toBe(devon);
		// The match still shows only on the buddy's scheduling link, by the asker's first name.
		expect((await page(DEVON)).buddyAsks.map((a) => a.shiftKey)).toEqual([PLAZA_FRI]);
		expect(JSON.stringify(await page(BLAKE))).not.toContain(devon);
	});

	test('Yes with no name keeps any earlier request; No saves No and leaves the name alone', async () => {
		await save(BLAKE, { buddy: 'Sammy S.' });
		const r = await book(BLAKE, { pick: [PLAZA_FRI], buddy: 'yes', mate: '  ' });
		expect(noteOf(r)).toBe(BUDDY_PAIR);
		expect((await bookingOf(BLAKE))?.wants_buddy).toBe(true);
		expect((await nameOf(BLAKE)).requested_buddy).toBe('Sammy S.');
		await book(DEVON, { pick: [PLAZA_FRI], buddy: 'no', mate: 'Ignored Name' });
		expect((await bookingOf(DEVON))?.wants_buddy).toBe(false);
		expect((await nameOf(DEVON)).requested_buddy).toBeNull();
	});

	test('no answer books as before, with nothing saved for it', async () => {
		const r = await book(DEVON, { pick: [PLAZA_FRI] });
		expect(noteOf(r)).toBe('');
		expect((await bookingOf(DEVON))?.wants_buddy).toBeNull();
	});

	test('a name that matches no one goes to organizers, never to a volunteer', async () => {
		const { needsFor } = await import('../../src/lib/server/app/needs');
		await book(BLAKE, { pick: [PLAZA_FRI], buddy: 'yes', mate: 'Sammy S.' });
		const group = (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
		expect((await needsFor(db, group, new Date())).items.filter((i) => i.kind === 'buddy')).toHaveLength(1);
		for (const key of [DEVON, 'email:avery@example.org', 'email:casey@example.org']) expect((await page(key)).buddyAsks).toEqual([]);
	});

	test('organizers see Wants a buddy on the schedule row and the person page', async () => {
		const { describeShiftByKey } = await import('../../src/lib/server/app/schedule');
		await book(DEVON, { pick: [PLAZA_FRI], buddy: 'yes' });
		const s = await describeShiftByKey(db, orgId, PLAZA_FRI, 'America/New_York');
		expect(s!.people.find((p) => p.personKey === DEVON)!.wantsBuddy).toBe(true);
		const person = await import('../../src/routes/(app)/people/[key]/+page.server');
		const data = (await person.load(await eventFor(db, orgId, { params: { key: DEVON }, path: `/people/${encodeURIComponent(DEVON)}` }))) as { buddy: { wantsOn: { words: string }[] } };
		expect(data.buddy.wantsOn.map((w) => w.words)).toEqual([expect.stringMatching(/^Test Plaza, /)]);
	});
});
