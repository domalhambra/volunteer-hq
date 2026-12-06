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

/** Sheets out per volunteer from their handoffs: drop-offs less sheets back. */
export const sheetsOutFrom = (rows: { what_happened: string | null; sheets: number | null }[]) =>
	rows.reduce((n, h) => n + (isDrop(h.what_happened) ? (h.sheets ?? 0) : isPick(h.what_happened) || effect(h.what_happened) === 'away' ? -(h.sheets ?? 0) : 0), 0);
