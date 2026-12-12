import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { saveUsualDays } from '../../src/lib/server/app/volunteer';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import {
	readUsualDays,
	readUsualTimes,
	slotsFit,
	USUAL_DAY_TOKENS,
	USUAL_TIME_TOKENS,
	usualDaysCell,
	usualTimesCell,
	asNewTimes
} from '../../src/lib/schedule/usualDays';
import { timesFit } from '../../src/lib/schedule/fit';
import type { Workbook } from '../../src/lib/workbook/shape';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute as compute, syncedWorkbook as synced } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

// Made-up people only (tests/fixtures/workbook.ts).
type Db = Awaited<ReturnType<typeof testDb>>;
const BLAKE = 'email:blake@example.org';

describe('the Usual days and Usual times chips (pure)', () => {
	test('the dropdown tokens are exactly the change list\'s', () => {
		expect(USUAL_DAY_TOKENS).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
		expect(USUAL_TIME_TOKENS).toEqual(['7am–10am', '10am–2pm', '2pm–6pm', '6pm or later']);
	});

	test('a cell is the picked tokens in dropdown order, comma and space separated; unknown words drop', () => {
		expect(usualDaysCell(['Sat', 'Mon'])).toBe('Mon, Sat');
		expect(usualDaysCell(['Sat', 'Funday'])).toBe('Sat');
		expect(usualDaysCell([])).toBe('');
		expect(usualTimesCell(['Evening', 'Morning'])).toBe('Morning, Evening');
		// Phase 2: the old slot words are never written, and unknown words drop.
		expect(usualTimesCell(['6pm or later', '10am–2pm'])).toBe('');
		expect(usualTimesCell(['Mornings'])).toBe('');
	});

	test('phase 2: an old slot word shows as the new words it covers', () => {
		expect(asNewTimes(['7am–10am'])).toEqual(['Morning']);
		expect(asNewTimes(['10am–2pm'])).toEqual(['Morning', 'Afternoon']);
		expect(asNewTimes(['2pm–6pm'])).toEqual(['Afternoon']);
		expect(asNewTimes(['6pm or later'])).toEqual(['Evening']);
		expect(asNewTimes(['Evening', '7am–10am', 'Morning'])).toEqual(['Morning', 'Evening']);
		expect(asNewTimes([])).toEqual([]);
	});

	test('reading a cell back: chip words, and old typed days by their first three letters', () => {
		expect(readUsualDays('Mon, Sat')).toEqual(['Mon', 'Sat']);
		expect(readUsualDays('Thursdays and Saturdays')).toEqual(['Thu', 'Sat']);
		expect(readUsualDays('Every day')).toEqual([...USUAL_DAY_TOKENS]);
		expect(readUsualDays(null)).toEqual([]);
		expect(readUsualTimes('10am–2pm, 6pm or later')).toEqual(['10am–2pm', '6pm or later']);
		// A hyphen typed for the en dash still reads.
		expect(readUsualTimes('10am-2pm')).toEqual(['10am–2pm']);
		// Phase 1: new words read too, case-insensitively, and mixed cells keep fixed order.
		expect(readUsualTimes('Morning, Afternoon, Evening')).toEqual(['Morning', 'Afternoon', 'Evening']);
		expect(readUsualTimes('evening, 10am–2pm, morning')).toEqual(['10am–2pm', 'Morning', 'Evening']);
		// Unknown words (and plural "Mornings") are ignored by readUsualTimes.
		expect(readUsualTimes('Mornings')).toEqual([]);
		expect(readUsualTimes('Midday, Overnight')).toEqual([]);
		expect(readUsualTimes('Morning, Midday')).toEqual(['Morning']);
	});

	test('a start fits the slots picked; text with no slot falls back to the old rule', () => {
		expect(slotsFit('10am–2pm', '11:00')).toBe(true);
		expect(slotsFit('10am–2pm', '14:00')).toBe(false);
		expect(slotsFit('10am–2pm, 6pm or later', '19:30')).toBe(true);
		// New words and hour boundaries: Morning [0, 12), Afternoon [12, 17), Evening [17, 24).
		expect(slotsFit('Morning', '09:30')).toBe(true);
		expect(slotsFit('Morning', '11:59')).toBe(true);
		expect(slotsFit('Morning', '12:00')).toBe(false);
		expect(slotsFit('Afternoon', '11:59')).toBe(false);
		expect(slotsFit('Afternoon', '12:00')).toBe(true);
		expect(slotsFit('Afternoon', '16:59')).toBe(true);
		expect(slotsFit('Afternoon', '17:00')).toBe(false);
		expect(slotsFit('Evening', '16:59')).toBe(false);
		expect(slotsFit('Evening', '17:00')).toBe(true);
		// Mixed old and new words in one cell.
		expect(slotsFit('Morning, 2pm–6pm', '09:30')).toBe(true);
		expect(slotsFit('Morning, 2pm–6pm', '15:00')).toBe(true);
		expect(slotsFit('Morning, 2pm–6pm', '13:00')).toBe(false);
		// Unknown words fall back to null.
		expect(slotsFit('Mornings', '09:00')).toBeNull();
		expect(slotsFit('Midday', '12:00')).toBeNull();
		expect(timesFit('7am–10am', '09:00')).toBe(true);
		expect(timesFit('7am–10am', '13:00')).toBe(false);
		expect(timesFit('Mornings', '09:00')).toBe(true);
		expect(timesFit('Morning', '09:30')).toBe(true);
		expect(timesFit('Morning', '13:00')).toBe(false);
	});
});

/** The synced workbook with People's ID column, as the live one has it. */
function withPeopleIds(wb: Workbook): Workbook {
	return { ...wb, People: wb['People'].map((row, i) => [...row, i === 0 ? 'ID' : `pid${i + 1}`]) };
}

describe('My usual days in a synced group: People H and I through the outbox', () => {
	let db: Db;
	let orgId: string;
	let wb: Workbook;
	beforeEach(async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		db = await testDb();
		wb = withPeopleIds(synced());
		orgId = await seededGroup(db, shown(wb, compute));
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
	});
	afterEach(() => vi.restoreAllMocks());

	const group = { id: '', mode: 'synced' as const };
	const save = (days: string[], times: string[]) => saveUsualDays(db, { ...group, id: orgId }, BLAKE, { days, times }, `volunteer:${BLAKE}`);
	const person = async () => (await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, BLAKE)))[0];
	const cell = (g: ReturnType<typeof sheetsHolding>, id: string, header: string) => {
		const grid = g.wb['People'];
		const h = grid[0] as string[];
		return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)];
	};

	test('a save sets the person and queues People "Usual days" = "Mon, Sat" on the row\'s ID, expecting the value last read', async () => {
		const before = await person();
		expect(before.usual_days).toBe('Sat');
		expect(await save(['Sat', 'Mon'], ['Evening', 'Morning'])).toEqual({ changed: true });
		expect(await person()).toMatchObject({ usual_days: 'Mon, Sat', usual_times: 'Morning, Evening' });
		const [w] = await forOrg(db, orgId).select(schema.sheet_write);
		expect(w).toMatchObject({
			tab: 'People',
			sheet_id: before.sheet_id,
			kind: 'update',
			record_key: BLAKE,
			cells: { 'Usual days': 'Mon, Sat', 'Usual times': 'Morning, Evening' }
		});
		expect(w.expect).toMatchObject({ 'Usual days': 'Sat', 'Usual times': 'Afternoons' });
		// One history line.
		const lines = await forOrg(db, orgId).select(schema.change);
		expect(lines.filter((c) => c.words === 'Blake changed their usual days.')).toHaveLength(1);
	});

	test('saving the same chips again changes nothing and queues nothing', async () => {
		await save(['Sat'], []);
		await forOrg(db, orgId).delete(schema.sheet_write);
		expect(await save(['Sat'], [])).toEqual({ changed: false });
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toHaveLength(0);
	});

	test('the drain writes both cells, and the next read reads them back', async () => {
		const g = sheetsHolding(wb, compute);
		await save(['Mon', 'Sat'], ['Afternoon']);
		const id = (await person()).sheet_id!;
		expect(await drainWrites(db, orgId, new Date(), g.writer)).toEqual({ written: 1, failed: 0 });
		expect(cell(g, id, 'Usual days')).toBe('Mon, Sat');
		expect(cell(g, id, 'Usual times')).toBe('Afternoon');
		expect((await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token })).ok).toBe(true);
		expect(await person()).toMatchObject({ usual_days: 'Mon, Sat', usual_times: 'Afternoon' });
	});

	test('a read before the drain keeps the volunteer\'s choice', async () => {
		const g = sheetsHolding(wb, compute);
		await save(['Mon'], []);
		expect((await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token })).ok).toBe(true);
		expect((await person()).usual_days).toBe('Mon');
	});

	test('never over a value someone typed in the workbook after the read: the write is held', async () => {
		const g = sheetsHolding(wb, compute);
		await save(['Mon'], []);
		const id = (await person()).sheet_id!;
		const grid = g.wb['People'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === id)![h.indexOf('Usual days')] = 'Tue, Wed';
		const sent = await drainWrites(db, orgId, new Date(), g.writer);
		expect(sent.written).toBe(0);
		expect(cell(g, id, 'Usual days')).toBe('Tue, Wed');
		const [w] = await forOrg(db, orgId).select(schema.sheet_write);
		expect(w.held_at).not.toBeNull();
	});

	test('a moved group saves the chips and writes nothing', async () => {
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		expect(await saveUsualDays(db, { id: orgId, mode: 'moved' }, BLAKE, { days: ['Sun'], times: [] }, 'x')).toEqual({ changed: true });
		expect((await person()).usual_days).toBe('Sun');
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toHaveLength(0);
	});

	test('phase 2: saving writes the new words only; an old cell becomes the new words the page showed ticked', async () => {
		await forOrg(db, orgId).update(schema.person, { usual_days: 'Sat', usual_times: '10am–2pm' }, eq(schema.person.source_key, BLAKE));
		// The page shows 10am–2pm as Morning and Afternoon ticked; saving those writes the new words.
		expect(await save(['Sat'], ['Morning', 'Afternoon'])).toEqual({ changed: true });
		expect((await person()).usual_times).toBe('Morning, Afternoon');
		// Saving the same again changes nothing.
		expect(await save(['Sat'], ['Afternoon', 'Morning'])).toEqual({ changed: false });
		// No chips ticked clears the times.
		expect(await save(['Sat'], [])).toEqual({ changed: true });
		expect((await person()).usual_times).toBeNull();
	});

});
