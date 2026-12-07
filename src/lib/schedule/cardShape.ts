/**
 * The shape of a Pipeline board card (spec 8.2), types only. Components under
 * `src/lib/components` draw a card from this; the cards themselves, with names
 * and phone numbers, are built in `src/lib/server/app/board.ts` from
 * `./boardCards`, which only organizer routes and server modules import.
 */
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
