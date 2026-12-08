/** The most sheets one ask takes, as the count question on booking (A1 carry). */
export const MAX_ASK = 500;

/**
 * The thanks after "I need more sheets" (spec 4.5):
 * the count, how they come, "We'll contact you to set when and where.", and, with
 * coming shifts, that they show "sheets on the way" until the sheets arrive.
 */
export function moreThanks(n: number, how: 'pickup' | 'dropoff', coming: number): string {
	const way = how === 'pickup' ? 'You can pick them up' : 'You will need them dropped off';
	const shifts = coming === 0 ? '' : ` Your ${coming === 1 ? 'shift shows' : 'shifts show'} "sheets on the way" until they reach you.`;
	return `Thanks. We get ${n} ${n === 1 ? 'sheet' : 'sheets'} to you. ${way}. We'll contact you to set when and where.${shifts}`;
}
