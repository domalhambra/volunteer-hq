/** The most sheets one ask takes, as the count question on booking (A1 carry). */
export const MAX_ASK = 500;

/**
 * The thanks after "I need more sheets" (spec 4.5):
 * the count, how they come, and, with coming shifts, that they stay tentative until
 * pickup or drop-off is scheduled.
 */
export function moreThanks(n: number, how: 'pickup' | 'dropoff', coming: number): string {
	const unit = n === 1 ? 'sheet' : 'sheets';
	const what = how === 'pickup' ? 'pickup' : 'drop-off';
	const head =
		how === 'pickup'
			? `Sheet pickup requested (${n} ${unit}). We'll reach out soon to set a pickup time and place.`
			: `Sheet drop-off requested (${n} ${unit}). We'll reach out soon to set a drop-off time.`;
	if (coming === 0) return head;
	return `${head} Your ${coming === 1 ? 'shift' : 'shifts'} will stay tentative until ${what} is scheduled.`;
}
