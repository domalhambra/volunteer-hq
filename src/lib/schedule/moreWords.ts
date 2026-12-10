/** The most sheets one ask takes, as the count question on booking (A1 carry). */
export const MAX_ASK = 500;

/**
 * The thanks after "I need more sheets" (spec 4.5):
 * the count, how they come, and, with coming shifts, that they are not confirmed until someone
 * calls to schedule the sheet pickup (or drop-off). With none, "You'll hear from us soon to schedule ...".
 */
export function moreThanks(n: number, how: 'pickup' | 'dropoff', coming: number): string {
	const way = how === 'pickup' ? 'You can pick them up' : 'You will need them dropped off';
	const what = how === 'pickup' ? 'pickup' : 'drop-off';
	const tail =
		coming === 0
			? `You'll hear from us soon to schedule ${what}.`
			: `${coming === 1 ? "Your shift won't" : "Your shifts won't"} be confirmed until someone calls you to schedule the sheet ${what}.`;
	return `Thanks. We'll get ${n} ${n === 1 ? 'sheet' : 'sheets'} to you. ${way}. ${tail}`;
}
