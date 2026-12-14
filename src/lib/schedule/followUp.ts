/**
 * The after-shift follow-up's answers, carried in the address until Send
 * (spec 6, the 4.3 pattern of `picks.ts`). Pure: the report page reads them
 * from the query and writes them back with `draftQuery`, so each step is its
 * Volunteer Scheduling Page, Back walks back a step, and it works without JavaScript. Nothing
 * here writes; `toFollowUp` hands Send its answers.
 */
import { MAX_ASK } from './moreWords';
import { COUNT_MAX } from './counts';

/**
 * Did you go to your shift? (B17, mockup 6B, 2026-12-12): "Yes, I went", "I
 * petitioned somewhere else" and "No, I couldn't make it". The old "Yes, at a
 * different time" is gone; an address that still carries it reads as unanswered.
 */
export type Went = 'yes' | 'place' | 'no';
export type Back = 'pickup' | 'bring';
export type Checked = 'ok' | 'flag';
export type PlaceAnswer = 'good' | 'time' | 'no';
export type GetHow = 'pickup' | 'dropoff';

/**
 * The fresh start for after-shift reports (B16, the call of 2026-12-12): a
 * shift dated before it gets no report band, nudge or email.
 */
export const REPORTS_FROM = '2026-12-11';

/**
 * Whether a shift is too old to be asked about: dated before the fresh start,
 * once the fresh start has begun (`today` is the group's day). Before it began,
 * every shift was asked about, as it was then.
 */
export const beforeReportsFrom = (shiftDate: string, today: string) => today >= REPORTS_FROM && shiftDate < REPORTS_FROM;

/**
 * The Report note words for a place typed under "I petitioned somewhere else"
 * (B17): Went instead to holds only a Places name, so a place not on the list
 * goes in the note, after these words.
 */
export const ELSEWHERE_NOTE = 'Went instead to: ';

/** The Report note prefix for a circulator checklist flag on Your sheets (2026-12-14). */
export const FLAG_NOTE = 'Sheets flagged: ';

/** Whether a saved report says the volunteer petitioned somewhere else: a Places name, or a typed place in the note. */
export const wentElsewhere = (r: { went_instead_to: string | null; note: string | null }) =>
	!!r.went_instead_to || (r.note ?? '').startsWith(ELSEWHERE_NOTE);

/** Whether a saved report's note carries a Your sheets flag (`Sheets flagged: ...`). */
export const hasFlaggedSheets = (r: { note: string | null }) =>
	(r.note ?? '').split(' · ').some((part) => part.startsWith(FLAG_NOTE));

/**
 * What Send saves (spec 6). Each answer is null when its question was not
 * asked. `instead` is a Places name picked from the list; `elsewhere` the place
 * typed when it is not on the list (B17). `flag` is what the volunteer couldn't
 * fix on Your sheets, or null when not flagged (2026-12-14).
 */
export type FollowUp = {
	went: Went;
	instead?: string | null;
	elsewhere?: string | null;
	signatures: number | null;
	back: Back | null;
	blank: 'enough' | { count: number; how: GetHow } | null;
	flag?: string | null;
	place: PlaceAnswer | null;
	time: string | null;
	note: string | null;
};

/** The answers so far, as the address holds them: anything not answered, or not valid, is null. */
export type Draft = {
	went: Went | null;
	instead: string | null;
	insteadOther: string | null;
	sig: number | null;
	back: Back | null;
	blank: 'enough' | 'more' | null;
	n: number | null;
	how: GetHow | null;
	checked: Checked | null;
	flag: string | null;
	place: PlaceAnswer | null;
	time: string | null;
	note: string | null;
};

/**
 * Which questions the person gets: `petitionOn` asks the Sheets step;
 * `nextShift` (another booking ahead) asks the blank-sheets question in it.
 */
export type Shape = { petitionOn: boolean; nextShift: boolean };

/**
 * The steps (B17, mockup 6B, 2026-12-14): Your shift asks Did you go together
 * with the signed-sheets questions (petition on), then Your sheets (petition
 * on, went yes/place, sig > 0), then The place, then Check and send.
 */
export type FuStep = 'shift' | 'sheets' | 'place' | 'check';

/** What a step says when a question is not answered: the mockup's words, shared with Send's own checks. */
export const MISSING = {
	went: 'Pick one answer.',
	instead: 'Pick where you went, or type the place.',
	signatures: 'Type how many signatures you got. A guess is fine.',
	back: 'Pick how the signed sheets get back to us.',
	blank: 'Say whether you have blank sheets left.',
	count: 'Type how many sheets you would like.',
	how: 'Pick how you want to get them.',
	checked: 'Say whether you checked every sheet.',
	flag: "Say what you couldn't fix.",
	place: 'Pick one answer about the place.'
} as const;

/** The longest free text kept from the address. */
export const MAX_TEXT = 500;

const WENT = ['yes', 'place', 'no'] as const;
const BACK = ['pickup', 'bring'] as const;
const BLANK = ['enough', 'more'] as const;
const HOW = ['pickup', 'dropoff'] as const;
const CHECKED = ['ok', 'flag'] as const;
const PLACE = ['good', 'time', 'no'] as const;
const STEPS = ['shift', 'sheets', 'place', 'check'] as const;

const hasSheetsStep = (d: Pick<Draft, 'went' | 'sig'>, shape?: Shape) =>
	!!shape?.petitionOn && (d.went === 'yes' || d.went === 'place') && d.sig !== null && d.sig > 0;

const one = <T extends string>(list: readonly T[], v: string | null): T | null => list.find((x) => x === v) ?? null;
const words = (v: string | null) => {
	const t = (v ?? '').trim();
	return t === '' ? null : t.slice(0, MAX_TEXT);
};
const whole = (v: string | null, min: number, max: number) => {
	const t = (v ?? '').trim();
	if (!/^\d+$/.test(t)) return null;
	const n = Number(t);
	return n >= min && n <= max ? n : null;
};

/** Drops every answer that does not fit the answers before it, or the shape. */
function tidy(d: Draft, shape: Shape): Draft {
	const out = { ...d };
	if (out.went !== 'place') {
		out.instead = null;
		out.insteadOther = null;
	}
	const sheets = out.went !== null && out.went !== 'no' && shape.petitionOn;
	if (!sheets) Object.assign(out, { sig: null, back: null, blank: null });
	if (out.sig === null || out.sig === 0) out.back = null;
	if (!hasSheetsStep(out, shape)) Object.assign(out, { checked: null, flag: null });
	if (out.checked !== 'flag') out.flag = null;
	if (!shape.nextShift) out.blank = null;
	if (out.blank !== 'more') Object.assign(out, { n: null, how: null });
	if (out.went === 'no') Object.assign(out, { place: null, time: null, note: null });
	if (out.place !== 'time') out.time = null;
	return out;
}

/**
 * The answers from the address. A value that is not one of the answers, or out
 * of range, reads as unanswered: so does a place that is not in `places` (the
 * group's Places names, when given), since Went instead to must match one.
 */
export function readDraft(q: URLSearchParams, shape: Shape, places?: readonly string[]): Draft {
	const rawInstead = words(q.get('instead'));
	const instead = rawInstead !== null && (!places || places.includes(rawInstead)) ? rawInstead : null;
	return tidy(
		{
			went: one(WENT, q.get('went')),
			instead,
			insteadOther: words(q.get('insteadOther')),
			sig: whole(q.get('sig'), 0, COUNT_MAX),
			back: one(BACK, q.get('back')),
			blank: one(BLANK, q.get('blank')),
			n: whole(q.get('n'), 1, MAX_ASK),
			how: one(HOW, q.get('how')),
			checked: one(CHECKED, q.get('checked')),
			flag: words(q.get('flag')),
			place: one(PLACE, q.get('place')),
			time: words(q.get('time')),
			note: words(q.get('note'))
		},
		shape
	);
}

/** The address for the answers, without a leading "?". Unanswered ones are left out. */
export function draftQuery(d: Draft): string {
	const q = new URLSearchParams();
	for (const [k, v] of Object.entries(d)) if (v !== null) q.set(k, String(v));
	return q.toString();
}

/**
 * The steps this person walks: Your shift, Your sheets (when the petition is on,
 * went is yes or place, and sig > 0), The place, and Check and send; Your shift
 * and Check and send after No.
 */
export function stepsOf(d: Draft, shape?: Shape): FuStep[] {
	if (d.went === 'no') return ['shift', 'check'];
	return hasSheetsStep(d, shape) ? ['shift', 'sheets', 'place', 'check'] : ['shift', 'place', 'check'];
}

/** What is missing on a step, in the mockup's words, or null when it is answered. */
export function problemAt(step: FuStep, d: Draft, shape: Shape): string | null {
	if (step === 'shift') {
		if (!d.went) return MISSING.went;
		// Somewhere else needs a place: one from the list, or one typed.
		if (d.went === 'place' && !d.instead && !d.insteadOther) return MISSING.instead;
		if (d.went === 'no' || !shape.petitionOn) return null;
		if (d.sig === null) return MISSING.signatures;
		if (d.sig > 0 && !d.back) return MISSING.back;
		if (shape.nextShift) {
			if (!d.blank) return MISSING.blank;
			if (d.blank === 'more' && d.n === null) return MISSING.count;
			if (d.blank === 'more' && !d.how) return MISSING.how;
		}
		return null;
	}
	if (step === 'sheets') {
		if (!hasSheetsStep(d, shape)) return null;
		if (!d.checked) return MISSING.checked;
		if (d.checked === 'flag' && !d.flag) return MISSING.flag;
		return null;
	}
	if (step === 'place') return d.place ? null : MISSING.place;
	return null;
}

/** The first step with a question unanswered, or Check and send when every one is. */
export function gapOf(d: Draft, shape: Shape): FuStep {
	return stepsOf(d, shape).find((s) => problemAt(s, d, shape) !== null) ?? 'check';
}

/** The step to show: the one asked for, unless it is not on this path or an earlier one is unanswered. */
export function stepOf(asked: string | null, d: Draft, shape: Shape): FuStep {
	const steps = stepsOf(d, shape);
	const want = one(STEPS, asked) ?? 'shift';
	const gap = gapOf(d, shape);
	if (!steps.includes(want)) return gap;
	return steps.indexOf(want) <= steps.indexOf(gap) ? want : gap;
}

export function nextStep(step: FuStep, d: Draft, shape: Shape): FuStep {
	const steps = stepsOf(d, shape);
	return steps[Math.min(steps.indexOf(step) + 1, steps.length - 1)] ?? 'check';
}

/** The step Back goes to, or null on the first (Back then leaves for the scheduling link). */
export function prevStep(step: FuStep, d: Draft, shape: Shape): FuStep | null {
	const steps = stepsOf(d, shape);
	const i = steps.indexOf(step);
	return i > 0 ? steps[i - 1] : null;
}

/**
 * A choice pressed on a step (`blank:more`, `place:time`), with what hung off
 * the old choice cleared. Anything else changes nothing: Did you go is a set of
 * radio buttons sent with Next (B17), and `readDraft` drops what does not fit it.
 */
export function applySet(d: Draft, set: string | null): Draft {
	const [k, v] = (set ?? '').split(':');
	if (k === 'blank' && one(BLANK, v)) return v === 'enough' ? { ...d, blank: 'enough', n: null, how: null } : { ...d, blank: 'more' };
	if (k === 'place' && one(PLACE, v)) return { ...d, place: v as PlaceAnswer, time: v === 'time' ? d.time : null };
	return d;
}

/** The answers Send takes, or null while any asked question is unanswered. */
export function toFollowUp(d: Draft, shape: Shape): FollowUp | null {
	if (!d.went || gapOf(d, shape) !== 'check') return null;
	if (d.went === 'no') return { went: 'no', instead: null, elsewhere: null, signatures: null, back: null, blank: null, flag: null, place: null, time: null, note: null };
	return {
		went: d.went,
		instead: d.went === 'place' ? d.instead : null,
		elsewhere: d.went === 'place' ? d.insteadOther : null,
		signatures: d.sig,
		back: d.back,
		blank: d.blank === 'enough' ? 'enough' : d.blank === 'more' && d.n !== null && d.how ? { count: d.n, how: d.how } : null,
		flag: d.checked === 'flag' ? d.flag : null,
		place: d.place,
		time: d.time,
		note: d.note
	};
}

/**
 * What organizers see on Updates for one Send (spec 6, "What organizers see";
 * the mockup's orgNoteHTML): one line per answer. `day` and `nextDay` are the
 * calendar's short day words ("Saturday 12 Dec"); `place` is the report's
 * place answers read back (`placeOf`).
 */
export function organizerLine(i: {
	first: string;
	day: string;
	where: string;
	went: 'yes' | 'no';
	signatures: number | null;
	way: string | null;
	place: { words: string; time: string | null } | null;
	ask: { count: number; how: GetHow; nextDay: string | null } | null;
}): string {
	if (i.went === 'no') return `${i.first} did not go to ${i.day} at ${i.where}.`;
	const parts = [`${i.first}: ${i.day} at ${i.where} done.`];
	if (i.signatures !== null) parts.push(`${i.signatures} ${i.signatures === 1 ? 'signature' : 'signatures'}.`);
	if (i.signatures !== null && i.signatures > 0 && i.way) parts.push(`Signed sheets: ${i.way}; message to set a time.`);
	if (i.place) parts.push(`Place: ${i.place.words}${i.place.time ? ` (${i.place.time})` : ''}.`);
	if (i.ask) {
		const n = `${i.ask.count} blank ${i.ask.count === 1 ? 'sheet' : 'sheets'}`;
		parts.push(`Needs ${n}${i.ask.nextDay ? ` before ${i.ask.nextDay}` : ''}: ${i.ask.how === 'pickup' ? 'picks up from someone' : 'drop off'}.`);
	}
	return parts.join(' ');
}

/** The place answer as Send saved it (busy and go back, the better time in the note), in the words of the answer. */
export function placeOf(r: { busy: string | null; go_back: string | null; note: string | null }): { words: string; time: string | null } | null {
	if (r.go_back === 'no') return { words: 'Not worth going back', time: null };
	if (r.go_back !== 'yes') return null;
	if (r.busy === 'busy') return { words: 'Busy. Worth going back', time: null };
	const time = /Better time: ([^·]+)/.exec(r.note ?? '')?.[1]?.trim() ?? null;
	return { words: 'Worth going back, at a different time', time };
}

/** "<name> hasn't said how <day> went" (spec 6) shows from 6 pm the day after the shift, in the group's time. */
export const NO_REPORT_AT = '18:00';
