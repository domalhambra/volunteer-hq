/**
 * One stack's signature counts, as the Sheet log holds them (L-18, Dom
 * 2026-12-09): Signatures verified is the official count and final;
 * Signatures counted is what the collector typed at pickup; Reported on shifts
 * is what the volunteers reported on their shifts.
 */
export type StackCounts = { verified: number | null; counted: number | null; reported: number | null };

/** Which count a stack's number came from. */
export type CountFrom = 'verified' | 'counted' | 'reported';

/**
 * The most validated count of one stack: verified, else counted, else
 * reported. Null when the stack has none of the three. Every place that shows
 * or sums a stack's signatures reads it here.
 */
export function bestCount(s: StackCounts): { n: number; from: CountFrom } | null {
	if (s.verified !== null) return { n: s.verified, from: 'verified' };
	if (s.counted !== null) return { n: s.counted, from: 'counted' };
	if (s.reported !== null) return { n: s.reported, from: 'reported' };
	return null;
}

/** A sum of counts that is null when none is known, so "nothing reported" stays apart from 0. */
export function sumKnown(ns: readonly (number | null | undefined)[]): number | null {
	const known = ns.filter((n): n is number => typeof n === 'number');
	return known.length ? known.reduce((a, b) => a + b, 0) : null;
}

/**
 * What the shifts on each stack reported, by Sheet log ID: Shifts Signatures
 * reported summed over the bookings whose Stack ID names it, as the Sheet log's
 * Reported on shifts formula sums them.
 */
export function reportedByStack(bookings: readonly { stack_sheet_id: string | null; with_circulator: number | null }[]): Map<string, number | null> {
	const by = new Map<string, (number | null)[]>();
	for (const b of bookings) {
		const id = b.stack_sheet_id?.trim();
		if (id) by.set(id, [...(by.get(id) ?? []), b.with_circulator]);
	}
	return new Map([...by].map(([id, ns]) => [id, sumKnown(ns)]));
}

/**
 * The handoffs with each Sheet log stack's pickup (its `:back` step) carrying
 * the stack's most validated count, so a sum of what came back counts each
 * stack once, as `bestCount` says. The `:keeper` step holds Signatures
 * verified; the `:back` step Signatures counted; Reported on shifts is the
 * request's, else the stack's shifts. Any other handoff is unchanged.
 */
export function bestHandoffs<H extends { source_key: string; signatures: number | null }>(
	handoffs: readonly H[],
	requests: readonly { source_key: string; sheet_id: string | null; signatures_on_hand: number | null }[],
	reported: ReadonlyMap<string, number | null> = new Map()
): H[] {
	const byKey = new Map(handoffs.map((h) => [h.source_key, h]));
	const best = new Map<string, number | null>();
	for (const r of requests) {
		const back = byKey.get(`${r.source_key}:back`);
		if (!back) continue;
		const keeper = byKey.get(`${r.source_key}:keeper`);
		const fromShifts = r.sheet_id ? (reported.get(r.sheet_id) ?? null) : null;
		best.set(back.source_key, bestCount({ verified: keeper?.signatures ?? null, counted: back.signatures, reported: r.signatures_on_hand ?? fromShifts })?.n ?? null);
	}
	return handoffs.map((h) => (best.has(h.source_key) ? { ...h, signatures: best.get(h.source_key)! } : h));
}
