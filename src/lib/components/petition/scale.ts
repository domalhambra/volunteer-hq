/** Chart arithmetic for the petition charts. Pure, and safe on zero: nothing returns NaN or Infinity. */

/** A round step (1, 2, 2.5 or 5 times a power of ten) that splits `max` into about `count` parts. */
export function niceStep(max: number, count = 5): number {
	if (!(max > 0) || !Number.isFinite(max)) return 1;
	const raw = max / count;
	const mag = 10 ** Math.floor(Math.log10(raw));
	for (const m of [1, 2, 2.5, 5, 10]) if (m * mag >= raw) return Math.max(1, m * mag);
	return Math.max(1, 10 * mag);
}

/** The top of an axis: `max` rounded up to a whole step, never zero. */
export const niceTop = (max: number, count = 5) => {
	const step = niceStep(max, count);
	return { step, top: Math.max(step, Math.ceil((max > 0 ? max : 0) / step) * step) };
};

/** `part / whole`, or 0 when the whole is 0, missing or not a number. */
export const ratio = (part: number, whole: number | null | undefined) =>
	whole && whole > 0 && Number.isFinite(part) ? part / whole : 0;

/** One decimal place, for SVG coordinates. */
export const r1 = (v: number) => Math.round(v * 10) / 10;

export const num = (n: number) => Math.round(n).toLocaleString('en-US');
