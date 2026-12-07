import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook } from '../fixtures/workbook';
import { eventFor, outcome } from '../helpers/event';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken } from '../../src/lib/server/app/tokens';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
import * as own from '../../src/routes/(public)/v/[token]/+page.server';
import { GET } from '../../src/routes/(public)/v/[token]/calendar.ics/+server';

type Db = Awaited<ReturnType<typeof testDb>>;
const BLAKE = 'email:blake@example.org';
const DEVON = 'email:devon@example.org';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';

let db: Db;
let orgId: string;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db, makeWorkbook());
	await moveOver(db, orgId, new Date());
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const get = async (token: string, query = '') => {
	const ev = (await eventFor(db, orgId, { params: { token }, path: `/v/${token}/calendar.ics${query}`, signedOut: true })) as never;
	return outcome(() => GET(ev));
};
const book = async (personKey: string, pick: string) => {
	const token = await personToken(db, orgId, personKey);
	await outcome(async () => own.actions.book((await eventFor(db, orgId, { params: { token }, path: `/v/${token}`, form: { pick: [pick] }, signedOut: true })) as never));
};
const MARKET_NEXT = 'shift:place:example market:2025-12-11:09:00-12:00';
const bookings = (personKey: string) => db.select().from(schema.booking).where(eq(schema.booking.person_key, personKey));
const enc = (v: string) => encodeURIComponent(v);

describe('the calendar file endpoint', () => {
	test('serves every coming booking of the person as text/calendar, in UTC', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(DEVON, PLAZA_FRI);
		await book(DEVON, MARKET_NEXT);
		const mine = (await bookings(DEVON)).filter((b) => b.state !== 'cancelled');
		expect(mine).toHaveLength(2);
		const r = await get(token);
		const res = r.returned as Response;
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toContain('text/calendar');
		expect(res.headers.get('content-disposition')).toContain('.ics');
		const body = await res.text();
		expect(body.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
		expect(body.match(/BEGIN:VEVENT/g)?.length).toBeGreaterThan(0);
		// Eastern time in December is UTC-5: 11:00 to 14:00 on 5 December.
		expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(2);
		expect(body).toContain('DTSTART:20251205T160000Z');
		expect(body).toContain('DTEND:20251205T190000Z');
		expect(body.replace(/\r\n /g, '')).toContain('Test Plaza');
	});

	test('with ?b= serves just that booking, and the uid is the same each time', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(DEVON, PLAZA_FRI);
		await book(DEVON, MARKET_NEXT);
		const [first] = (await bookings(DEVON)).filter((b) => b.shift_key === PLAZA_FRI);
		const a = await (((await get(token, `?b=${enc(first.source_key)}`)).returned as Response).text());
		const b = await (((await get(token, `?b=${enc(first.source_key)}`)).returned as Response).text());
		expect(a.match(/BEGIN:VEVENT/g)).toHaveLength(1);
		expect(a.match(/UID:[^\r\n]*/)![0]).toBe(b.match(/UID:[^\r\n]*/)![0]);
		expect(a).toContain('@volunteer-hq.shifts');
	});

	test('an unknown token is a 404', async () => {
		const r = await get('no-such-token-000000000000000000');
		expect(r.thrown).toMatchObject({ status: 404 });
	});

	test('a ?b= that is another person\'s booking, or not a booking, is a 404', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(DEVON, PLAZA_FRI);
		await book(BLAKE, MARKET_NEXT);
		const others = (await bookings(BLAKE)).filter((b) => b.state !== 'cancelled');
		expect(others.length).toBeGreaterThan(0);
		expect((await get(token, `?b=${enc(others[0].source_key)}`)).thrown).toMatchObject({ status: 404 });
		expect((await get(token, '?b=nothing')).thrown).toMatchObject({ status: 404 });
	});

	test('a cancelled booking is not served', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(DEVON, PLAZA_FRI);
		const [first] = await bookings(DEVON);
		await db.update(schema.booking).set({ state: 'cancelled' }).where(eq(schema.booking.source_key, first.source_key));
		expect((await get(token, `?b=${enc(first.source_key)}`)).thrown).toMatchObject({ status: 404 });
	});
});
