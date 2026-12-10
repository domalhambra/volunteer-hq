/**
 * DC's eight wards, as the workbook writes them: Places Area (D) is a dropdown
 * of exactly these, and the Onboarding form's area question offers the same
 * text, which lands in People "Preferred areas to volunteer" (2026-12-09).
 */
export const WARDS = ['Ward 1', 'Ward 2', 'Ward 3', 'Ward 4', 'Ward 5', 'Ward 6', 'Ward 7', 'Ward 8'] as const;
export type Ward = (typeof WARDS)[number];

const WARD = /\bward\s*([1-8])\b/gi;

/** Every ward named in the text ("Ward 2, Ward 6" or "Ward 2; Ward 6"), in order, once each. Other text is ignored. */
export function wardsIn(s: string | null | undefined): Ward[] {
	const out: Ward[] = [];
	for (const m of (s ?? '').matchAll(WARD)) {
		const w = `Ward ${m[1]}` as Ward;
		if (!out.includes(w)) out.push(w);
	}
	return out;
}

/** The one ward a place's Area names, or null when it names none. */
export const wardOf = (s: string | null | undefined): Ward | null => wardsIn(s)[0] ?? null;
