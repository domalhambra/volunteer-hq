import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { answer, placePerson, takeSpots } from '../../src/lib/server/app/book';
import { saveUsualDays } from '../../src/lib/server/app/volunteer';
import { saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { takeFlash } from '../../src/lib/server/app/guard';
import { undoWithSheetLog } from '../../src/lib/server/sync/sheetLog';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, jar, outcome } from '../helpers/event';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute as compute, syncedWorkbook } from '../helpers/syncedWorkbook';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as changes from '../../src/routes/(app)/changes/+page.server';

type Db = Awaited<ReturnType<typeof testDb>>;

const ZONE = 'America/New_York';
const NOW = new Date('2025-12-02T12:00:00Z');
const BY = 'organizer@example.org';
const CASEY = 'email:casey@example.org';
const PLAZA_LATE = 'shift:place:test plaza:2025-12-05:16:00-18:00';
const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';

let db: Db;
let orgId: string;
let g: ReturnType<typeof sheetsHolding>;

beforeEach(async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	const wb = syncedWorkbook();
	g = sheetsHolding(wb);
	orgId = await seededGroup(db, shown(wb, compute));
	await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
});

afterEach(() => vi.restoreAllMocks());

const flashOf = (ev: unknown) => takeFlash((ev as { cookies: ReturnType<typeof jar> }).cookies as never);

describe('Undo in synced mode (audit row 14: W-10, W-23)', () => {
	test('refuses Undo of a booking change and leaves database and workbook intact', async () => {
		const booked = await placePerson(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKey: PLAZA_LATE,
			source: 'organizer',
			by: BY,
			now: NOW,
			writer: g.writer
		});
		if (!booked.ok) throw new Error(booked.why);
		const writesBefore = await forOrg(db, orgId).select(schema.sheet_write);

		const res = await undoWithSheetLog(db, orgId, booked.change, BY);
		expect(res.ok).toBe(false);
		if (res.ok) throw new Error('expected refusal');
		expect(res.why.toLowerCase()).toContain('workbook');

		// Booking stays intact, change line is not marked undone, no Undo line or extra write was added.
		const [b] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, booked.bookingKey));
		expect(b).toBeDefined();
		expect(b.state).toBe('booked');
		const [line] = await forOrg(db, orgId).select(schema.change, eq(schema.change.id, booked.change));
		expect(line.undone_at).toBeNull();
		expect(await forOrg(db, orgId).select(schema.change, eq(schema.change.undoes, booked.change))).toHaveLength(0);
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toHaveLength(writesBefore.length);
	});

	test('refuses Undo of a booking cancel in synced mode', async () => {
		const booked = await placePerson(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKey: PLAZA_LATE,
			source: 'organizer',
			by: BY,
			now: NOW,
			writer: g.writer
		});
		if (!booked.ok) throw new Error(booked.why);
		const cancelled = await answer(db, orgId, ZONE, booked.bookingKey, 'cancel', { by: BY, as: 'organizer' }, NOW, g.writer);
		if (!cancelled.ok) throw new Error(cancelled.why);

		const res = await undoWithSheetLog(db, orgId, cancelled.change, BY);
		expect(res.ok).toBe(false);
		if (res.ok) throw new Error('expected refusal');
		expect(res.why.toLowerCase()).toContain('workbook');

		const [b] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, booked.bookingKey));
		expect(b.state).toBe('cancelled');
	});

	test('refuses Undo of a person usual-days change in synced mode (W-10)', async () => {
		const saved = await saveUsualDays(
			db,
			{ id: orgId, mode: 'synced' },
			CASEY,
			{ days: ['Mon', 'Sat'], times: ['Morning'] },
			`volunteer:${CASEY}`,
			NOW,
			g.writer
		);
		expect(saved).toEqual({ changed: true });

		const lines = await forOrg(db, orgId).select(
			schema.change,
			and(eq(schema.change.table_name, 'person'), eq(schema.change.record_key, CASEY))
		);
		expect(lines).toHaveLength(1);

		const res = await undoWithSheetLog(db, orgId, lines[0].id, BY);
		expect(res.ok).toBe(false);
		if (res.ok) throw new Error('expected refusal');
		expect(res.why.toLowerCase()).toContain('workbook');

		const [p] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, CASEY));
		expect(p.usual_days).toBe('Mon, Sat');
		expect(p.usual_times).toBe('Morning');
		const [afterLine] = await forOrg(db, orgId).select(schema.change, eq(schema.change.id, lines[0].id));
		expect(afterLine.undone_at).toBeNull();
	});

	test('refuses Undo of a mixed takeSpots batch that touches booking, person, and sheet_plan', async () => {
		const taken = await takeSpots(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKeys: [PLAZA_LATE],
			sheets: { have: false, count: 20, how: 'pickup' },
			wantsBuddy: true,
			by: `volunteer:${CASEY}`,
			now: NOW,
			writer: g.writer
		});
		expect(taken.booked).toEqual([PLAZA_LATE]);

		const allLines = await forOrg(db, orgId).select(schema.change);
		const planLine = allLines.find((l) => l.table_name === 'sheet_plan')!;
		expect(planLine).toBeDefined();
		expect(planLine.batch).not.toBeNull();

		// Even when Undo is invoked on the sheet_plan line, the batch contains booking/person so the whole batch is refused.
		const res = await undoWithSheetLog(db, orgId, planLine.id, BY);
		expect(res.ok).toBe(false);
		if (res.ok) throw new Error('expected refusal');
		expect(res.why.toLowerCase()).toContain('workbook');

		const bookings = await forOrg(db, orgId).select(
			schema.booking,
			and(eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, PLAZA_LATE))
		);
		expect(bookings).toHaveLength(1);
		expect(await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.person_key, CASEY))).toHaveLength(1);
	});

	test('/changes?/undo flashes a plain workbook message when refusing a synced booking Undo', async () => {
		const booked = await placePerson(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKey: PLAZA_LATE,
			source: 'organizer',
			by: BY,
			now: NOW,
			writer: g.writer
		});
		if (!booked.ok) throw new Error(booked.why);

		const ev = await eventFor(db, orgId, { path: '/changes', form: { change: booked.change } });
		const out = await outcome(async () => changes.actions.undo(ev));
		expect(out.thrown).toMatchObject({ status: 303 });
		const note = flashOf(ev);
		expect(note?.words).toContain('That cannot be undone.');
		expect(note?.words.toLowerCase()).toContain('workbook');
		expect(note?.words).not.toContain('—');

		const [b] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, booked.bookingKey));
		expect(b).toBeDefined();
	});

	test('still allows Sheet log plan Undo in synced mode, and booking/person Undo in moved mode', async () => {
		const booked = await placePerson(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKey: PLAZA_LATE,
			source: 'organizer',
			by: BY,
			now: NOW,
			writer: g.writer
		});
		if (!booked.ok) throw new Error(booked.why);

		const saved = await saveSheetPlan(
			db,
			orgId,
			BY,
			[booked.bookingKey],
			{ has: 'pickup', sheets: 25, deliverTo: null, wantBy: null, pickupAt: 'Office' },
			{ now: NOW, writer: g.writer }
		);
		if (!saved.ok) throw new Error(saved.why);

		// Pure sheet_plan / sheet_stack batch still undoes in synced mode.
		expect(await undoWithSheetLog(db, orgId, saved.change, BY)).toMatchObject({ ok: true });
		expect(await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, booked.bookingKey))).toHaveLength(0);

		// In moved mode, booking and person Undo still succeed.
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		const movedBook = await placePerson(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKey: PLAZA_EARLY,
			source: 'organizer',
			by: BY,
			now: NOW
		});
		if (!movedBook.ok) throw new Error(movedBook.why);
		expect(await undoWithSheetLog(db, orgId, movedBook.change, BY)).toMatchObject({ ok: true });
		expect(await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, movedBook.bookingKey))).toHaveLength(0);

		await saveUsualDays(db, { id: orgId, mode: 'moved' }, CASEY, { days: ['Tue'], times: ['Evening'] }, BY, NOW);
		const [personLine] = await forOrg(db, orgId).select(
			schema.change,
			and(eq(schema.change.table_name, 'person'), eq(schema.change.record_key, CASEY))
		);
		expect(await undoWithSheetLog(db, orgId, personLine.id, BY)).toMatchObject({ ok: true });
	});
});
