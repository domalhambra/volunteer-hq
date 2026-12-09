/**
 * The Pipeline board's cards (spec 8.2): the pure part. Which column and stop
 * a card sits at, and its words. `src/lib/server/app/board.ts` gathers the
 * facts from the records and adds the actions. Organizer-only data.
 */
import { dayMonthWords, dayWords, shortDateWords, weekdayWords } from './dates';
import type { Card, CardKind, Column, Stop } from './cardShape';
export type { Card, CardAction, CardKind, Column, GiveChoice, Stop } from './cardShape';

/** A run with a runner and no when and where this many days moves back to Needs someone (spec 8.2). */
export const STUCK_DAYS = 2;

/** "Fri 11 Dec". */
export const cardDay = (iso: string) => `${dayWords(iso)} ${shortDateWords(iso).split(' ')[0]}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/**
 * Which column a card sits in (spec 8.2): done this week; "I'll bring them to
 * you" is In progress; a dropped shift and a report owed need someone; a
 * handoff with no runner, or a runner with no when and where for
 * `STUCK_DAYS`, needs someone; else In progress.
 */
export function columnOf(f: { kind: CardKind; done: boolean; runner: string | null; stuckDays: number | null; disputed?: boolean }): Column {
	if (f.disputed) return 'need';
	if (f.done) return 'done';
	if (f.kind === 'bring') return 'prog';
	if (f.kind === 'shift' || f.kind === 'report' || f.kind === 'collect') return 'need';
	if (!f.runner) return 'need';
	if (f.stuckDays !== null && f.stuckDays >= STUCK_DAYS) return 'need';
	return 'prog';
}

/**
 * Which stop a card sits at (spec 8.2, Decision): a drop-off with no runner 2,
 * with a runner 3; delivered, or blank sheets to fetch from a dropped shift, 4;
 * a report owed or signed sheets with no collector 5; a pick-up with a runner
 * 6; picked up 7. Blank sheets to collect wait like a drop-off with no runner
 * (2); "I'll bring them to you" is a planned return (6).
 */
export function stopOfCard(c: { kind: CardKind; column: Column; runner: string | null; blank: boolean }): Stop {
	if (c.column === 'done') return c.kind === 'drop' ? 4 : 7;
	switch (c.kind) {
		case 'report':
			return 5;
		case 'shift':
			return 4;
		case 'drop':
			return c.runner ? 3 : 2;
		case 'collect':
			return 2;
		case 'bring':
			return 6;
		case 'pick':
			return c.blank ? 4 : c.runner ? 6 : 5;
	}
}

/** Why a card needs someone, as the facts give it. */
export type Reason =
	| { kind: 'gaveBack'; was: string }
	| { kind: 'stuck'; days: number }
	| { kind: 'asked'; on: string; today: string; from: 'followUp' | 'own' | 'booking'; pickup: boolean }
	| { kind: 'signedPickup' }
	| { kind: 'noCollector' }
	| { kind: 'dropped' }
	| { kind: 'shift'; held: number }
	| { kind: 'report' }
	| { kind: 'disputed' };

export type WordFacts = {
	kind: CardKind;
	column: Column;
	blank: boolean;
	/** The volunteer's first name. */
	who: string;
	sheets: number | null;
	/** The shift's day (ISO), for the shift and report titles. */
	day: string;
	runner: string | null;
	/** The day a done run was done (ISO). */
	doneOn?: string | null;
	reason: Reason | null;
};

function titleOf(f: WordFacts): string {
	const n = f.sheets;
	if (f.column === 'done' && f.kind !== 'bring') {
		const by = f.runner ?? 'Someone';
		const on = f.doneOn ? `, ${cardDay(f.doneOn)}` : '';
		if (f.kind === 'drop') return `${by} dropped ${n !== null ? plural(n, 'blank sheet') : 'blank sheets'} with ${f.who}${on}.`;
		const what = f.blank ? 'blank sheet' : 'signed sheet';
		return `${by} picked up ${n !== null ? plural(n, what) : `${what}s`} from ${f.who}${on}.`;
	}
	switch (f.kind) {
		case 'drop':
			return n !== null ? `${plural(n, 'blank sheet')} to ${f.who}` : `Blank sheets to ${f.who}`;
		case 'collect':
			return n !== null ? `${plural(n, 'blank sheet')} for ${f.who} to pick up` : `Blank sheets for ${f.who} to pick up`;
		case 'pick':
			if (f.blank) return n !== null ? `${plural(n, 'blank sheet')} back from ${f.who}` : `Blank sheets back from ${f.who}`;
			return n !== null ? `About ${plural(n, 'signed sheet')} from ${f.who}` : `Signed sheets from ${f.who}`;
		case 'bring':
			return n !== null ? `${f.who} is bringing about ${plural(n, 'signed sheet')}` : `${f.who} is bringing the signed sheets`;
		case 'shift':
			return `${f.who} can't make the ${dayMonthWords(f.day)} shift`;
		case 'report':
			return `${f.who} hasn't said how the ${dayMonthWords(f.day)} shift went`;
	}
}

function whyOf(f: WordFacts): string | null {
	const r = f.reason;
	if (!r || f.column !== 'need') return null;
	switch (r.kind) {
		case 'gaveBack':
			return `${r.was} can't do it and gave it back.`;
		case 'stuck':
			return `${f.runner ?? 'The runner'} has had this run ${plural(r.days, 'day')}, and ${f.runner ?? 'the runner'} and ${f.who} haven't picked when and where yet.`;
		case 'asked': {
			const when = r.from === 'booking' ? 'when booking' : r.on === r.today ? 'today' : `on ${cardDay(r.on)}`;
			const where = r.from === 'followUp' ? ', in the after-shift follow-up' : r.from === 'own' ? ', on their Volunteer Scheduling Page' : '';
			return `${f.who} asked ${when}${where}.${r.pickup ? ' Picks them up from someone.' : ''}`;
		}
		case 'signedPickup':
			return `${f.who} asked to have the signed sheets picked up.`;
		case 'noCollector':
			return `Nobody is set to collect ${f.who}'s signed sheets yet.`;
		case 'dropped':
			return `${f.who} dropped the shift, so the sheets can go to someone else.`;
		case 'shift':
			return `The spot is open again on the calendar. ${f.who} still has ${plural(r.held, 'blank sheet')}.`;
		case 'report':
			return "So we don't know how many signatures, or how the signed sheets get back.";
		case 'disputed':
			return `${f.runner ?? 'The runner'} marked it done, and ${f.who} says the sheets haven't come.`;
	}
}

/** A card's title and reason line (spec 8.2's words). */
export function cardWords(f: WordFacts): { title: string; why: string | null } {
	return { title: titleOf(f), why: whyOf(f) };
}

/** "Before Casey's shift, Tue 15 Dec" (the mockup's line on top of a card); "Run set for Tue 8 Dec" for a run with no shift. */
export function whenWords(kind: CardKind, who: string, day: string | null, onShift = true): string {
	if (!day) return 'No shift booked yet';
	// A run whose person has no shift on record: the run's own day, never "<first>'s shift" (F2 fix round, I2).
	if (!onShift) return `Run set for ${cardDay(day)}`;
	if (kind === 'drop' || kind === 'collect') return `Before ${who}'s shift, ${cardDay(day)}`;
	if (kind === 'pick' || kind === 'bring') return `From ${who}'s shift, ${cardDay(day)}`;
	return cardDay(day);
}

/** The words of the newest logged contact (spec 8.2, "Last call, from People"). Never "text": a text is a message. */
export function lastCallWords(c: { by: string; kind: string; who: string; on: string }): string {
	const day = cardDay(c.on);
	switch (c.kind) {
		case 'talked':
			return `${c.by} called ${c.who}, ${day}: talked.`;
		case 'left-message':
			return `${c.by} called ${c.who}, ${day}: left a message.`;
		case 'no-answer':
			return `${c.by} called ${c.who}, ${day}: no answer.`;
		case 'cant-help':
			return `${c.by} called ${c.who}, ${day}: can't help now.`;
		case 'texted':
			return `${c.by} messaged ${c.who}, ${day}.`;
		case 'emailed':
			return `${c.by} emailed ${c.who}, ${day}.`;
		default:
			return `${c.by} was in touch with ${c.who}, ${day}.`;
	}
}

/** "Lea · 2 runs": a runner in a Give it to list with their load. */
export const loadLabel = (first: string, runs: number) => `${first} · ${plural(runs, 'run')}`;

/** A Highlights sentence (spec 8.3): the bold part, then the rest. */
export type Sentence = { bold: string; rest: string };

/** Signed sheets back with the campaign: done pick-ups that are not blank sheets. */
export const signedBack = (cards: Card[]) =>
	cards.filter((c) => c.column === 'done' && c.kind === 'pick' && !c.blank).reduce((n, c) => n + (c.sheets ?? 0), 0);

/** What a stuck run moves, for "Rowan is taking 5 blank sheets to Kai". */
function runWhat(c: Card): string {
	const n = c.sheets;
	if (c.kind === 'drop') return `taking ${n !== null ? plural(n, 'blank sheet') : 'blank sheets'} to ${c.who}`;
	if (c.blank) return `picking up ${n !== null ? plural(n, 'blank sheet') : 'blank sheets'} from ${c.who}`;
	return `picking up ${n !== null ? `about ${plural(n, 'signed sheet')}` : 'the signed sheets'} from ${c.who}`;
}

/**
 * Highlights' Sheets today (spec 8.3): one sentence per waiting thing, in the
 * mockup's order (runs with no runner, stuck runs, dropped shifts, reports
 * owed), the signed sheets back this week, and how many cards wait.
 */
export function sheetsToday(cards: Card[]): { lines: Sentence[]; signed: number; waiting: number } {
	const need = cards.filter((c) => c.column === 'need');
	const lines: Sentence[] = [];
	const noRunner = need.filter((c) => (c.kind === 'drop' || c.kind === 'pick' || c.kind === 'collect') && !c.runner).length;
	if (noRunner) lines.push({ bold: plural(noRunner, 'sheet run'), rest: `${noRunner === 1 ? 'needs' : 'need'} a runner.` });
	for (const c of need)
		if (c.runner && c.stuckDays !== null && c.stuckDays >= STUCK_DAYS)
			lines.push({ bold: c.runner, rest: `is ${runWhat(c)}, and they haven't picked when and where yet. It's been ${plural(c.stuckDays, 'day')}.` });
	for (const c of need)
		if (c.kind === 'shift')
			lines.push({ bold: c.who, rest: `can't make the ${weekdayWords(c.day)} shift at ${c.place.name}, and still has ${plural(c.sheets ?? 0, 'blank sheet')}.` });
	for (const c of need) if (c.kind === 'report') lines.push({ bold: c.who, rest: `hasn't said how the ${weekdayWords(c.day)} shift at ${c.place.name} went.` });
	return { lines, signed: signedBack(cards), waiting: need.length };
}

/** Highlights' Your runs (spec 8.3): the organizer's own runs in progress, with the day and the When and where. */
export function yourRuns(cards: Card[], selfKey: string | null): { day: string; what: string; whenWhere: string }[] {
	if (!selfKey) return [];
	return cards
		.filter((c) => c.column === 'prog' && c.runnerKey === selfKey)
		.map((c) => ({
			day: cardDay(c.day),
			what: `${c.title.replace(/^About/, 'about')}${c.place.part ? `, ${c.place.part}` : ''}.`,
			whenWhere: c.whenWhere ? `When and where: ${c.whenWhere}` : 'No when and where yet.'
		}));
}
