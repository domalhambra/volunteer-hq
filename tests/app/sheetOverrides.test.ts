import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { takeSpots } from '../../src/lib/server/app/book';
import { requestSheets } from '../../src/lib/server/app/sheetRequest';
import { describeShiftByKey } from '../../src/lib/server/app/schedule';
import { saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { personToken } from '../../src/lib/server/app/tokens';
import { saveUsualDays } from '../../src/lib/server/app/volunteer';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { BUDDY_COLUMN, BUDDY_NO, BUDDY_YES, type Workbook } from '../../src/lib/workbook/shape';
import { testDb } from '../helpers/db';
import { eventFor } from '../helpers/event';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { seededGroup } from '../helpers/seed';
import { syncedCompute as compute, syncedWorkbook as synced } from '../helpers/syncedWorkbook';
import { token as googleToken } from '../mirror/google';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as own from '../../src/routes/(public)/v/[token]/+page.server';
import * as ownSheets from '../../src/routes/(public)/v/[token]/sheets/+page.server';
import * as updates from '../../src/routes/(app)/updates/+page.server';

type Db = Awaited<ReturnType<typeof testDb>>;

const ZONE = 'America/New_York';
const BLAKE = 'email:blake@example.org';
const CASEY = 'email:casey@example.org';
const PLAZA_LATE = 'shift:place:test plaza:2025-12-05:16:00-18:00';
const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';
const BASE_TIME = new Date('2025-12-02T15:00:00Z');

let db: Db;
let orgId: string;
let memberId: string;
let minute = 0;

const nextAt = () => new Date(BASE_TIME.getTime() + ++minute * 60_000);

function syncedWb(opts: { peopleBuddy?: boolean; shiftsBuddy?: boolean; sheetLogIds?: string[] } = {}): Workbook {
	const base = synced();
	base['People'] = base['People'].map((row, i) => [
		...row,
		...(i === 0 ? ['ID', ...(opts.peopleBuddy ? [BUDDY_COLUMN] : [])] : [`pid${i + 1}`, ...(opts.peopleBuddy ? [null] : [])])
	]);
	if (opts.shiftsBuddy) {
		base['Shifts'] = base['Shifts'].map((row, i) => [...row, i === 0 ? BUDDY_COLUMN : null]);
	}
	if (opts.sheetLogIds?.length) {
		const h = base['Sheet log'][0] as string[];
		const circCol = h.indexOf('Circulator');
		base['Sheet log'] = [
			...base['Sheet log'].filter((r, i) => i === 0 || r[circCol] !== 'Casey Placeholder'),
			...opts.sheetLogIds.map((id) => h.map((col) => (col === 'ID' ? id : null)))
		];
	}
	return base;
}

async function setup(opts: { peopleBuddy?: boolean; shiftsBuddy?: boolean; sheetLogIds?: string[] } = {}) {
	const wb = syncedWb(opts);
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db, shown(wb, compute));
	await db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
	[{ id: memberId }] = await db.insert(schema.member).values({ org_id: orgId, email: 'organizer@example.org', role: 'organizer' }).returning();
	const g = sheetsHolding(wb, compute);
	return { wb, g };
}

const read = (g: ReturnType<typeof sheetsHolding>) => runRead(db, orgId, nextAt(), g.fetch, { token: googleToken });

function findRow(grid: unknown[][], id: string): { rowNumber: number; row: unknown[]; headers: string[] } {
	const headers = grid[0] as string[];
	const idCol = headers.indexOf('ID');
	const index = grid.findIndex((r, i) => i > 0 && r[idCol] === id);
	if (index < 0) throw new Error(`row ${id} not found`);
	return { rowNumber: index + 1, row: grid[index], headers };
}

function setSheetCell(g: ReturnType<typeof sheetsHolding>, tab: string, id: string, column: string, value: string | null): number {
	const { rowNumber, row, headers } = findRow(g.wb[tab], id);
	const col = headers.indexOf(column);
	if (col < 0) throw new Error(`column ${column} not found on ${tab}`);
	row[col] = value;
	return rowNumber;
}

async function loadUpdates() {
	const ev = (await eventFor(db, orgId, { path: '/updates' })) as unknown as { locals: { member: { id: string } } };
	ev.locals.member.id = memberId;
	return (await updates.load(ev as never)) as unknown as {
		groups: { kind: string; rows: { id: string; words: string }[] }[];
		days: { date: string; lines: { key: string; kind: string; words: string; canUndo: boolean }[] }[];
	};
}

function allUpdateWords(data: Awaited<ReturnType<typeof loadUpdates>>): string[] {
	return [...data.groups.flatMap((g) => g.rows.map((r) => r.words)), ...data.days.flatMap((d) => d.lines.map((l) => l.words))];
}

beforeEach(() => {
	minute = 0;
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(BASE_TIME);
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('sheet overrides on volunteer-answered cells (backlog row 26)', () => {
	test('People Usual days: sheet edit and clear win, /v/[token] shows sheet value, notice appears once on /updates with no cell value', async () => {
		const { g } = await setup();
		await saveUsualDays(db, { id: orgId, mode: 'synced' }, BLAKE, { days: ['Mon', 'Sat'], times: ['Afternoons'] }, `volunteer:${BLAKE}`, nextAt(), g.writer);
		const [person] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, BLAKE));
		expect((await read(g)).ok).toBe(true);

		// Organizer edits Usual days in Sheets.
		const rowNum = setSheetCell(g, 'People', person.sheet_id!, 'Usual days', 'Tue, Thu');
		expect((await read(g)).ok).toBe(true);

		const [afterEdit] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, BLAKE));
		expect(afterEdit.usual_days).toBe('Tue, Thu');

		// Volunteer page shows the sheet value.
		const tok = await personToken(db, orgId, BLAKE);
		const ownData = (await own.load((await eventFor(db, orgId, { params: { token: tok }, path: `/v/${tok}`, signedOut: true })) as never)) as unknown as {
			usual: { days: string[]; times: string[] };
		};
		expect(ownData.usual.days).toEqual(['Tue', 'Thu']);

		// Notice appears once on /updates with tab, row, column, and NO cell value.
		let up = await loadUpdates();
		let notices = up.days.flatMap((d) => d.lines).filter((l) => l.words.includes(`People row ${rowNum}, Usual days`));
		expect(notices).toHaveLength(1);
		expect(notices[0].canUndo).toBe(false);
		for (const w of allUpdateWords(up)) {
			expect(w).not.toMatch(/\b(Tue|Thu|Mon|Sat)\b/);
		}

		// A second read with the same sheet does not emit a second notice.
		expect((await read(g)).ok).toBe(true);
		up = await loadUpdates();
		notices = up.days.flatMap((d) => d.lines).filter((l) => l.words.includes(`People row ${rowNum}, Usual days`));
		expect(notices).toHaveLength(1);

		// Volunteer saves again, then organizer clears Usual days in Sheets.
		vi.setSystemTime(nextAt());
		await saveUsualDays(db, { id: orgId, mode: 'synced' }, BLAKE, { days: ['Fri'], times: ['Afternoons'] }, `volunteer:${BLAKE}`, nextAt(), g.writer);
		expect((await read(g)).ok).toBe(true);
		setSheetCell(g, 'People', person.sheet_id!, 'Usual days', '');
		expect((await read(g)).ok).toBe(true);

		const [afterClear] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, BLAKE));
		expect(afterClear.usual_days).toBeNull();
		const ownCleared = (await own.load((await eventFor(db, orgId, { params: { token: tok }, path: `/v/${tok}`, signedOut: true })) as never)) as unknown as {
			usual: { days: string[] };
		};
		expect(ownCleared.usual.days).toEqual([]);
		up = await loadUpdates();
		notices = up.days.flatMap((d) => d.lines).filter((l) => l.words.includes(`People row ${rowNum}, Usual days`));
		expect(notices).toHaveLength(2);
		for (const w of allUpdateWords(up)) expect(w).not.toMatch(/\bFri\b/);
	});

	test('People Usual times: sheet edit wins, /v/[token] shows sheet value, notice appears once on /updates with no cell value', async () => {
		const { g } = await setup();
		await saveUsualDays(db, { id: orgId, mode: 'synced' }, BLAKE, { days: ['Sat'], times: ['Morning', 'Evening'] }, `volunteer:${BLAKE}`, nextAt(), g.writer);
		const [person] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, BLAKE));
		expect((await read(g)).ok).toBe(true);

		const rowNum = setSheetCell(g, 'People', person.sheet_id!, 'Usual times', 'Afternoon');
		expect((await read(g)).ok).toBe(true);

		const [after] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, BLAKE));
		expect(after.usual_times).toBe('Afternoon');

		const tok = await personToken(db, orgId, BLAKE);
		const ownData = (await own.load((await eventFor(db, orgId, { params: { token: tok }, path: `/v/${tok}`, signedOut: true })) as never)) as unknown as {
			usual: { days: string[]; times: string[] };
		};
		expect(ownData.usual.times).toEqual(['Afternoon']);

		let up = await loadUpdates();
		let notices = up.days.flatMap((d) => d.lines).filter((l) => l.words.includes(`People row ${rowNum}, Usual times`));
		expect(notices).toHaveLength(1);
		for (const w of allUpdateWords(up)) {
			expect(w).not.toMatch(/Afternoon|Morning|Evening/);
		}

		expect((await read(g)).ok).toBe(true);
		up = await loadUpdates();
		notices = up.days.flatMap((d) => d.lines).filter((l) => l.words.includes(`People row ${rowNum}, Usual times`));
		expect(notices).toHaveLength(1);
	});

	test('People Buddy: sheet edit and clear win (including booking fallback), notice appears once with no cell value', async () => {
		const { g } = await setup({ peopleBuddy: true });
		await takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [PLAZA_EARLY], wantsBuddy: true, by: `volunteer:${CASEY}`, now: nextAt(), writer: g.writer });
		const [person] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, CASEY));
		expect((await read(g)).ok).toBe(true);

		// Organizer clears People.Buddy in Sheets (notice must work even when edited before next read or after one).
		const rowNum = setSheetCell(g, 'People', person.sheet_id!, BUDDY_COLUMN, '');
		expect((await read(g)).ok).toBe(true);

		const [after] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, CASEY));
		expect(after.wants_buddy).toBeNull();
		const shift = await describeShiftByKey(db, orgId, PLAZA_EARLY, ZONE);
		expect(shift?.people.find((p) => p.personKey === CASEY)?.wantsBuddy).toBeNull();

		let up = await loadUpdates();
		let notices = up.days.flatMap((d) => d.lines).filter((l) => l.words.includes(`People row ${rowNum}, ${BUDDY_COLUMN}`));
		expect(notices).toHaveLength(1);
		for (const w of allUpdateWords(up)) {
			expect(w).not.toContain(BUDDY_YES);
			expect(w).not.toContain(BUDDY_NO);
		}

		// Repeat read does not duplicate the notice.
		expect((await read(g)).ok).toBe(true);
		up = await loadUpdates();
		notices = up.days.flatMap((d) => d.lines).filter((l) => l.words.includes(`People row ${rowNum}, ${BUDDY_COLUMN}`));
		expect(notices).toHaveLength(1);
	});

	test('Shifts Buddy (fallback when People has no Buddy): sheet edit wins, notice appears once with no cell value', async () => {
		const { g } = await setup({ shiftsBuddy: true });
		await takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [PLAZA_EARLY], wantsBuddy: true, by: `volunteer:${CASEY}`, now: nextAt(), writer: g.writer });
		const [booking] = await forOrg(db, orgId).select(
			schema.booking,
			and(eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, PLAZA_EARLY))
		);
		expect((await read(g)).ok).toBe(true);

		const rowNum = setSheetCell(g, 'Shifts', booking.sheet_id!, BUDDY_COLUMN, BUDDY_NO);
		expect((await read(g)).ok).toBe(true);

		const [after] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, booking.source_key));
		expect(after.wants_buddy).toBe(false);
		const shift = await describeShiftByKey(db, orgId, PLAZA_EARLY, ZONE);
		expect(shift?.people.find((p) => p.personKey === CASEY)?.wantsBuddy).toBe(false);

		let up = await loadUpdates();
		let notices = up.days.flatMap((d) => d.lines).filter((l) => l.words.includes(`Shifts row ${rowNum}, ${BUDDY_COLUMN}`));
		expect(notices).toHaveLength(1);
		for (const w of allUpdateWords(up)) {
			expect(w).not.toContain(BUDDY_YES);
			expect(w).not.toContain(BUDDY_NO);
		}

		expect((await read(g)).ok).toBe(true);
		up = await loadUpdates();
		notices = up.days.flatMap((d) => d.lines).filter((l) => l.words.includes(`Shifts row ${rowNum}, ${BUDDY_COLUMN}`));
		expect(notices).toHaveLength(1);
	});

	test('Sheet log Sheets: edit and clear win on undelivered stack, volunteer pages show sheet value, notice appears once with no cell value', async () => {
		const { g } = await setup({ sheetLogIds: ['S0099'] });
		await takeSpots(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKeys: [PLAZA_LATE],
			sheets: { have: false, count: 14, how: 'dropoff' },
			by: `volunteer:${CASEY}`,
			now: nextAt(),
			writer: g.writer
		});
		expect((await read(g)).ok).toBe(true);

		const [stackBefore] = await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY));
		expect(stackBefore.sheets).toBe(14);
		const logId = stackBefore.sheet_log_id!;
		expect(logId).toBeTruthy();
		const [booking] = await forOrg(db, orgId).select(
			schema.booking,
			and(eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, PLAZA_LATE))
		);

		// Organizer edits Sheets from 14 to 19 in Sheet log.
		const rowNum = setSheetCell(g, 'Sheet log', logId, 'Sheets', '19');
		expect((await read(g)).ok).toBe(true);

		const [stackAfter] = await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.id, stackBefore.id));
		const [planAfter] = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, booking.source_key));
		const [reqAfter] = await forOrg(db, orgId).select(schema.sheet_request, eq(schema.sheet_request.sheet_id, logId));
		expect(stackAfter.sheets).toBe(19);
		expect(planAfter.sheets).toBe(19);
		expect(reqAfter.sheets_needed).toBe(19);

		// Volunteer pages show 19, not 14.
		const tok = await personToken(db, orgId, CASEY);
		const ownData = (await own.load((await eventFor(db, orgId, { params: { token: tok }, path: `/v/${tok}`, signedOut: true })) as never)) as unknown as {
			mine: { bookingKey: string; sheets: string }[];
		};
		expect(ownData.mine.find((m) => m.bookingKey === booking.source_key)?.sheets).toContain('19 petition sheets');
		const sheetsData = (await ownSheets.load(
			(await eventFor(db, orgId, { params: { token: tok }, path: `/v/${tok}/sheets?booking=${encodeURIComponent(booking.source_key)}`, signedOut: true })) as never
		)) as unknown as { typed: { n: string } };
		expect(sheetsData.typed.n).toBe('19');

		// Notice appears once on /updates with tab, row, column, and NO cell value (neither 19 nor 14, nor sheetlog-words leak).
		let up = await loadUpdates();
		let notices = up.days.flatMap((d) => d.lines).filter((l) => l.words.includes(`Sheet log row ${rowNum}, Sheets`));
		expect(notices).toHaveLength(1);
		expect(up.groups.some((gr) => gr.rows.some((r) => r.id.startsWith('sheetlog-words:') && r.id.endsWith(':Sheets')))).toBe(false);
		for (const w of allUpdateWords(up)) {
			if (w.includes('Sheet log')) {
				expect(w).not.toMatch(/\b14\b|\b19\b/);
			}
		}

		// Second read does not duplicate.
		expect((await read(g)).ok).toBe(true);
		up = await loadUpdates();
		notices = up.days.flatMap((d) => d.lines).filter((l) => l.words.includes(`Sheet log row ${rowNum}, Sheets`));
		expect(notices).toHaveLength(1);

		// Now volunteer updates count to 22, drains, and organizer clears Sheets to blank BEFORE a read in between.
		vi.setSystemTime(nextAt());
		await saveSheetPlan(
			db,
			orgId,
			`volunteer:${CASEY}`,
			[booking.source_key],
			{ has: 'dropoff', sheets: 22, deliverTo: null, addressLater: true, wantBy: null, pickupAt: null },
			{ now: nextAt(), writer: g.writer }
		);
		await drainWrites(db, orgId, nextAt(), g.writer);
		setSheetCell(g, 'Sheet log', logId, 'Sheets', '');
		expect((await read(g)).ok).toBe(true);

		const [stackCleared] = await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.id, stackBefore.id));
		const [planCleared] = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, booking.source_key));
		expect(stackCleared.sheets).toBeNull();
		expect(planCleared.sheets).toBeNull();

		const ownCleared = (await own.load((await eventFor(db, orgId, { params: { token: tok }, path: `/v/${tok}`, signedOut: true })) as never)) as unknown as {
			mine: { bookingKey: string; sheets: string }[];
		};
		const cardText = ownCleared.mine.find((m) => m.bookingKey === booking.source_key)?.sheets ?? '';
		expect(cardText).toContain('You need petition sheets');
		expect(cardText).not.toMatch(/\b22\b|\b19\b|\b14\b/);

		up = await loadUpdates();
		notices = up.days.flatMap((d) => d.lines).filter((l) => l.words.includes(`Sheet log row ${rowNum}, Sheets`));
		expect(notices).toHaveLength(2);
		for (const w of allUpdateWords(up)) {
			if (w.includes('Sheet log')) {
				expect(w).not.toMatch(/\b22\b|\b19\b|\b14\b/);
			}
		}
	});

	test('Sheet log Sheets: never rewrites a delivered stack, a closed stack, a past sheet_ask, or history; updates only open ask', async () => {
		const { g } = await setup({ sheetLogIds: ['S0099'] });
		await takeSpots(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKeys: [PLAZA_LATE],
			sheets: { have: true },
			by: `volunteer:${CASEY}`,
			now: nextAt(),
			writer: g.writer
		});
		const [booking] = await forOrg(db, orgId).select(
			schema.booking,
			and(eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, PLAZA_LATE))
		);
		expect((await read(g)).ok).toBe(true);

		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		// An open own-time request writes 4 sheets, and we also place a past closed ask on the same stack id for isolation check.
		const openAsk = await requestSheets(
			db,
			(await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0],
			CASEY,
			{ count: 4, how: 'dropoff', returnHow: 'bring', backBy: '2025-12-19' },
			nextAt(),
			g.writer
		);
		if (!openAsk.ok) throw new Error('expected ok');
		const [askRow] = await forOrg(db, orgId).select(schema.sheet_ask, eq(schema.sheet_ask.id, openAsk.id));
		const [pastAsk] = await forOrg(db, orgId).insert(schema.sheet_ask, {
			person_key: CASEY,
			count: 2,
			how: 'pickup',
			asked_at: BASE_TIME,
			booking_key: booking.source_key,
			stack_id: askRow.stack_id,
			closed_at: BASE_TIME
		});
		const [askStack] = await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.id, askRow.stack_id!));
		const askLogId = askStack.sheet_log_id!;
		const historyBefore = await forOrg(db, orgId).select(schema.change);
		expect((await read(g)).ok).toBe(true);

		// Organizer edits undelivered Sheets from 4 to 8 -> open ask updates to 8, past closed ask stays 2, prior history lines unchanged.
		setSheetCell(g, 'Sheet log', askLogId, 'Sheets', '8');
		expect((await read(g)).ok).toBe(true);
		const [openAfter] = await forOrg(db, orgId).select(schema.sheet_ask, eq(schema.sheet_ask.id, openAsk.id));
		const [pastAfter] = await forOrg(db, orgId).select(schema.sheet_ask, eq(schema.sheet_ask.id, pastAsk.id));
		const [stackAfter] = await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.id, askRow.stack_id!));
		expect(openAfter.count).toBe(8);
		expect(stackAfter.sheets).toBe(8);
		expect(pastAfter.count).toBe(2);
		const historyAfter = await forOrg(db, orgId).select(schema.change);
		for (const prev of historyBefore) {
			const same = historyAfter.find((c) => c.id === prev.id);
			expect(same?.words).toBe(prev.words);
		}

		// Now mark Delivered on in Sheet log AND change Sheets to 9 -> delivered stack and open ask must NOT be rewritten.
		setSheetCell(g, 'Sheet log', askLogId, 'Delivered on', '2025-12-03');
		setSheetCell(g, 'Sheet log', askLogId, 'Sheets', '9');
		expect((await read(g)).ok).toBe(true);
		const [stackDelivered] = await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.id, askRow.stack_id!));
		const [askDelivered] = await forOrg(db, orgId).select(schema.sheet_ask, eq(schema.sheet_ask.id, openAsk.id));
		expect(stackDelivered.sheets).toBe(8);
		expect(askDelivered.count).toBe(8);
	});
});
