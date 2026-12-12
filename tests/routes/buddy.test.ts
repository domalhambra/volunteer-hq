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
import { BUDDY_PAIR, saveBuddyRequest } from '../../src/lib/server/app/buddy';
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
/** Sets a Requested buddy the way an organizer does on the person page. */
const save = async (key: string, form: { buddy: string }) => {
	const group = (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
	return saveBuddyRequest(db, group, key, form.buddy, 'organizer@example.org');
};
const page = async (key: string) => {
	const token = await personToken(db, orgId, key);
	return mine.load(await eventFor(db, orgId, { params: { token }, path: `/v/${token}` }));
};

describe('Named friend box is gone from the Volunteer Scheduling Page (D6, 2026-12-09; Yes/No restored 2026-12-11)', () => {
	test('the page shows no friend-name box and no "asked to go out with you", and the buddy action is gone', async () => {
		const devon = (await nameOf(DEVON)).name!;
		await save(BLAKE, { buddy: devon });
		await placePerson(db, orgId, 'America/New_York', { personKey: BLAKE, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		for (const key of [BLAKE, DEVON]) {
			const data = await page(key);
			expect(data).not.toHaveProperty('buddyAsks');
			expect(data).not.toHaveProperty('hasBuddyRequest');
			const body = render(minePage as never, { props: { data, form: null } as never }).body;
			expect(body).not.toContain('asked to go out with you');
			expect(body).not.toContain('action="?/buddy"');
		}
		expect(Object.keys(mine.actions)).not.toContain('buddy');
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

	test('Check and book asks it, with no name box (Dom, 2026-12-09: a typed buddy name is dropped)', async () => {
		const token = await personToken(db, orgId, DEVON);
		const data = await mine.load(await eventFor(db, orgId, { params: { token }, path: `/v/${token}?pick=${encodeURIComponent(PLAZA_FRI)}&step=check` }));
		const body = render(minePage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain('If somebody is available, would you like to be paired with a buddy?');
		expect(body).toMatch(/for="buddy-yes">Yes<\/label>/);
		expect(body).toMatch(/for="buddy-no">No<\/label>/);
		expect(body).not.toContain('Wants Buddy');
		expect(body).not.toContain('No Buddy Wanted');
		expect(body).toMatch(/id="buddy-help">If another volunteer is free for the same shift, we(&#39;|')ll try to pair you up\.<\/p>/);
		expect(body).toMatch(/aria-describedby="buddy-help"/);
		expect(body).toMatch(/name="buddy" value="yes"/);
		expect(body).toMatch(/name="buddy" value="no"/);
		expect(body).not.toContain('Anyone in mind?');
		expect(body).not.toMatch(/name="mate"/);
	});

	test('Yes books and saves the answer, thanks with the pair line, and a posted name is ignored', async () => {
		await save(BLAKE, { buddy: 'Sammy S.' });
		const devon = (await nameOf(DEVON)).name!;
		const r = await book(BLAKE, { pick: [PLAZA_FRI], buddy: 'yes', mate: ` ${devon} ` });
		expect(r.thrown).toMatchObject({ status: 303 });
		expect(noteOf(r)).toBe(BUDDY_PAIR);
		expect((await bookingOf(BLAKE))?.wants_buddy).toBe(true);
		// An organizer's Requested buddy stays; a name posted at booking never replaces it.
		expect((await nameOf(BLAKE)).requested_buddy).toBe('Sammy S.');
	});

	test('No saves No and leaves any name alone', async () => {
		await book(DEVON, { pick: [PLAZA_FRI], buddy: 'no', mate: 'Ignored Name' });
		expect((await bookingOf(DEVON))?.wants_buddy).toBe(false);
		expect((await nameOf(DEVON)).requested_buddy).toBeNull();
	});

	test('no answer books as before, with nothing saved for it', async () => {
		const r = await book(DEVON, { pick: [PLAZA_FRI] });
		expect(noteOf(r)).toBe('');
		expect((await bookingOf(DEVON))?.wants_buddy).toBeNull();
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

	test('P-6: neither buddy radio option is checked by default even when People has a saved preference', async () => {
		await db.update(schema.person).set({ wants_buddy: true }).where(eq(schema.person.source_key, DEVON));
		const token = await personToken(db, orgId, DEVON);
		const data = await mine.load(await eventFor(db, orgId, { params: { token }, path: `/v/${token}?pick=${encodeURIComponent(PLAZA_FRI)}&step=check` }));
		const body = render(minePage as never, { props: { data, form: null } as never }).body;
		expect(body).not.toMatch(/id="buddy-yes"[^>]*checked/);
		expect(body).not.toMatch(/id="buddy-no"[^>]*checked/);
		// Leaving the question unanswered books with wants_buddy null and leaves People's saved preference alone.
		await book(DEVON, { pick: [PLAZA_FRI] });
		expect((await bookingOf(DEVON))?.wants_buddy).toBeNull();
		expect((await nameOf(DEVON)).wants_buddy).toBe(true);
	});
});
