/**
 * The Pipeline board's cards (spec 8.2): the pure part. Which column and stop
 * a card sits at, and its words. `src/lib/server/app/board.ts` gathers the
 * facts from the records and adds the actions. Organizer-only data.
 */
import { dayMonthWords, dayWords, shortDateWords } from './dates';

export type CardKind = 'drop' | 'collect' | 'pick' | 'bring' | 'shift' | 'report';
export type Column = 'need' | 'prog' | 'done';
export type Stop = 2 | 3 | 4 | 5 | 6 | 7;

/** One name in a card's Give it to list: a runner by person key, a drop spot by name, or "At the shift" (a member by email). */
export type GiveChoice = { kind: 'runner' | 'spot' | 'member'; who: string; label: string };

/** What a card offers. `call` opens the phone; `people` opens the person page; the rest post to the board's actions. */
export type CardAction =
	| { kind: 'give'; label: string; choices: GiveChoice[] }
	| { kind: 'self'; label: string }
	| { kind: 'call'; label: string; tel: string }
	| { kind: 'whenWhere'; label: string }
	| { kind: 'done'; label: string }
	| { kind: 'fetch'; label: string }
	| { kind: 'keep'; label: string }
	| { kind: 'people'; label: string; href: string }
	| { kind: 'gotThem'; label: string }
	| { kind: 'hasThem'; label: string };

export type Card = {
	/** `run:<id>`, `ask:<id>`, `plan:<booking>`, `out:<booking>`, `shift:<booking>` or `report:<booking>`. */
	id: string;
	kind: CardKind;
	column: Column;
	stop: Stop;
	title: string;
	/** The reason line, on a Needs someone card only. */
	why: string | null;
	/** The volunteer's first name. */
	who: string;
	/** The shift's day (ISO), else the run's day. */
	day: string;
	/** "Before Casey's shift, Tue 15 Dec". */
	when: string;
	place: { name: string; part: string | null; address: string | null };
	/** The runner's first name, and their person key for Whose runs. */
	runner: string | null;
	runnerKey: string | null;
	whenWhere: string | null;
	/** Days a runner has had the run with no when and where; null with a when and where or no runner. */
	stuckDays: number | null;
	/** The newest logged contact with the volunteer, in words: "Lea called Kai, Fri 11 Dec: left a message." */
	lastCall: string | null;
	/** The sheets the handoff moves, when known. */
	sheets: number | null;
	/** A pick-up of blank sheets back (from a dropped shift), not signed sheets. */
	blank: boolean;
	actions: CardAction[];
};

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
			const where = r.from === 'followUp' ? ', in the after-shift follow-up' : r.from === 'own' ? ', on their own page' : '';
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

/** "Before Casey's shift, Tue 15 Dec" (the mockup's line on top of a card). */
export function whenWords(kind: CardKind, who: string, day: string | null): string {
	if (!day) return 'No shift booked yet';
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
