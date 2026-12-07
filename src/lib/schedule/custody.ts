/**
 * Custody rules for petition sheets: who has them, whether a way back is
 * planned, whether a report is in, whether signatures are back. Pure: no
 * database, no clock. Dates are ISO text.
 */
import type { GiverKind, ReportReturn, SheetHas } from '../server/db/schema';

/** The late rules and windows, in days (Q8, Q13, Q29). */
export const LATE = {
	notCalledDays: 3,
	sheetsSoonDays: 3,
	noReportDays: 2,
	noTimeDays: 1,
	noCollectorDays: 1,
	returnOverdueDays: 1,
	reportOfferDays: 14,
	reportAskDays: 3,
	arrangeDays: 7,
	signupWindowDays: 30,
	/** Stop 3: the handoff day passed a day ago (PF28). */
	deliveredLateDays: 1,
	/** Stop 7 holds a person this long from reaching it, then they leave the line (Dom, 2026-12-06: the mockup's 14). */
	STOP7_DAYS: 14
} as const;

const filled = (s: string | null | undefined): boolean => s != null && s.trim() !== '';

/** A run still on the plan: not called off (S11) and not replaced by a new giver. Done or not is the caller's question. */
export const isLiveRun = (r: { flag: string | null }): boolean => r.flag !== 'cancelled' && r.flag !== 'cancelled-kept' && r.flag !== 'replaced';

/**
 * A pickup of blank sheets back from a dropped shift (the board's "Get the
 * blank sheets back", spec 8.2), marked on the run. Every reader of pickups
 * asks this first: a blank pickup is never signed sheets, never custody of
 * signatures, and never called off by a receipt.
 */
export const isBlankPickup = (r: { kind: string; blank?: boolean | null }): boolean => r.kind === 'pickup' && r.blank === true;
/** A pickup of signed sheets: any pickup not of blank sheets. */
export const isSignedPickup = (r: { kind: string; blank?: boolean | null }): boolean => r.kind === 'pickup' && r.blank !== true;

/**
 * B13: the sheets out that count for a shift ahead. A plan that asks for new
 * paper (a drop-off, or a pickup at a spot) is met only by sheets delivered on
 * or after its answer (`droppedSince`), so sheets still out from an earlier
 * shift neither assign nor deliver the new one.
 */
export function outFor(sheetsOut: number, has: SheetHas | null | undefined, droppedSince: boolean): number {
	return (has === 'dropoff' || has === 'pickup') && !droppedSince ? 0 : sheetsOut;
}

/** Rule 2 (S14): a giver is named. `sheetsOut` is the volunteer ledger only; runner stock never counts (C3). */
export function sheetsAssigned(i: {
	giverKind: GiverKind | null;
	assignedAt: Date | null;
	runPlanned: boolean;
	workbookGiver: string | null;
	sheetsOut: number;
}): boolean {
	return (
		i.runPlanned ||
		(i.giverKind !== null && i.assignedAt !== null) ||
		filled(i.workbookGiver) ||
		i.sheetsOut > 0
	);
}

/** Rule 2 (S16): the sheets are with the volunteer. A member's handover happens at the shift. */
export function inHand(i: {
	sheetsOut: number;
	giverKind: GiverKind | null;
	assignedAt: Date | null;
	memberAtShift: boolean;
	shiftStarted: boolean;
}): boolean {
	if (i.sheetsOut > 0) return true;
	if (i.giverKind === 'own' && i.assignedAt !== null) return true;
	return i.giverKind === 'member' && i.assignedAt !== null && i.memberAtShift && i.shiftStarted;
}

/** 9.1, S7, S10: a way back is planned only when a named campaign person will take the sheets. */
export function returnPlanned(i: {
	how: ReportReturn | null;
	where: string | null;
	when: string | null;
	keptForDay: string | null;
	run: { runner: boolean; date: string | null } | null;
	spotTaker: string | null;
	collector: string | null;
	handoverToMember: boolean;
	workbookCollector: string | null;
}): { planned: boolean; gap: string | null } {
	const yes = { planned: true, gap: null };
	const no = (gap: string | null) => ({ planned: false, gap });
	const runReady = i.run !== null && i.run.runner && filled(i.run.date);
	const time = filled(i.when) || (i.run !== null && filled(i.run.date));
	switch (i.how) {
		case 'pickup':
			if (!time) return no('Said pickup, no time set');
			if (!filled(i.where)) return no('No address');
			return runReady || filled(i.collector) || filled(i.workbookCollector)
				? yes
				: no('Nobody to pick up yet');
		case 'dropoff':
			if (!time) return no('Said drop-off, no time set');
			if (filled(i.spotTaker) || filled(i.collector) || filled(i.workbookCollector)) return yes;
			return no(filled(i.where) ? `Nobody to take them at ${i.where}` : 'Nobody to take them yet');
		case 'handover':
			if (i.handoverToMember || filled(i.workbookCollector)) return yes;
			if (filled(i.collector)) return no(`With ${i.collector}, nobody to collect yet`);
			// Nobody named: "I'll bring them to you" (spec 6), to an organizer once a time is set (D1 fix round 1).
			return filled(i.when) ? yes : no('Waiting to hear when');
		case 'keep':
			return no(filled(i.keptForDay) ? `Kept for ${i.keptForDay}'s shift` : 'Kept for a later shift');
		case 'none':
			return no(null);
		default:
			return no('No way back yet');
	}
}

/** S12: a report is in from any record that shows it. */
export function reportIn(i: {
	finishedAt: Date | null;
	afterDone: boolean;
	attendance: string | null;
	withCirculator: number | null;
	receipt: boolean;
}): boolean {
	return (
		i.finishedAt !== null ||
		i.afterDone ||
		i.attendance === 'no-show' ||
		i.withCirculator !== null ||
		i.receipt
	);
}

type Receipts = {
	retriever: string | null;
	inFieldHands: number | null;
	validated: number | null;
	pickedUpOn: string | null;
	keeperReceivedOn: string | null;
	keeperReceipt: boolean;
};

const receipt = (i: Receipts): boolean =>
	filled(i.retriever) ||
	i.inFieldHands !== null ||
	i.validated !== null ||
	filled(i.pickedUpOn) ||
	filled(i.keeperReceivedOn) ||
	i.keeperReceipt;

/** S13: nothing to bring back. Got none, didn't go, or said they hold nothing. */
export function nothingToBring(i: {
	attendance: string | null;
	withCirculator: number | null;
	went: 'yes' | 'no' | null;
	signatures: number | null;
	returnHow: ReportReturn | null;
}): boolean {
	return i.attendance === 'no-show' || i.withCirculator === 0 || i.went === 'no' || i.signatures === 0 || i.returnHow === 'none';
}

/** S13: any receipt, or nothing to bring back. A runner's Done is not an input. */
export function signaturesBack(i: Receipts & { nothingToBring: boolean }): boolean {
	return i.nothingToBring || receipt(i);
}

/** R6: the report is read only once custody moved. */
export function reportLocked(i: Receipts & { runDone: boolean }): boolean {
	return i.runDone || receipt(i);
}

/** R7: the booking's own cell, else the report's. */
export function signaturesOf(
	b: { signatures: number | null },
	r: { signatures: number | null } | null
): number | null {
	return b.signatures ?? r?.signatures ?? null;
}
