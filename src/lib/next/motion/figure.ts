/**
 * Pure digit pairing for rolling numbers (Figure.svelte).
 * Aligns digits from the right so only the digits that changed roll.
 */

export type DigitCell = {
	char: string;
	prev: string | null;
	changed: boolean;
};

export function formatFigure(value: number): string {
	return Number(value).toLocaleString('en-US');
}

export function pairDigits(prevText: string | null, nextText: string): DigitCell[] {
	if (prevText === null || prevText === nextText) {
		return [...nextText].map((char) => ({ char, prev: null, changed: false }));
	}
	const shift = nextText.length - prevText.length;
	return [...nextText].map((char, i) => {
		const old = i - shift >= 0 && i - shift < prevText.length ? prevText[i - shift] : null;
		if (old !== char) return { char, prev: old, changed: true };
		return { char, prev: null, changed: false };
	});
}

export function rollDirection(prev: number, next: number): 'up' | 'down' | null {
	if (next > prev) return 'up';
	if (next < prev) return 'down';
	return null;
}
