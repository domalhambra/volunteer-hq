import { afterEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { answer, saveGoingWithFriend, takeSpots } from '../../src/lib/server/app/book';
import { runRead } from '../../src/lib/server/mirror/run';
import { FRIEND_NO, FRIEND_YES, GOING_WITH_FRIEND_HEADER, TABS, type Workbook } from '../../src/lib/workbook/shape';
import { parseShifts } from '../../src/lib/workbook/tabs/shifts';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute as compute, syncedWorkbook as synced } from '../helpers/syncedWorkbook';
import { token as googleToken } from '../mirror/google';
import { personToken } from '../../src/lib/server/app/tokens';
import OwnPage from '../../src/routes/(public)/v/[token]/+page.svelte';
import { actions, load } from '../../src/routes/(public)/v/[token]/+page.server';
import * as client from '../../src/lib/server/db/client';
import { jar } from '../helpers/event';

// Going with a friend? per-shift Yes/No toggle and Shifts column (2026-12-11). Made-up rows only.

type Db = Awaited<ReturnType<typeof testDb>>;
const ZONE = 'America/New_York';
const NOW = new Date('2025-12-02T12:00:00Z');
const CASEY = 'email:casey@example.org';
const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';

let db: Db;
let orgId: string;

function workbook(withColumn = true): Workbook {
	const wb = synced();
	if (withColumn) wb['Shifts'] = wb['Shifts'].map((r, i) => (i === 0 ? [...r, GOING_WITH_FRIEND_HEADER] : [...r, null]));
	return wb;
}

async function group(withColumn = true) {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'log').mockImplementation(() => {});
	const wb = workbook(withColumn);
	db = await testDb();
	orgId = await seededGroup(db, shown(wb, compute));
	await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
	return sheetsHolding(wb, compute);
}

const bookingOf = async (personKey: string, shiftKey: string) =>
	(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey))))[0];

const cellOf = (g: ReturnType<typeof sheetsHolding>, id: string, header: string) => {
	const grid = g.wb['Shifts'];
	const h = grid[0] as string[];
	return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)];
};

const setCell = (g: ReturnType<typeof sheetsHolding>, id: string, header: string, value: string) => {
	const grid = g.wb['Shifts'];
	const h = grid[0] as string[];
	grid.find((r) => r[h.indexOf('ID')] === id)![h.indexOf(header)] = value;
};

const read = (g: ReturnType<typeof sheetsHolding>, at = 60_000) => runRead(db, orgId, new Date(Date.now() + at), g.fetch, { token: googleToken });

afterEach(() => vi.restoreAllMocks());

describe('reading Shifts Going with a friend', () => {
	test('reads Yes and No case-insensitively, blank as null, without interfering with Buddy', () => {
		const grid = [
			['Date', 'Time', 'Location', 'Spots', 'Volunteer', 'Status', 'Notes', 'Signatures reported', GOING_WITH_FRIEND_HEADER],
			[46000, '9am-12pm', 'Example Market', 3, 'Avery Example', 'Tentative', null, null, 'Yes'],
			[46000, '9am-12pm', 'Example Market', 3, 'Blake Sample', 'Tentative', null, null, ' no '],
			[46000, '9am-12pm', 'Example Market', 3, 'Casey Placeholder', 'Tentative', null, null, null]
		];
		const cols = Object.fromEntries((grid[0] as string[]).map((h, i) => [h, i]));
		const parsed = parseShifts(grid, cols);
		expect(parsed.rows.map((r) => r.goingWithFriend)).toEqual([true, false, null]);
		expect(parsed.problems).toEqual([]);
		expect(TABS.shifts.optional).toContain(GOING_WITH_FRIEND_HEADER);
	});
});

describe('synced Going with a friend writes', () => {
	test('saves Yes then No to the booking and writes Shifts Going with a friend; repeat press writes nothing extra', async () => {
		const g = await group(true);
		const took = await takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [PLAZA_EARLY], by: `volunteer:${CASEY}`, now: NOW, writer: g.writer });
		expect(took.booked).toEqual([PLAZA_EARLY]);
		const b = await bookingOf(CASEY, PLAZA_EARLY);
		expect(b.going_with_friend).toBeNull();

		const yes = await saveGoingWithFriend(db, orgId, ZONE, CASEY, b.source_key, true, `volunteer:${CASEY}`, NOW, g.writer);
		expect(yes).toMatchObject({ ok: true, changed: true });
		expect((await bookingOf(CASEY, PLAZA_EARLY)).going_with_friend).toBe(true);
		expect(cellOf(g, b.sheet_id!, GOING_WITH_FRIEND_HEADER)).toBe(FRIEND_YES);

		// Double press (A7): no second history entry, no extra write.
		const changesBefore = (await forOrg(db, orgId).select(schema.change)).length;
		const again = await saveGoingWithFriend(db, orgId, ZONE, CASEY, b.source_key, true, `volunteer:${CASEY}`, NOW, g.writer);
		expect(again).toMatchObject({ ok: true, changed: false });
		expect((await forOrg(db, orgId).select(schema.change)).length).toBe(changesBefore);

		// Flip to No.
		const no = await saveGoingWithFriend(db, orgId, ZONE, CASEY, b.source_key, false, `volunteer:${CASEY}`, NOW, g.writer);
		expect(no).toMatchObject({ ok: true, changed: true });
		expect((await bookingOf(CASEY, PLAZA_EARLY)).going_with_friend).toBe(false);
		expect(cellOf(g, b.sheet_id!, GOING_WITH_FRIEND_HEADER)).toBe(FRIEND_NO);

		// Workbook read keeps the value.
		expect((await read(g)).ok).toBe(true);
		expect((await bookingOf(CASEY, PLAZA_EARLY)).going_with_friend).toBe(false);
	});

	test('filling an open row clears a stale Going with a friend cell, and putback keeps the volunteer answer', async () => {
		const wb = workbook(true);
		// Put a stale Yes on the open row before the first read/seed.
		const h = wb['Shifts'][0] as string[];
		const openRow = wb['Shifts'].find(
			(r, i) => i > 0 && r[h.indexOf('Location')] === 'Test Plaza' && String(r[h.indexOf('Start')] ?? '').toLowerCase() === '7am' && !r[h.indexOf('Volunteer')]
		);
		const openId = String(openRow![h.indexOf('ID')]);
		openRow![h.indexOf(GOING_WITH_FRIEND_HEADER)] = FRIEND_YES;
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(console, 'log').mockImplementation(() => {});
		db = await testDb();
		orgId = await seededGroup(db, shown(wb, compute));
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const g = sheetsHolding(wb, compute);

		const took = await takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [PLAZA_EARLY], by: `volunteer:${CASEY}`, now: NOW, writer: g.writer });
		expect(took.booked).toEqual([PLAZA_EARLY]);
		expect(cellOf(g, openId, GOING_WITH_FRIEND_HEADER)).toBe('');

		// Volunteer sets Yes, cancels, then Put me back -> new reopened row keeps Yes.
		const b = await bookingOf(CASEY, PLAZA_EARLY);
		await saveGoingWithFriend(db, orgId, ZONE, CASEY, b.source_key, true, `volunteer:${CASEY}`, NOW, g.writer);
		const cancelled = await answer(db, orgId, ZONE, b.source_key, 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, NOW, g.writer);
		expect(cancelled.ok).toBe(true);
		const back = await answer(db, orgId, ZONE, b.source_key, 'putback', { by: `volunteer:${CASEY}`, as: 'volunteer' }, NOW, g.writer);
		expect(back.ok).toBe(true);
		if (!back.ok) throw new Error('expected putback ok');
		const reopened = (await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, back.bookingKey)))[0];
		expect(reopened.going_with_friend).toBe(true);
		expect(cellOf(g, reopened.sheet_id!, GOING_WITH_FRIEND_HEADER)).toBe(FRIEND_YES);
	});

	test('keeps Going with a friend in the app when the workbook has no column', async () => {
		const g = await group(false);
		const took = await takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [PLAZA_EARLY], by: `volunteer:${CASEY}`, now: NOW, writer: g.writer });
		expect(took.booked).toEqual([PLAZA_EARLY]);
		const b = await bookingOf(CASEY, PLAZA_EARLY);
		const yes = await saveGoingWithFriend(db, orgId, ZONE, CASEY, b.source_key, true, `volunteer:${CASEY}`, NOW, g.writer);
		expect(yes).toMatchObject({ ok: true, changed: true });
		expect((await read(g)).ok).toBe(true);
		expect((await bookingOf(CASEY, PLAZA_EARLY)).going_with_friend).toBe(true);
	});
});

describe('Volunteer Scheduling Page Going with a friend? UI and action', () => {
	test('renders Yes/No buttons under Your shifts and posts ?/friend', async () => {
		const g = await group(true);
		vi.useFakeTimers();
		vi.setSystemTime(NOW);
		vi.spyOn(client, 'getDb').mockReturnValue(db);
		try {
			const took = await takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [PLAZA_EARLY], by: `volunteer:${CASEY}`, now: NOW, writer: g.writer });
			expect(took.booked).toEqual([PLAZA_EARLY]);
			const b = await bookingOf(CASEY, PLAZA_EARLY);
			const link = await personToken(db, orgId, CASEY);
			const url = new URL(`https://example.test/v/${link}`);

			const before = (await load({ params: { token: link }, url, cookies: jar() } as never)) as never;
			const htmlBefore = render(OwnPage, { props: { data: before, form: null } as never }).body;
			expect(htmlBefore).toContain('Going with a friend?');
			expect(htmlBefore).toContain('action="?/friend"');

			const fd = new FormData();
			fd.set('booking', b.source_key);
			fd.set('going', 'yes');
			let redirectedTo = '';
			try {
				await actions.friend({ params: { token: link }, url, request: new Request(url, { method: 'POST', body: fd }) } as never);
			} catch (e: unknown) {
				const r = e as { status?: number; location?: string };
				expect(r.status).toBe(303);
				redirectedTo = r.location ?? '';
			}
			expect(redirectedTo).toContain('#your-shifts');
			expect((await bookingOf(CASEY, PLAZA_EARLY)).going_with_friend).toBe(true);

			const after = (await load({ params: { token: link }, url, cookies: jar() } as never)) as never;
			const htmlAfter = render(OwnPage, { props: { data: after, form: null } as never }).body;
			expect(htmlAfter).toContain('value="yes" aria-pressed="true"');
			expect(htmlAfter).toContain('value="no" aria-pressed="false"');
		} finally {
			vi.useRealTimers();
		}
	});
});
