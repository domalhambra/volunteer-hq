import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { daySentence, rangeSentence, shiftsBetween } from '../../src/lib/server/app/schedule';
import { planRun } from '../../src/lib/server/app/petition';
import { testDb } from '../helpers/db';
import { seededGroup, THU } from '../helpers/seed';
import { eventFor } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as schedule from '../../src/routes/(app)/schedule/+page.server';
import schedulePage from '../../src/routes/(app)/schedule/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

beforeEach(async () => {
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
});

afterEach(() => vi.useRealTimers());

describe('New on the schedule', () => {
	test('a person with a logged contact no longer reads New', async () => {
		const AVERY = 'email:avery@example.org';
		await db.update(schema.person).set({ is_new: true }).where(eq(schema.person.source_key, AVERY));
		await db.delete(schema.contact).where(eq(schema.contact.person_key, AVERY));
		await db.delete(schema.booking).where(eq(schema.booking.person_key, AVERY));
		await db.insert(schema.shift).values({ org_id: orgId, source_key: 's:new', source_row: 0, place_key: 'place:test plaza', date: '2099-01-05', start_time: '10:00', end_time: '12:00', spots: 3 });
		await db.insert(schema.booking).values({ org_id: orgId, source_key: 'b:new', source_row: 0, person_key: AVERY, shift_key: 's:new', state: 'pencilled', source: 'signup' });
		const newOf = async () => (await shiftsBetween(db, orgId, '2099-01-05', '2099-01-05', { seesPrivate: false }, 'America/New_York'))[0].people[0].isNew;
		expect(await newOf()).toBe(true);
		await db.insert(schema.contact).values({ org_id: orgId, person_key: AVERY, at: new Date(), kind: 'left-message', by: 'organizer@example.org' } as never);
		expect(await newOf()).toBe(false);
	});
});

describe('the zone describeShifts is given', () => {
	// A pencilled New person on a shift dated 2025-12-04. At 03:00Z on December 5 it is still December 4 in New York
	// (the shift is not past, so New stays) and already December 5 afternoon in Auckland (the shift is past, so New clears).
	const NOW = new Date('2025-12-05T03:00:00Z');
	const AVERY = 'email:avery@example.org';
	const newIn = async (zone: string) => {
		await db.update(schema.person).set({ is_new: true }).where(eq(schema.person.source_key, AVERY));
		await db.delete(schema.contact).where(eq(schema.contact.person_key, AVERY));
		await db.delete(schema.booking).where(eq(schema.booking.person_key, AVERY));
		await db.insert(schema.shift).values({ org_id: orgId, source_key: 's:zone', source_row: 0, place_key: 'place:test plaza', date: '2025-12-04', start_time: '10:00', end_time: '12:00', spots: 3 });
		await db.insert(schema.booking).values({ org_id: orgId, source_key: 'b:zone', source_row: 0, person_key: AVERY, shift_key: 's:zone', state: 'pencilled', source: 'signup' });
		const day = await shiftsBetween(db, orgId, '2025-12-04', '2025-12-04', { seesPrivate: false }, zone, NOW);
		return day.find((s) => s.key === 's:zone')!.people[0].isNew;
	};

	test('a group in New York keeps New until its shift day is over there', async () => {
		expect(await newIn('America/New_York')).toBe(true);
	});

	test('a caller in another zone gets that zone\'s today, not New York\'s', async () => {
		expect(await newIn('Pacific/Auckland')).toBe(false);
	});
});

describe('shiftsBetween', () => {
	test('Thursday has its two shifts, with people in state order and open spots counted', async () => {
		const day = await shiftsBetween(db, orgId, THU, THU, { seesPrivate: false }, 'America/New_York');
		expect(day.map((s) => [s.where.name, s.start, s.end, s.spots, s.open])).toEqual([
			['Example Market', '09:00', '12:00', 2, 0],
			['Sample Library', '19:30', '20:30', 1, 0]
		]);
		expect(day[0].people.map((p) => [p.short, p.state])).toEqual([
			['Avery E.', 'confirmed'],
			['Blake S.', 'pencilled']
		]);
	});

	test('a moved or cancelled person holds no spot and is listed as gone', async () => {
		const sat = await shiftsBetween(db, orgId, '2025-12-06', '2025-12-06', { seesPrivate: false }, 'America/New_York');
		const evening = sat.find((s) => s.start === '19:00')!;
		expect(evening.people).toEqual([]);
		expect(evening.gone.map((p) => p.state)).toEqual(['cancelled']);
		expect(evening.open).toBe(evening.spots);
		expect(evening.where.kind).toBe('event');
	});

	test('a private event is hidden unless the person may see it', async () => {
		const [ev] = await db.select().from(schema.event).where(eq(schema.event.org_id, orgId));
		await db.update(schema.event).set({ private: true }).where(eq(schema.event.id, ev.id));
		const all = await shiftsBetween(db, orgId, '2025-12-01', '2025-12-31', { seesPrivate: true }, 'America/New_York');
		const some = await shiftsBetween(db, orgId, '2025-12-01', '2025-12-31', { seesPrivate: false }, 'America/New_York');
		const onEvent = all.filter((s) => s.where.key === ev.source_key).length;
		expect(onEvent).toBeGreaterThan(0);
		expect(some.length).toBe(all.length - onEvent);
	});

	test('another group sees none of these shifts', async () => {
		const other = await seededGroup(db, undefined, 'Other Group');
		await db.delete(schema.booking).where(eq(schema.booking.org_id, other));
		await db.delete(schema.shift).where(eq(schema.shift.org_id, other));
		expect(await shiftsBetween(db, other, '2025-12-01', '2025-12-31', { seesPrivate: true }, 'America/New_York')).toEqual([]);
	});
});

describe('sentences', () => {
	test('the day and the range say the state in words', async () => {
		const day = await shiftsBetween(db, orgId, THU, THU, { seesPrivate: false }, 'America/New_York');
		expect(daySentence(day)).toBe('3 people are going out to 2 places. Every spot is filled.');
		expect(daySentence([])).toBe('Nobody is going out. No shifts are on the schedule.');
		const empty = day.map((s) => ({ ...s, people: [], open: s.spots }));
		expect(daySentence(empty)).toBe('Nobody has a spot yet at 2 places. 3 spots are still open.');
		const week = await shiftsBetween(db, orgId, THU, '2025-12-10', { seesPrivate: false }, 'America/New_York');
		expect(rangeSentence(week)).toMatch(/^\d+ shifts? (is|are) filled\. /);
	});
});

describe('the sheet tag on the schedule day', () => {
	const BLAKE = 'email:blake@example.org';
	const plain = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
	// Friday, November 28: Thursday the 4th is six days off, so the tag is "ask", not "act".
	const FAR = new Date('2025-11-28T14:00:00Z');
	const on = async (who: string, now: Date = FAR) => {
		const day = await shiftsBetween(db, orgId, THU, THU, { seesPrivate: true }, 'America/New_York', now);
		return day.flatMap((s) => s.people).find((p) => p.personKey === who)!;
	};
	const blakeOn = (now: Date = FAR) => on(BLAKE, now);
	const page = async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(FAR);
		const data = await schedule.load(await eventFor(db, orgId, { path: `/schedule?day=${THU}` }));
		return plain(render(schedulePage as never, { props: { data, form: null } as never }).body);
	};

	test('the day shows the sheet tag after the status word', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		expect((await blakeOn()).sheet).toEqual({ words: 'No sheets assigned', tone: 'ask' });
		expect(await page()).toMatch(/Blake Sample Tentative No sheets assigned/);
	});

	test('a shift within 3 days with no answer reads Shift soon, no sheets', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		expect((await blakeOn(new Date('2025-12-02T14:00:00Z'))).sheet).toEqual({ words: 'Shift soon, no sheets', tone: 'act' });
	});

	test('no tag shows with the petition off', async () => {
		expect((await blakeOn()).sheet).toBeNull();
		expect(await page()).not.toMatch(/No sheets assigned|Shift soon, no sheets/);
	});

	test('Shifts Deliverer (Caller since 2026-12-08) no longer names a giver: the tag stays', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		// A person the made-up workbook's Sheet log does not name.
		const ROWAN = 'email:rowan@example.org';
		const market = (await shiftsBetween(db, orgId, THU, THU, { seesPrivate: true }, 'America/New_York', FAR))[0];
		await db.insert(schema.person).values({ org_id: orgId, source_key: ROWAN, source_row: 0, name: 'Rowan Example' });
		const [b] = await db.insert(schema.booking).values({ org_id: orgId, source_key: 'b:rowan', source_row: 0, person_key: ROWAN, shift_key: market.key, state: 'booked', source: 'organizer' }).returning();
		await db.insert(schema.sheet_plan).values({ org_id: orgId, booking_key: b.source_key, person_key: ROWAN, shift_key: b.shift_key, answered_at: FAR, answered_by: 'dana@example.org', has: 'have' });
		expect((await on(ROWAN)).sheet).toEqual({ words: 'Says they have sheets', tone: 'ask' });
		await db.update(schema.booking).set({ deliverer: 'Alex Sample' }).where(eq(schema.booking.id, b.id));
		expect((await on(ROWAN)).sheet).toEqual({ words: 'Says they have sheets', tone: 'ask' });
	});

	test('a drop-off reads Sheets assigned once a runner is named, as stop 3 does (B2)', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const ROWAN = 'email:rowan@example.org';
		const market = (await shiftsBetween(db, orgId, THU, THU, { seesPrivate: true }, 'America/New_York', FAR))[0];
		await db.insert(schema.person).values({ org_id: orgId, source_key: ROWAN, source_row: 0, name: 'Rowan Example', phone: '202-555-0100', home_address: '12 Sample St NE' });
		const [b] = await db.insert(schema.booking).values({ org_id: orgId, source_key: 'b:rowan', source_row: 0, person_key: ROWAN, shift_key: market.key, state: 'booked', source: 'organizer' }).returning();
		await db.insert(schema.sheet_plan).values({ org_id: orgId, booking_key: b.source_key, person_key: ROWAN, shift_key: b.shift_key, answered_at: FAR, answered_by: 'dana@example.org', has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE' });
		// The open delivery the answer made, with no runner yet (C4).
		const [run] = await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: ROWAN, date: '2025-12-03', sheets: 40 }).returning();
		expect((await on(ROWAN)).sheet).toEqual({ words: 'Needs a drop-off', tone: 'set' });
		const named = await planRun(db, orgId, 'dana@example.org', { kind: 'delivery', personKey: ROWAN, runner: 'Alex Sample', runnerKey: null, date: '2025-12-03', where: null, sheets: null, runnerKnows: false, runId: run.id });
		expect(named).toMatchObject({ ok: true });
		expect((await on(ROWAN)).sheet).toEqual({ words: 'Sheets assigned', tone: 'set' });
		const body = await page();
		expect(body).toMatch(/Rowan Example [^.]{0,40}Sheets assigned/);
		expect(body).not.toMatch(/Rowan Example [^.]{0,40}Needs a drop-off/);
	});

	test('a viewer is shown no sheet tag', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(FAR);
		const data = (await schedule.load(await eventFor(db, orgId, { role: 'viewer', path: `/schedule?day=${THU}` }))) as { shifts: { people: { sheet: unknown }[] }[] };
		expect(data.shifts.flatMap((s) => s.people).every((p) => p.sheet === null)).toBe(true);
	});
});
