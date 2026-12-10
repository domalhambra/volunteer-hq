import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { timesFit } from '../../src/lib/schedule/fit';
import { whoFits } from '../../src/lib/server/app/refill';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor } from '../helpers/event';
import { elements } from '../helpers/html';

/** Whether, in the words, `second` comes after `first`. */
const after = (t: string, first: string, second: string) => t.indexOf(first) > -1 && t.indexOf(second, t.indexOf(first) + first.length) > -1;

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

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('whoFits counts today in the group\'s zone', () => {
	test('a pencilled shift dated today does not clear New at 9 pm in New York', async () => {
		// 9 pm Wednesday December 3 in New York is already December 4 in UTC.
		const late = new Date('2025-12-04T02:00:00Z');
		await db.update(schema.person).set({ is_new: true }).where(eq(schema.person.source_key, AVERY));
		await db.delete(schema.contact).where(eq(schema.contact.person_key, AVERY));
		await db.delete(schema.booking).where(eq(schema.booking.person_key, AVERY));
		await db.insert(schema.shift).values({ org_id: orgId, source_key: 'shift:today', source_row: 0, place_key: 'place:test plaza', date: '2025-12-03', start_time: '18:00', end_time: '20:00', spots: 2 });
		await db.insert(schema.booking).values({ org_id: orgId, source_key: 'b:today', source_row: 0, person_key: AVERY, shift_key: 'shift:today', state: 'pencilled', source: 'organizer' });
		const found = (await whoFits(db, orgId, PLAZA_FRI, 'America/New_York', { now: late }))!;
		const avery = [...found.strong, ...found.could, ...found.other].find((f) => f.key === AVERY);
		expect(avery?.isNew).toBe(true);
	});
});

describe('who cancelled, when, and why', () => {
	test('opened: the latest cancelled booking on the shift', async () => {
		await cancel('sick');
		const found = await whoFits(db, orgId, PLAZA_FRI, 'America/New_York');
		expect(found?.opened).toEqual({ who: 'Avery E.', when: CANCELLED_AT, why: 'sick' });
	});

	test('a swap is an open spot with no name, and a real cancel still names its person', async () => {
		await cancel('moved house');
		await db.update(schema.booking).set({ cancel_reason: 'swapped' }).where(and(eq(schema.booking.person_key, AVERY), eq(schema.booking.shift_key, PLAZA_FRI)));
		const found = await whoFits(db, orgId, PLAZA_FRI, 'America/New_York');
		expect(found?.opened).toEqual({ who: null, when: CANCELLED_AT, why: null });
		const data = (await refill.load(await eventFor(db, orgId, { path: `/refill?shift=${encodeURIComponent(PLAZA_FRI)}` }))) as { opened: string | null };
		expect(data.opened).toBe('This spot opened yesterday at 5:20 pm.');
		expect(data.opened).not.toContain('Avery');
		// A real cancel on the same shift, earlier than the swap, is the one named.
		await db.insert(schema.booking).values({ org_id: orgId, source_key: 'b:other', source_row: 0, person_key: 'email:blake@example.org', shift_key: PLAZA_FRI, state: 'cancelled', answered_at: new Date('2025-12-04T20:00:00Z'), notes: 'sick' });
		const both = await whoFits(db, orgId, PLAZA_FRI, 'America/New_York');
		expect(both?.opened).toMatchObject({ who: 'Blake S.', why: 'sick' });
	});

	test('an empty note is no reason', async () => {
		await cancel('  ');
		expect((await whoFits(db, orgId, PLAZA_FRI, 'America/New_York'))?.opened?.why).toBeNull();
	});

	test('no cancelled booking: opened is null', async () => {
		expect((await whoFits(db, orgId, PLAZA_FRI, 'America/New_York'))?.opened).toBeNull();
	});

	test('the page leads with the sentence', async () => {
		await cancel('sick');
		const data = await refill.load(await eventFor(db, orgId, { path: `/refill?shift=${encodeURIComponent(PLAZA_FRI)}` }));
		expect((data as { opened: string | null }).opened).toBe('Avery E. cancelled yesterday at 5:20 pm: sick.');
		const t = text(render(refillPage as never, { props: { data, form: null } as never }).body);
		expect(t).toContain('Avery E. cancelled yesterday at 5:20 pm: sick.');
		expect(t.indexOf('Avery E. cancelled')).toBeLessThan(t.indexOf('Strong fit'));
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
		const found = await whoFits(db, orgId, PLAZA_FRI, 'America/New_York');
		expect([...found!.strong, ...found!.could, ...found!.other].find((f) => f.key === AVERY)?.reasons).toContain('Usually does Every day');
	});
});

const SAT_8AM = 'shift:place:sample library:2025-12-06:08:00-10:00';
const LIBRARY_SAT = { source_key: SAT_8AM, source_row: 0, place_key: 'place:sample library', date: '2025-12-06', start_time: '08:00', end_time: '10:00', spots: 2 };

async function addPerson(key: string, name: string, o: { days?: string[]; times?: string; usual?: string; quadrant?: string; isNew?: boolean } = {}) {
	await db.insert(schema.person).values({ org_id: orgId, source_key: key, source_row: 0, name, phone: '202-555-0100', home_quadrant: o.quadrant ?? null, usual_days: o.usual ?? null, is_new: o.isNew ?? false });
	if (o.days)
		await db.insert(schema.availability).values({
			org_id: orgId,
			source_key: `avail:${key}`,
			source_row: 0,
			person_key: key,
			week_of: '2025-12-01',
			times_they_can_do: o.times ?? null,
			...Object.fromEntries(o.days.map((d) => [d, true]))
		});
}
const group = async (key: string, now = new Date()) => {
	const f = (await whoFits(db, orgId, key, 'America/New_York', { today: '2025-12-05', now }))!;
	const names = (l: { name: string }[]) => l.map((x) => x.name);
	return { strong: names(f.strong), could: names(f.could), other: names(f.other), found: f };
};

test.each([
	['Mornings', '08:00', true],
	['Mornings', '12:00', false],
	['Afternoons', '12:00', true],
	['Afternoons', '17:00', false],
	['Evenings', '17:00', true],
	['Any time', '06:00', true],
	['Weekends', '19:00', true],
	['', '10:00', true],
	['after work', '10:00', true]
])('timesFit(%s, %s) is %s', (times, start, want) => expect(timesFit(times, start)).toBe(want));

describe('three groups', () => {
	beforeEach(async () => {
		await db.update(schema.person).set({ archived: true }).where(eq(schema.person.org_id, orgId));
		await db.insert(schema.shift).values({ org_id: orgId, ...LIBRARY_SAT });
	});

	test('strong fit: free that day at a fitting time', async () => {
		await addPerson('p:lane', 'Lane Mockridge', { days: ['sat'], times: 'Mornings' });
		await addPerson('p:any', 'Sage Byname', { days: ['sat'], times: 'Any time' });
		await addPerson('p:blank', 'Kai Blank', { days: ['sat'] });
		expect((await group(SAT_8AM)).strong).toEqual(['Kai Blank', 'Lane Mockridge', 'Sage Byname']);
	});

	test('reasons read as one line: Free Sat mornings · Usually does Sat · SE', async () => {
		await addPerson('p:all', 'All Reasons', { days: ['sat'], times: 'Mornings', usual: 'Sat', quadrant: 'SE' });
		const f = (await group(SAT_8AM)).found.strong.find((x) => x.name === 'All Reasons')!;
		expect(f.reasons.join(' · ')).toBe('Free Sat mornings · Usually does Sat · SE');
	});

	test('free that day at another time, or a usual day, could work', async () => {
		await addPerson('p:aft', 'Blake Afternoon', { days: ['sat'], times: 'Afternoons' });
		await addPerson('p:usual', 'Yael Usual', { usual: 'Sat' });
		const g = await group(SAT_8AM);
		expect(g.could).toEqual(['Blake Afternoon', 'Yael Usual']);
		expect(g.strong).toEqual([]);
	});

	test('only the part of town or only New is everyone else', async () => {
		await addPerson('p:town', 'Town Only', { quadrant: 'SE' });
		await addPerson('p:new', 'New Only', { isNew: true });
		const g = await group(SAT_8AM);
		expect(g.other).toEqual(['Town Only', 'New Only']);
		expect(g.strong.concat(g.could)).toEqual([]);
	});

	test("can't help now in the last 14 days goes last in everyone else; 15 days ago it is back in its tier", async () => {
		await addPerson('p:no', 'Ames Recent', { days: ['sat'], times: 'Mornings' });
		await addPerson('p:old', 'Bryn Older', { days: ['sat'], times: 'Mornings' });
		await addPerson('p:town', 'Zed Town', { quadrant: 'SE' });
		const now = new Date('2025-12-05T14:00:00Z');
		await db.insert(schema.contact).values([
			{ org_id: orgId, person_key: 'p:no', at: new Date('2025-11-22T14:00:00Z'), kind: 'cant-help', by: 'me' },
			{ org_id: orgId, person_key: 'p:old', at: new Date('2025-11-20T13:00:00Z'), kind: 'cant-help', by: 'me' }
		]);
		const g = await group(SAT_8AM, now);
		expect(g.other).toEqual(['Zed Town', 'Ames Recent']);
		expect(g.strong).toEqual(['Bryn Older']);
	});

	test('a pencilled person is first in their group', async () => {
		await addPerson('p:a', 'Aaron First', { days: ['sat'], times: 'Mornings' });
		await addPerson('p:z', 'Zora Pencilled', { days: ['sat'] });
		await db.insert(schema.booking).values({ org_id: orgId, source_key: 'b:z', source_row: 0, person_key: 'p:z', shift_key: SAT_8AM, state: 'pencilled' });
		expect((await group(SAT_8AM)).strong).toEqual(['Zora Pencilled', 'Aaron First']);
	});

	test('the New tag clears with a logged contact, as on People', async () => {
		await addPerson('p:new', 'Newton New', { days: ['sat'], isNew: true });
		expect((await group(SAT_8AM)).found.strong[0].isNew).toBe(true);
		await db.insert(schema.contact).values({ org_id: orgId, person_key: 'p:new', at: new Date(), kind: 'talked', by: 'me' });
		expect((await group(SAT_8AM)).found.strong[0].isNew).toBe(false);
	});
});

describe('the page', () => {
	const path = `/refill?shift=${encodeURIComponent(SAT_8AM)}`;
	const draw = async (mode?: 'mirror' | 'synced' | 'moved') => {
		if (mode) await db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
		const data = await refill.load(await eventFor(db, orgId, { path }));
		return { data, t: text(render(refillPage as never, { props: { data, form: null } as never }).body) };
	};
	beforeEach(async () => {
		await db.update(schema.person).set({ archived: true }).where(eq(schema.person.org_id, orgId));
		await db.insert(schema.shift).values({ org_id: orgId, ...LIBRARY_SAT });
		await addPerson('p:wren', 'Wren Booked', { days: ['mon'], usual: 'Mon', isNew: false });
		await db.insert(schema.booking).values({ org_id: orgId, source_key: 'b:wren', source_row: 0, person_key: 'p:wren', shift_key: SAT_8AM, state: 'cancelled', answered_at: CANCELLED_AT, notes: 'sick' });
		await addPerson('p:lane', 'Lane Mockridge', { days: ['sat'], times: 'Mornings', quadrant: 'SE' });
	});

	test('the heading names the place and the spots', async () => {
		const { t } = await draw('moved');
		expect(t).toContain('Fill 2 spots at Sample Library');
		expect(t).toContain('SE.');
		expect(t).toContain('Wren B. cancelled yesterday at 5:20 pm: sick.');
		expect(t).toContain('Nobody else is on this shift.');
	});

	test('could work shows 4 and a Show more fold', async () => {
		for (let i = 0; i < 6; i++) await addPerson(`p:c${i}`, `Could ${String.fromCharCode(65 + i)}`, { usual: 'Sat' });
		const { t } = await draw('moved');
		expect(t).toContain('Show 2 more who could work');
		expect(t).not.toContain('Show 1 more');
	});

	test('a pencilled person on the shift reads tentative, never pencilled in', async () => {
		await db.insert(schema.booking).values({ org_id: orgId, source_key: 'b:lane', source_row: 0, person_key: 'p:lane', shift_key: SAT_8AM, state: 'pencilled', source: 'organizer' });
		const { data, t } = await draw('moved');
		expect((data as { state: string }).state).toBe('Lane M. is tentative.');
		expect(t).not.toContain('pencilled');
	});

	test("Refill shows each person's sheet tag on this shift", async () => {
		await db.insert(schema.booking).values({ org_id: orgId, source_key: 'b:lane', source_row: 0, person_key: 'p:lane', shift_key: SAT_8AM, state: 'pencilled', source: 'organizer' });
		// With the petition off no tag shows.
		const off = await draw('moved');
		expect(off.t).toContain('Lane M. is tentative.');
		expect(off.t).not.toMatch(/No sheets assigned|Shift soon, no sheets/);
		// On, the tag follows the status word. The shift is tomorrow, so the tag is the red one.
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const { data, t } = await draw('moved');
		type OnShift = { onShift: { short: string; status: string; sheet: { words: string } | null }[] };
		expect((data as OnShift).onShift).toEqual([expect.objectContaining({ short: 'Lane M.', status: 'tentative', sheet: { words: 'Shift soon, no sheets', tone: 'act' } })]);
		expect(after(t, 'Lane M. is tentative', 'Shift soon, no sheets')).toBe(true);
		await db.insert(schema.sheet_plan).values({ org_id: orgId, booking_key: 'b:lane', person_key: 'p:lane', shift_key: SAT_8AM, answered_at: CANCELLED_AT, answered_by: 'dana@example.org', has: 'print' });
		const printed = await draw('moved');
		expect((printed.data as OnShift).onShift.map((p) => p.sheet?.words)).toEqual(['Prints their own']);
		expect(after(printed.t, 'Lane M. is tentative', 'Prints their own')).toBe(true);
	});

	test('New is the New tag, not a pill', async () => {
		await db.update(schema.person).set({ is_new: true }).where(eq(schema.person.source_key, 'p:lane'));
		await db.delete(schema.contact).where(eq(schema.contact.person_key, 'p:lane'));
		const { data } = await draw('moved');
		const rows = Object.values(data as Record<string, unknown>).filter(Array.isArray).flat() as { key?: string; isNew?: boolean }[];
		expect(rows.find((r) => r.key === 'p:lane')?.isNew).toBe(true);
		const html = render(refillPage as never, { props: { data, form: null } as never }).body;
		const lane = elements(html, 'li').find((li) => li.text.includes('Lane'))!;
		expect(elements(lane.html, 'span').map((sp) => sp.text)).toContain('New');
		expect(html).not.toContain('pill');
	});

	test('the button reads Book, with no Ask (A spot opened up went 2026-12-10), and Leave this spot open is in a fold', async () => {
		const { t } = await draw('moved');
		expect(t).not.toContain('Ask Lane');
		expect(t).not.toContain('/refill/ask');
		expect(t).toContain('Book Lane');
		expect(t).not.toContain('Already said yes');
		expect(t).not.toContain('Ask writes a message');
		expect(t).toContain('Book puts them on the shift because they already said yes.');
		const mirror = await draw('mirror');
		expect(mirror.t).not.toContain('Book puts them');
		const html = render(refillPage as never, { props: { data: (await draw()).data, form: null } as never }).body;
		const folds = elements(html, 'details').map((d) => elements(d.html, 'summary')[0]?.text);
		expect(folds).toContain('Leave this spot open');
	});

	test('a synced group shows Book but no Coming; mirror shows neither', async () => {
		const synced = await draw('synced');
		expect(synced.t).toContain('Book Lane');
		expect(synced.t).not.toContain('Coming');
		const mirror = await draw('mirror');
		expect(mirror.t).not.toContain('Book Lane');
		expect(mirror.t).not.toContain('Coming');
	});

	test('Book is refused in mirror and books in a synced group', async () => {
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		await expect(refill.actions.book(await eventFor(db, orgId, { form: { person: 'p:lane', shift: SAT_8AM } }) as never)).rejects.toMatchObject({ status: 403 });
		const booked = async () => (await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, 'p:lane'), eq(schema.booking.shift_key, SAT_8AM)))).length;
		expect(await booked()).toBe(0);
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		// A synced booking fills an open Shifts row the last read saw.
		await db.update(schema.shift).set({ open_sheet_ids: ['R0100'] }).where(eq(schema.shift.source_key, SAT_8AM));
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await expect(refill.actions.book(await eventFor(db, orgId, { form: { person: 'p:lane', shift: SAT_8AM } }) as never)).rejects.toMatchObject({ status: 303 });
		expect(await booked()).toBe(1);
	});
});
