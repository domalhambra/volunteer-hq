import type { Tier } from './fit';
import { dayWords, shortDateWords, timeWords } from './dates';

/** Each group's heading on Who to call, and the state its color shows. */
export const TIER_WORDS: Record<Tier, { heading: string; short: string; state: 'sure' | 'ready' | 'act' | 'ask' | 'done' }> = {
	ticked: { heading: 'Said they are free that day', short: 'Free that day', state: 'sure' },
	priority: { heading: 'Their usual days fit a priority spot', short: 'Priority fit', state: 'ready' },
	usual: { heading: 'Their usual days fit an open spot', short: 'Usual days fit', state: 'ready' },
	unreachable: { heading: 'Would fit, but no phone, email or usual days on file', short: 'No contact', state: 'act' },
	// Since My usual days (2026-12-08) the volunteer can set them; the call can ask too.
	ask: { heading: 'Usual days not known', short: 'Days not known', state: 'ask' },
	'other-days': { heading: 'No open spot falls on their days', short: 'Other days', state: 'ask' },
	booked: { heading: 'Already booked', short: 'Booked', state: 'done' },
	'said-no': { heading: 'Said no', short: 'Said no', state: 'done' }
};

/** "Fri, Dec 5, 11 am to 2 pm, Test Plaza". */
export function spotWords(s: { date: string; start: string; end: string; where: string }): string {
	return `${dayWords(s.date).split(' ')[0]}, ${shortDateWords(s.date)}, ${timeWords(s.start, s.end)}, ${s.where}`;
}
