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
