import type { Problem, ProblemKind } from './workbook/tabs/common';

/** The words for each kind of problem row. Plain language, one sentence each. */
const PROBLEM_WORDS: Record<ProblemKind, string> = {
	'date-as-text': 'The date is typed as words. Pick it from the calendar in that cell.',
	'date-unreadable': 'The app could not read the date. Pick it from the calendar in that cell.',
	'time-unreadable': 'The app could not read the time. Write it like 2-4pm.',
	'short-phone': 'The phone number is too short.',
	'bad-email': 'This email does not look right. Put one valid email in that cell, or clear it.',
	'no-name': 'This row has no name.',
	'no-date': 'This row has no date.',
	'unknown-person': 'This name is not on the People tab.',
	'unknown-place': 'This place is not on the Places tab.',
	'unknown-stack': 'This Stack ID is not on the Sheet log tab.',
	'same-name-twice': 'Two people on the People tab have this name.',
	'same-id-twice': 'Another row has the same hidden ID, often from copying a whole row. Clear the ID on the copy; the app gives it a new one.',
	'no-id': 'This row has no ID. The app used the row number for now, so add the ID back.',
	'no-id-column': 'This tab has no ID column, so the People sort guard is off. Add the ID column back.',
	'double-booked': 'This person is in two places at the same time.',
	'over-spots': 'More people are booked than this shift has spots.',
	'spots-mismatch': "Spots does not match this shift's rows. Put the Spots formula back in that cell.",
	'unknown-status': 'The app does not know this status.',
	'week-not-monday': 'The week does not start on a Monday. The app used the Monday of that week.',
	'event-other-day': 'This event is on a different day. Change the date, or the event on the Places tab.',
	'unknown-type': 'The Type is not Location or Event. Pick one in that cell.',
	'unknown-buddy': 'The requested buddy is not a name on the People tab, or two people have it. Type the full name as People has it.',
	'unknown-buddy-word': 'The app does not know this Buddy word. Pick Wants Buddy or No Buddy Wanted, or clear the cell.',
	'template-blank': 'The subject or the words of this email are blank. The app uses its own words for it until both are filled in.',
	'template-unknown': 'This email uses a fill-in the app does not know, or a stray curly bracket. The app uses its own words for it until that is fixed.',
	'template-unfit': 'This email uses a fill-in that does not belong in it. The app uses its own words for it until the fill-in is taken out.',
	'template-subject-lines': 'The subject uses a fill-in that holds several lines. The app uses its own words for this email until it is moved to the body.',
	'template-needs': 'This email is missing a fill-in it cannot go without, such as the link a volunteer taps. The app uses its own words for it until the link is back.',
	'template-missing': 'This email has no subject line or no email line on the Email templates tab. The app uses its own words for it until both rows are there.',
	'formula-spill': 'Someone typed into a cell this column fills on its own. Clear that cell, and the column fills again.'
};

const FALLBACK_PROBLEM = 'The app could not use this row.';
const FALLBACK_READ = 'The app could not read the workbook. It will try again in a few minutes.';
/** The app has no service account key, so no workbook can be read yet. */
export const NOT_CONFIGURED = 'The app is not set up to read workbooks yet.';
const NO_ANSWER = 'Google did not answer. The app will try again in a few minutes.';

export function problemWords(p: Problem): string {
	if (p.kind === 'no-id-column' && p.tab === 'Shifts') {
		return 'This tab has no ID column, so the Shifts sort guard is off. Add the ID column back.';
	}
	if (p.kind === 'same-name-twice' && p.tab === 'Places') return 'Another row on the Places tab has the same name, days and times. Delete the extra row, or fix its days or times.';
	return PROBLEM_WORDS[p.kind] ?? FALLBACK_PROBLEM;
}

const sortErrorWords = (tab: string) =>
	`On ${tab}, this may be a one-column sort, or several values moved or pasted at once. If it was a sort, undo it with Edit then Undo, or open File, then Version history, and restore the version from before the sort. Sorting again does not fix it. Otherwise, ask Dom to release the hold. The app is holding its changes.`;

/**
 * The words for why the last read failed. `kind` and `detail` come from
 * `org.last_read_error`, stored as `kind` or `kind: detail`. A missing header's
 * detail is `tab, header`. Any kind not named here gets the fallback.
 */
export function readErrorWords(kind: string, detail?: string): string {
	switch (kind) {
		case 'not-shared':
			return 'The app cannot open the workbook. Share it with the address below, as a viewer.';
		case 'not-found':
			return 'The app cannot find that workbook. Check the link.';
		case 'not-configured':
			return NOT_CONFIGURED;
		case 'google-error':
		case 'timeout':
			return NO_ANSWER;
		case 'missing-tab':
			return detail ? `The app could not find the tab named ${detail}.` : 'The app could not find a tab.';
		case 'missing-header': {
			const at = detail ? detail.indexOf(', ') : -1;
			if (!detail || at < 0) return 'The app could not find a column.';
			return `On the ${detail.slice(0, at)} tab, the app could not find the column named ${detail.slice(at + 2)}.`;
		}
		case 'people-sorted':
			return sortErrorWords('People');
		case 'shifts-sorted':
			return sortErrorWords('Shifts');
		case 'sheet-log-sorted':
			return sortErrorWords('Sheet log');
		default:
			return FALLBACK_READ;
	}
}

/** Splits the stored `kind` or `kind: detail`. */
export function parseReadError(stored: string): { kind: string; detail?: string } {
	const at = stored.indexOf(': ');
	return at < 0 ? { kind: stored } : { kind: stored.slice(0, at), detail: stored.slice(at + 2) };
}

/** "Last matched your workbook at 2:05pm on Thursday, December 3", in the group's time zone. */
export function lastMatchedWords(at: Date | null, timeZone: string): string {
	if (!at) return 'The app has not read your workbook yet.';
	const format = (zone: string) => {
		const time = new Intl.DateTimeFormat('en-US', {
			timeZone: zone,
			hour: 'numeric',
			minute: '2-digit',
			hour12: true
		})
			.format(at)
			.replace(/\s/g, '')
			.toLowerCase();
		const day = new Intl.DateTimeFormat('en-US', {
			timeZone: zone,
			weekday: 'long',
			month: 'long',
			day: 'numeric'
		}).format(at);
		return `Last matched your workbook at ${time} on ${day}`;
	};
	try {
		return format(timeZone);
	} catch {
		// A time zone name the runtime does not know.
		return format('UTC');
	}
}
