/**
 * Pure helpers for the top-of-page strip of new VHQ signups.
 * Shows volunteers at step 1 ("new") who signed up yesterday or today,
 * dismissed for the day via a cookie holding the current YYYY-MM-DD date.
 */
import { addDays } from '../../schedule/dates';
import type { Fact, Who } from '../types';

export const SIGNUPS_COOKIE = 'vhq_next_signups_closed';

export type NewSignupItem = {
	who: Who;
	signedUpOn: string;
	facts: Fact[];
	wards: string | null;
	canWork: string | null;
	note: { text: string; from: string } | null;
};

type SignupCandidate = {
	who: Who;
	step: string;
	signedUpOn: string | null;
	facts: Fact[];
	wardsLine: string | null;
	canWork: string | null;
	signupNote: { text: string; from: string } | null;
};

/** Selects step-1 volunteers who signed up since yesterday, newest first. */
export function newSignupsFrom(
	people: readonly SignupCandidate[],
	today: string,
	closedDay: string | null | undefined
): NewSignupItem[] {
	if (closedDay && closedDay === today) return [];
	const cutoff = addDays(today, -1);
	return people
		.filter((p): p is SignupCandidate & { signedUpOn: string } => p.step === 'new' && p.signedUpOn !== null && p.signedUpOn >= cutoff)
		.sort((a, b) => b.signedUpOn.localeCompare(a.signedUpOn))
		.map((p) => ({
			who: p.who,
			signedUpOn: p.signedUpOn,
			facts: p.facts,
			wards: p.wardsLine,
			canWork: p.canWork,
			note: p.signupNote
		}));
}
