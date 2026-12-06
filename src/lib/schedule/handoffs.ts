/**
 * What a handoff's words do to a volunteer's sheet count. Pure: no database,
 * no clock, and nothing from the server modules, so any of them may import it.
 */

/**
 * What each kind does to the counts. Sheets out: "Blank sheets delivered".
 * Sheets back, with their signatures turned in: picked up, dropped off at the
 * office, left at a drop spot, and turned in to the Petition Keeper (C2).
 * "Turned in to campaign" and "Signed sheets with runner" are records only, so
 * they are not in the table: signed sheets in a runner's car are not turned in
 * until the keeper has them (C1, PF12). "Own shift, from stock" puts sheets
 * out with a runner for their own shift (C3). The words the app wrote before it took the workbook's
 * ("Dropped off", "Picked up", "Dropped at the office", "Left at a drop spot")
 * stay as aliases, so rows already logged still count. Any other words count as
 * neither. The match ignores case and spaces at the ends.
 */
const EFFECT = new Map<string, 'out' | 'back' | 'away'>([
	['blank sheets delivered', 'out'],
	['filled sheets picked up', 'back'],
	['filled sheets dropped off', 'back'],
	['sheets left at a drop spot', 'back'],
	['filled sheets turned in', 'back'],
	['own shift, from stock', 'out'],
	// The giver's side of a pass: sheets leave them, no signatures count. The receiver's side is a delivery.
	['sheets passed to someone else', 'away'],
	['dropped off', 'out'],
	['picked up', 'back'],
	['dropped at the office', 'back'],
	['left at a drop spot', 'back']
]);
/** Out, back, away (passed to someone), or null for a record-only or unknown word. */
export const handoffEffect = (what: string | null) => EFFECT.get((what ?? '').trim().toLowerCase()) ?? null;
const effect = handoffEffect;
export const isDrop = (what: string | null) => effect(what) === 'out';
export const isPick = (what: string | null) => effect(what) === 'back';

/** A handoff as the two ledgers read it (C3, PF11). The keys are optional so a bare count of words still reads. */
type Row = { what_happened: string | null; sheets: number | null; person_key?: string; runner_key?: string | null };

const OWN_FROM_STOCK = 'own shift, from stock';
const words = (h: Row) => (h.what_happened ?? '').trim().toLowerCase();

/**
 * A runner's stock row: the runner is both the person and the runner, so the
 * sheets move in or out of the runner's stock. "Own shift, from stock" is the
 * one such row that also counts on the runner's own ledger (C3).
 */
export const isStockRow = (h: Row) => !!h.runner_key && h.runner_key === h.person_key && words(h) !== OWN_FROM_STOCK;

/** The volunteer ledger: each row on its `person_key`, a runner's stock rows left out (PF11). */
export const ownRows = <T extends Row>(rows: T[]): T[] => rows.filter((h) => !isStockRow(h));

/**
 * Sheets out per volunteer from their handoffs: drop-offs less sheets back. A
 * runner's stock is never a volunteer's sheets out (C3), so a delivery from a
 * runner counts here on the volunteer it went to.
 */
export const sheetsOutFrom = (rows: Row[]) =>
	ownRows(rows).reduce((n, h) => n + (isDrop(h.what_happened) ? (h.sheets ?? 0) : isPick(h.what_happened) || effect(h.what_happened) === 'away' ? -(h.sheets ?? 0) : 0), 0);

/**
 * B13: whether the volunteer ledger has a delivery dated on or after `day`,
 * so the sheets came for an answer given that day, not for an earlier shift.
 */
export const droppedSince = (rows: (Row & { date: string })[], day: string) => ownRows(rows).some((h) => isDrop(h.what_happened) && h.date >= day);

/**
 * The runner ledger (C3, PF11): blank sheets into the runner's stock less
 * blank sheets out of it. In: the runner's stock rows that put sheets out.
 * Out: their stock rows that bring sheets back or pass them on, "Own shift,
 * from stock", and every delivery the runner made to someone else (a row on
 * that person with the runner's key). Signed sheets never count here.
 */
export function runnerStock(rows: Row[], runnerKey: string): number {
	let n = 0;
	for (const h of rows) {
		if (h.runner_key !== runnerKey) continue;
		const sheets = h.sheets ?? 0;
		const e = effect(h.what_happened);
		if (h.person_key === runnerKey) {
			if (words(h) === OWN_FROM_STOCK) n -= sheets;
			else if (e === 'out') n += sheets;
			else if (e === 'back' || e === 'away') n -= sheets;
		} else if (e === 'out') n -= sheets;
	}
	return n;
}
