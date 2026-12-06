/**
 * The one rule for a count typed on a public form (re-check 4): a whole number
 * from 0 to `COUNT_MAX`, a ceiling well above any real stack or shift, so a
 * typo cannot throw off a total. Pure: any module may import it.
 */
export const COUNT_MAX = 10_000;

/** Whether `n` is a count: a whole number from 0 to `COUNT_MAX`. */
export const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= COUNT_MAX;

/** Typed text as a count: blank is null, a count is its number, anything else undefined. */
export function parseCount(v: unknown): number | null | undefined {
	const t = typeof v === 'string' ? v.trim() : '';
	if (t === '') return null;
	if (!/^\d+$/.test(t)) return undefined;
	const n = Number(t);
	return isCount(n) ? n : undefined;
}
