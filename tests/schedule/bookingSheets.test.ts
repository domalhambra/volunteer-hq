import { describe, expect, test } from 'vitest';
import { bookingSheets, type BookingSheetsPlan } from '../../src/lib/schedule/bookingSheets';

const answered = new Date('2025-12-05T15:00:00Z');
const plan = (over: Partial<BookingSheetsPlan> = {}): BookingSheetsPlan => ({
	has: 'dropoff',
	sheets: 20,
	deliver_to: '12 Sample St NE',
	want_by: null,
	pickup_at: null,
	giver_day: null,
	return_how: 'handover',
	return_where: null,
	giver_kind: null,
	assigned_at: null,
	answered_at: answered,
	...over
});
const base = { plan: plan(), runs: [], sheetsOut: 0, droppedSince: true, workbookGiver: null, readsWorkbook: false, setupOnFile: null, home: '9 Example Ave NW', shiftDate: '2025-12-09', today: '2025-12-08' };

describe('bookingSheets, shared by the tags and Sheets to distribute', () => {
	test('a workbook giver counts only where the group still reads the workbook (S14)', () => {
		expect(bookingSheets({ ...base, workbookGiver: 'Alex Sample', readsWorkbook: false }).assigned).toBe(false);
		expect(bookingSheets({ ...base, workbookGiver: 'Alex Sample', readsWorkbook: true }).assigned).toBe(true);
	});

	test('the drop-off address is the plan’s when filled, else the address on People', () => {
		expect(bookingSheets(base).deliverTo).toBe('12 Sample St NE');
		expect(bookingSheets({ ...base, plan: plan({ deliver_to: '  ' }) }).deliverTo).toBe('9 Example Ave NW');
		expect(bookingSheets({ ...base, plan: plan({ deliver_to: '' }), home: null }).deliverTo).toBeNull();
	});

	test('any open run with a runner counts as planned, of either kind', () => {
		expect(bookingSheets({ ...base, runs: [{ kind: 'delivery', runner: null, done_at: null, flag: null }] }).assigned).toBe(false);
		expect(bookingSheets({ ...base, plan: plan({ has: 'have' }), runs: [{ kind: 'pickup', runner: 'Alex Sample', done_at: null, flag: null }] }).assigned).toBe(true);
	});

	test('B13: for a drop-off asked for, a pickup of an earlier shift and sheets still out do not assign it', () => {
		const pickup = { kind: 'pickup' as const, runner: 'Alex Sample', done_at: null, flag: null };
		expect(bookingSheets({ ...base, runs: [pickup] }).assigned).toBe(false);
		expect(bookingSheets({ ...base, sheetsOut: 6, droppedSince: false }).assigned).toBe(false);
		expect(bookingSheets({ ...base, sheetsOut: 6, droppedSince: false }).tag.words).toBe('Needs a drop-off');
		expect(bookingSheets({ ...base, runs: [{ ...pickup, kind: 'delivery' }] }).assigned).toBe(true);
	});

	test('a cancelled or replaced run neither plans nor delivers', () => {
		const run = { kind: 'delivery' as const, runner: 'Alex Sample', done_at: null, flag: null };
		expect(bookingSheets({ ...base, runs: [run] }).assigned).toBe(true);
		expect(bookingSheets({ ...base, runs: [{ ...run, flag: 'cancelled' }] }).assigned).toBe(false);
		expect(bookingSheets({ ...base, runs: [{ ...run, flag: 'replaced' }] }).assigned).toBe(false);
		const done = { ...run, done_at: new Date('2025-12-06T15:00:00Z') };
		const words = (runs: object[]) => bookingSheets({ ...base, runs: runs as never }).tag.words;
		expect(words([{ ...done, flag: 'cancelled' }])).toBe(words([]));
	});

	test('delivered: sheets out, or a delivery done after this answer', () => {
		const before = { kind: 'delivery' as const, runner: 'Alex Sample', done_at: new Date('2025-12-01T15:00:00Z'), flag: null };
		const after = { ...before, done_at: new Date('2025-12-06T15:00:00Z') };
		const words = (over: object) => bookingSheets({ ...base, ...over }).tag.words;
		expect(words({ runs: [before] })).toBe(words({ runs: [] }));
		expect(words({ runs: [after] })).toBe(words({ sheetsOut: 5 }));
		expect(words({ runs: [after] })).not.toBe(words({ runs: [] }));
	});
});

test('a blank pick-up with a runner plans nothing for later shifts; a signed one does (F1 fix round 2)', () => {
	const pickup = { kind: 'pickup' as const, runner: 'Rowan Example', done_at: null, flag: null };
	const other = { ...base, plan: plan({ has: 'unsure' }) };
	expect(bookingSheets({ ...other, runs: [pickup] }).assigned).toBe(true);
	expect(bookingSheets({ ...other, runs: [{ ...pickup, blank: true }] }).assigned).toBe(false);
});
