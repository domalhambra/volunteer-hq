import { describe, expect, test } from 'vitest';
import {
	LATE,
	inHand,
	reportIn,
	reportLocked,
	returnPlanned,
	sheetsAssigned,
	signaturesBack,
	signaturesOf
} from '../../src/lib/schedule/custody';
import { runnerStock, sheetsOutFrom } from '../../src/lib/schedule/handoffs';

const none = { giverKind: null, assignedAt: null, runPlanned: false, workbookGiver: null, sheetsOut: 0 } as const;
const when = new Date('2026-12-01T10:00:00Z');

describe('sheetsAssigned', () => {
	test('a workbook giver assigns the sheets in every mode that reads', () => {
		expect(sheetsAssigned({ ...none, workbookGiver: 'Alex Sample' })).toBe(true);
	});
	test('a run, a named giver with a date, or sheets out each assign', () => {
		expect(sheetsAssigned({ ...none, runPlanned: true })).toBe(true);
		expect(sheetsAssigned({ ...none, giverKind: 'spot', assignedAt: when })).toBe(true);
		expect(sheetsAssigned({ ...none, sheetsOut: 5 })).toBe(true);
	});
	test('a giver with no assigned_at, or a blank workbook giver, does not', () => {
		expect(sheetsAssigned({ ...none, giverKind: 'spot' })).toBe(false);
		expect(sheetsAssigned({ ...none, workbookGiver: '  ' })).toBe(false);
	});
	test('runner stock is not sheets out (C3)', () => {
		// A runner's own stock: 40 blank sheets into the runner's car, logged on the runner with the runner's key.
		const R = 'email:runner@example.org';
		const stock = [{ what_happened: 'Blank sheets delivered', sheets: 40, person_key: R, runner_key: R }];
		expect(runnerStock(stock, R)).toBe(40);
		expect(sheetsOutFrom(stock)).toBe(0);
		expect(sheetsAssigned({ ...none, sheetsOut: sheetsOutFrom(stock) })).toBe(false);
		// Taking 5 from that stock for the runner's own shift puts those 5 out on the runner.
		const own = [...stock, { what_happened: 'Own shift, from stock', sheets: 5, person_key: R, runner_key: R }];
		expect(sheetsOutFrom(own)).toBe(5);
		expect(sheetsAssigned({ ...none, sheetsOut: sheetsOutFrom(own) })).toBe(true);
	});
});

describe('inHand', () => {
	const base = { sheetsOut: 0, giverKind: null, assignedAt: null, memberAtShift: false, shiftStarted: false } as const;
	test('a member at the shift puts sheets in hand only when the shift starts', () => {
		const m = { ...base, giverKind: 'member', assignedAt: when, memberAtShift: true } as const;
		expect(inHand({ ...m, shiftStarted: false })).toBe(false);
		expect(inHand({ ...m, shiftStarted: true })).toBe(true);
	});
	test('sheets out or the volunteer own sheets are in hand; a drop spot giver is not until sheets are out', () => {
		expect(inHand({ ...base, sheetsOut: 3 })).toBe(true);
		expect(inHand({ ...base, giverKind: 'own', assignedAt: when })).toBe(true);
		expect(inHand({ ...base, giverKind: 'spot', assignedAt: when })).toBe(false);
		expect(inHand({ ...base, giverKind: 'member', assignedAt: when, memberAtShift: false, shiftStarted: true })).toBe(false);
	});
});

describe('returnPlanned', () => {
	const base = { how: null, where: null, when: null, keptForDay: null, run: null, spotTaker: null, collector: null, handoverToMember: false, workbookCollector: null } as const;
	test('a return is planned only when a named collector will take the sheets', () => {
		const pick = { ...base, how: 'pickup', where: '12 Sample St', when: 'Sunday' } as const;
		expect(returnPlanned(pick)).toEqual({ planned: false, gap: 'Nobody to pick up yet' });
		expect(returnPlanned({ ...pick, run: { runner: true, date: '2026-12-06' } })).toEqual({ planned: true, gap: null });
		expect(returnPlanned({ ...pick, run: { runner: false, date: '2026-12-06' } }).gap).toBe('Nobody to pick up yet');
		expect(returnPlanned({ ...pick, when: null }).gap).toBe('Said pickup, no time set');
		expect(returnPlanned({ ...pick, where: null, collector: 'Alex Sample' }).gap).toBe('No address');
		const drop = { ...base, how: 'dropoff', where: 'Office front desk', when: 'Thursday' } as const;
		expect(returnPlanned({ ...drop, spotTaker: 'Dana Organizer' })).toEqual({ planned: true, gap: null });
		expect(returnPlanned(drop)).toEqual({ planned: false, gap: 'Nobody to take them at Office front desk' });
		expect(returnPlanned({ ...drop, when: null }).gap).toBe('Said drop-off, no time set');
	});
	test('a handover to a member is planned; a typed name waits', () => {
		const h = { ...base, how: 'handover' } as const;
		expect(returnPlanned({ ...h, handoverToMember: true })).toEqual({ planned: true, gap: null });
		expect(returnPlanned({ ...h, collector: 'Casey' })).toEqual({ planned: false, gap: 'With Casey, nobody to collect yet' });
	});
	test('keep, unsure and null', () => {
		expect(returnPlanned({ ...base, how: 'keep', keptForDay: 'Tuesday' })).toEqual({ planned: false, gap: "Kept for Tuesday's shift" });
		expect(returnPlanned({ ...base, how: 'keep' }).gap).toBe('Kept for a later shift');
		expect(returnPlanned({ ...base, how: 'unsure' }).gap).toBe('No way back yet');
		expect(returnPlanned(base).gap).toBe('No way back yet');
	});
	test('synced: the workbook collector with a time is planned', () => {
		expect(returnPlanned({ ...base, how: 'pickup', where: '12 Sample St', when: 'Sunday', workbookCollector: 'Alex Sample' }).planned).toBe(true);
	});
});

describe('reportIn', () => {
	const off = { finishedAt: null, afterDone: false, attendance: null, withCirculator: null, receipt: false };
	test('a report is in from any record that shows it', () => {
		expect(reportIn(off)).toBe(false);
		expect(reportIn({ ...off, finishedAt: when })).toBe(true);
		expect(reportIn({ ...off, afterDone: true })).toBe(true);
		expect(reportIn({ ...off, attendance: 'no-show' })).toBe(true);
		expect(reportIn({ ...off, attendance: 'showed' })).toBe(false);
		expect(reportIn({ ...off, attendance: 'late' })).toBe(false);
		expect(reportIn({ ...off, withCirculator: 0 })).toBe(true);
		expect(reportIn({ ...off, receipt: true })).toBe(true);
	});
});

describe('signaturesBack', () => {
	const off = { retriever: null, inFieldHands: null, validated: null, pickedUpOn: null, keeperReceivedOn: null, keeperReceipt: false, nothingToBring: false };
	test('signatures are back on any receipt, never on a runner Done alone', () => {
		expect(signaturesBack(off)).toBe(false);
		expect(signaturesBack({ ...off, retriever: 'Alex Sample' })).toBe(true);
		expect(signaturesBack({ ...off, inFieldHands: 10 })).toBe(true);
		expect(signaturesBack({ ...off, validated: 8 })).toBe(true);
		expect(signaturesBack({ ...off, pickedUpOn: '2026-12-06' })).toBe(true);
		expect(signaturesBack({ ...off, keeperReceivedOn: '2026-12-07' })).toBe(true);
		expect(signaturesBack({ ...off, keeperReceipt: true })).toBe(true);
	});
	test('a report with nothing to bring back counts as back', () => {
		expect(signaturesBack({ ...off, nothingToBring: true })).toBe(true);
	});
});

describe('reportLocked', () => {
	const off = { retriever: null, inFieldHands: null, validated: null, pickedUpOn: null, keeperReceivedOn: null, keeperReceipt: false, runDone: false };
	test('the report locks once custody moved', () => {
		expect(reportLocked(off)).toBe(false);
		expect(reportLocked({ ...off, retriever: 'Alex Sample' })).toBe(true);
		expect(reportLocked({ ...off, inFieldHands: 4 })).toBe(true);
		expect(reportLocked({ ...off, validated: 4 })).toBe(true);
		expect(reportLocked({ ...off, pickedUpOn: '2026-12-06' })).toBe(true);
		expect(reportLocked({ ...off, keeperReceivedOn: '2026-12-06' })).toBe(true);
		expect(reportLocked({ ...off, runDone: true })).toBe(true);
	});
});

test('the Petition figures read the report when the booking cell is blank', () => {
	expect(signaturesOf({ signatures: null }, { signatures: 34 })).toBe(34);
	expect(signaturesOf({ signatures: 30 }, { signatures: 34 })).toBe(30);
	expect(signaturesOf({ signatures: null }, null)).toBe(null);
});

test('LATE holds the spec numbers', () => {
	// Dom, 2026-12-06 (B12, M6): the mockup's 14 days at stop 7.
	expect(LATE).toEqual({ notCalledDays: 3, sheetsSoonDays: 3, noReportDays: 2, noTimeDays: 1, noCollectorDays: 1, returnOverdueDays: 1, reportOfferDays: 14, reportAskDays: 5, arrangeDays: 7, signupWindowDays: 30, deliveredLateDays: 1, STOP7_DAYS: 14 });
});
