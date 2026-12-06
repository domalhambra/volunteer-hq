/**
 * The sheet badge (G4, P9, P10): a small stack of paper, the count large, the
 * kind in words. One quiet colored edge per kind, never red: red stays for
 * late. Pure; `SheetBadge.svelte` draws it.
 */
import type { SheetHas } from '../server/db/schema';

/** need: azurite, a count asked for or on the record; said: limonite, their guess; signed: graphite; own: malachite, their own on the record. */
export type BadgeTone = 'need' | 'said' | 'signed' | 'own';
export type SheetBadge = { n: number; unit: string; what: string; tone: BadgeTone };

const unit = (n: number, kind = '') => `${kind}${n === 1 ? 'sheet' : 'sheets'}`;

/** What each sign-up answer says the count is for (threads 0e488c85, e4dae98e). */
const FOR: Record<SheetHas, string> = {
	dropoff: 'needed, we drop them off',
	pickup: 'needed, they pick them up',
	print: 'needed, they print their own',
	unsure: 'needed, way not chosen yet',
	have: 'their guess, not on the record'
};

/** A stop 2 row's count: "40 sheets needed, we drop them off". No count, no badge. */
export function needBadge(has: SheetHas | null, sheets: number | null): SheetBadge | null {
	if (sheets === null || sheets <= 0) return null;
	if (has === 'have') return { n: sheets, unit: unit(sheets, 'blank '), what: FOR.have, tone: 'said' };
	return { n: sheets, unit: unit(sheets), what: FOR[has ?? 'unsure'], tone: 'need' };
}

/** How the sheets reach a stop 3 row, and when: "drop Tue Dec 8", "pickup Fri Dec 11", "handed over at 11 am". */
export type Handoff = { way: 'drop' | 'pickup' | 'handover'; when: string };
const WAY: Record<Handoff['way'], string> = { drop: 'drop', pickup: 'pickup', handover: 'handed over at' };

/** A stop 3 row's count (M7): "30 sheets drop Tue Dec 8". No count, no badge. */
export function handoffBadge(sheets: number | null, how: Handoff | null): SheetBadge | null {
	if (sheets === null || sheets <= 0) return null;
	return { n: sheets, unit: unit(sheets), what: how ? `${WAY[how.way]} ${how.when}` : 'assigned', tone: 'need' };
}

/** Own sheets at stop 3 (M8): "20 blank sheets on the record", with the green edge. */
export function ownBadge(sheets: number): SheetBadge | null {
	if (sheets <= 0) return null;
	return { n: sheets, unit: unit(sheets, 'blank '), what: 'on the record', tone: 'own' };
}

/**
 * What a runner carries (G11): blank sheets on the record, then each signed
 * stack with whose it is and when it was picked up. A stock the record cannot
 * count (`blank` null) gets no blank badge.
 */
export function carriedBadges(blank: number | null, signed: { sheets: number; from: string; since: string }[]): SheetBadge[] {
	const out: SheetBadge[] = [];
	if (blank !== null) out.push({ n: blank, unit: unit(blank, 'blank '), what: 'on the record', tone: 'need' });
	for (const s of signed) out.push({ n: s.sheets, unit: unit(s.sheets, 'signed '), what: `from ${s.from}, picked up ${s.since}`, tone: 'signed' });
	return out;
}
