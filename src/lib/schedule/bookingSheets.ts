/**
 * One booking's sheets, as the tags and Sheets to distribute both read them:
 * whether a giver is named, and the flat tag (8.1). Pure: no database, no
 * clock. Imports only other pure schedule modules, so either side may use it.
 */
import type { GiverKind } from '../server/db/schema';
import { isLiveRun, isSignedPickup, outFor, sheetsAssigned } from './custody';
import { sheetTag, type PlanLike, type Tone } from './sheets';

const filled = (v: string | null | undefined) => (v ?? '').trim() !== '';

export type BookingSheetsPlan = PlanLike & { giver_kind: GiverKind | null; assigned_at: Date | null; answered_at: Date };

export type BookingSheetsRun = { kind: 'delivery' | 'pickup'; runner: string | null; done_at: Date | null; flag: string | null; blank?: boolean | null };

export function bookingSheets(i: {
	plan: BookingSheetsPlan | null;
	/** The person's runs. */
	runs: BookingSheetsRun[];
	/** The person's sheets out on the volunteer ledger. */
	sheetsOut: number;
	/** A delivery is logged on or after this plan's answer (`droppedSince`, B13). */
	droppedSince: boolean;
	/** The giver the workbook names for this booking (S14). */
	workbookGiver: string | null;
	/** The group still reads the workbook (mirror, synced): only then does its giver count. */
	readsWorkbook: boolean;
	/** Synced: whether the Onboarding form is on file; null where it does not apply. */
	setupOnFile: boolean | null;
	/** The person's address on People, with the unit. */
	home: string | null;
	shiftDate: string;
	today: string;
}): { assigned: boolean; tag: { words: string; tone: Tone }; deliverTo: string | null } {
	const { plan } = i;
	// A cancelled or replaced run is off the plan: it neither plans nor delivers.
	const runs = i.runs.filter(isLiveRun);
	// B13: sheets still out from an earlier shift do not meet a drop-off or pickup asked for this one.
	const out = outFor(i.sheetsOut, plan?.has, i.droppedSince);
	const assigned = sheetsAssigned({
		giverKind: plan?.giver_kind ?? null,
		assignedAt: plan?.assigned_at ?? null,
		// Any open run with a runner counts as planned; for a plan that asks for new paper, only a delivery does (B13):
		// a pickup of an earlier shift's signed sheets brings nothing for this one. Blank sheets back (`isBlankPickup`) plan nothing.
		runPlanned: runs.some((r) => !r.done_at && filled(r.runner) && (r.kind === 'delivery' || (isSignedPickup(r) && plan?.has !== 'dropoff' && plan?.has !== 'pickup'))),
		workbookGiver: i.readsWorkbook ? i.workbookGiver : null,
		sheetsOut: out
	});
	// A done delivery counts for this plan only when it was done after the answer.
	const delivered =
		out > 0 || (!!plan && runs.some((r) => r.kind === 'delivery' && r.done_at && r.done_at.getTime() >= plan.answered_at.getTime()));
	const deliverTo = filled(plan?.deliver_to) ? plan!.deliver_to!.trim() : i.home;
	const tag = sheetTag({ plan, assigned, delivered, setupOnFile: i.setupOnFile, hasAddress: !!deliverTo, shiftDate: i.shiftDate, today: i.today });
	return { assigned, tag, deliverTo };
}
