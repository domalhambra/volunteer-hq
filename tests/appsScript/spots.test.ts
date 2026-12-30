import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';
import { readWorkbook } from '../../src/lib/workbook/read';
import { makeWorkbook } from '../fixtures/workbook';

/* Spot builder (Places -> Shifts), run in Node. Every row here is made up. */

const SPOTS_CORE = readFileSync('apps-script/spots/Core.js', 'utf8');
const SPOTS_MAIN = readFileSync('apps-script/spots/Main.js', 'utf8');
const WELCOME_CORE = readFileSync('apps-script/welcome/Core.js', 'utf8');
const WELCOME_MAIN = readFileSync('apps-script/welcome/Main.js', 'utf8');
const EMAILS_CORE = readFileSync('apps-script/emails/Core.js', 'utf8');

type Piece = { startMin: number; endMin: number };
type PlanResult = {
	ok: boolean;
	kind?: string;
	reason?: string;
	added: { dateIso: string; startMin: number; endMin: number; start: string; end: string; location: string }[];
	removedRowIndices: number[];
	keptBooked: { rowIndex: number; dateIso: string; startMin: number; endMin: number; volunteer: string }[];
	note: string;
	displayedThrough?: string;
	untick: boolean;
};

type SpotsCore = {
	SPOTS_CAMPAIGN_END: string;
	SPOTS_SKIP_DATES: string[];
	spotsClock(value: unknown): number;
	spotsFormatClock(minutes: number): string;
	spotsFormatDisplayThrough(iso: string): string;
	spotsSplitWindow(startMin: number, endMin: number): Piece[];
	spotsDateRange(
		todayIso: string,
		campaignEndIso?: string,
		skipDates?: string[]
	): { startIso: string; endIso: string; dates: string[] };
	spotsParseNote(noteText: unknown, refTodayIso?: string): {
		startMin: number;
		endMin: number;
		spots: number;
		fromIso: string;
		throughIso: string;
		added: number;
		removed: number;
	} | null;
	spotsPlanRow(input: {
		placeRow: Record<string, unknown>;
		allPlaceRows?: Record<string, unknown>[];
		shiftRows?: Record<string, unknown>[];
		todayIso: string;
		whenLabel?: string;
	}): PlanResult;
	spotsSelectRefreshRows(
		placesValues: unknown[][],
		fillNotesCol: string[],
		todayIso: string
	): { rows: { rowIndex: number; name: string; windowLabel: string }[]; missing: string[] };
	spotsFormatRefreshPrompt(
		rows: { rowIndex: number; name: string; windowLabel: string }[],
		todayIso: string
	): string;
	spotsOrphanShiftNames(
		shiftRows: { dateIso: string; location: string; status: string }[],
		placeNames: unknown[],
		todayIso: string
	): { name: string; count: number }[];
	spotsValidateNewRows(
		added: { dateIso: string; start: string; end: string; location: string }[],
		rules: {
			startList?: string[];
			endList?: string[];
			locationSet?: Record<string, boolean>;
			minDateIso?: string;
			maxDateIso?: string;
		}
	): { ok: boolean; reason: string };
	spotsNewId(existingSet?: Record<string, boolean>): string;
	spotsRowsStillOpen(
		plannedRows: number[],
		firstValues: unknown[][],
		freshValues: unknown[][],
		cols: {
			id: number;
			date: number;
			start: number;
			end: number;
			location: number;
			volunteer: number;
			status: number;
		}
	): number[];
};

function loadCore(extra: Record<string, unknown> = {}): SpotsCore & vm.Context {
	const ctx = vm.createContext({ console: { log: () => {} }, ...extra });
	vm.runInContext(SPOTS_CORE, ctx, { filename: 'SpotsCore.js' });
	return ctx as SpotsCore & vm.Context;
}

const core = loadCore();

const TODAY = '2026-12-18'; // Friday; tomorrow = Dec 19, +14 = 2027-01-01
const WHEN = 'Dec 18, 4:12pm';

function makePlace(overrides: Partial<{
	rowIndex: number;
	name: string;
	type: string;
	status: string;
	days: string;
	eventDate: string;
	startTime: string;
	endTime: string;
	spotsPerShift: string | number;
	sendVolunteers: boolean | string;
	note: string;
}> = {}) {
	return {
		rowIndex: 2,
		name: 'Maple Station',
		type: 'Location',
		status: 'Active',
		days: 'Mon, Tue',
		eventDate: '',
		startTime: '9am',
		endTime: '11am',
		spotsPerShift: 1,
		sendVolunteers: true,
		note: '',
		...overrides
	};
}

function makeShift(overrides: Partial<{
	rowIndex: number;
	date: string;
	start: string;
	end: string;
	location: string;
	volunteer: string;
	status: string;
}> = {}) {
	return {
		rowIndex: 2,
		date: '2026-12-21',
		start: '9am',
		end: '11am',
		location: 'Maple Station',
		volunteer: '',
		status: '',
		...overrides
	};
}

describe('spotsSplitWindow', () => {
	test('splits 9am to 1pm into 9–11 and 11–1', () => {
		const pieces = core.spotsSplitWindow(core.spotsClock('9am'), core.spotsClock('1pm'));
		expect(
			pieces.map((p) => `${core.spotsFormatClock(p.startMin)}–${core.spotsFormatClock(p.endMin)}`)
		).toEqual(['9am–11am', '11am–1pm']);
	});

	test('splits 3pm to 6pm into 3–4:30 and 4:30–6', () => {
		const pieces = core.spotsSplitWindow(core.spotsClock('3pm'), core.spotsClock('6pm'));
		expect(
			pieces.map((p) => `${core.spotsFormatClock(p.startMin)}–${core.spotsFormatClock(p.endMin)}`)
		).toEqual(['3pm–4:30pm', '4:30pm–6pm']);
	});

	test('keeps 8:30am to 11am whole (exactly 2.5 hours)', () => {
		const pieces = core.spotsSplitWindow(core.spotsClock('8:30am'), core.spotsClock('11am'));
		expect(
			pieces.map((p) => `${core.spotsFormatClock(p.startMin)}–${core.spotsFormatClock(p.endMin)}`)
		).toEqual(['8:30am–11am']);
	});

	test('splits 10am to 4pm into 10–12, 12–2, 2–4', () => {
		const pieces = core.spotsSplitWindow(core.spotsClock('10am'), core.spotsClock('4pm'));
		expect(
			pieces.map((p) => `${core.spotsFormatClock(p.startMin)}–${core.spotsFormatClock(p.endMin)}`)
		).toEqual(['10am–12pm', '12pm–2pm', '2pm–4pm']);
	});

	test('splits 9am to 12:30pm (3.5h) into 9–11 and 11–12:30 (earlier piece gets extra half hour)', () => {
		const pieces = core.spotsSplitWindow(core.spotsClock('9am'), core.spotsClock('12:30pm'));
		expect(
			pieces.map((p) => `${core.spotsFormatClock(p.startMin)}–${core.spotsFormatClock(p.endMin)}`)
		).toEqual(['9am–11am', '11am–12:30pm']);
	});

	test('splits 9am to 2:30pm (5.5h) into 9–11, 11–1, 1–2:30', () => {
		const pieces = core.spotsSplitWindow(core.spotsClock('9am'), core.spotsClock('2:30pm'));
		expect(
			pieces.map((p) => `${core.spotsFormatClock(p.startMin)}–${core.spotsFormatClock(p.endMin)}`)
		).toEqual(['9am–11am', '11am–1pm', '1pm–2:30pm']);
	});

	test('refuses Places times not on a half hour and names the time', () => {
		const badStart = core.spotsPlanRow({
			placeRow: makePlace({ startTime: '9:15am', endTime: '11am' }),
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(badStart.ok).toBe(false);
		expect(badStart.added.length).toBe(0);
		expect(badStart.note).toBe('Not displayed: 9:15am is not on a half hour.');

		const badEnd = core.spotsPlanRow({
			placeRow: makePlace({ startTime: '9am', endTime: '12:45pm' }),
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(badEnd.ok).toBe(false);
		expect(badEnd.added.length).toBe(0);
		expect(badEnd.note).toBe('Not displayed: 12:45pm is not on a half hour.');
	});

	test('spotsValidateNewRows checks Shifts DV rules before writing', () => {
		const allowed = ['7am', '8am', '9am', '10am', '11am', '12pm', '1pm'];
		expect(
			core.spotsValidateNewRows(
				[{ dateIso: '2026-12-21', start: '9am', end: '11am', location: 'Oak Library' }],
				{
					startList: allowed,
					endList: allowed,
					locationSet: { 'oak library': true },
					minDateIso: '2026-11-01',
					maxDateIso: '2027-02-28'
				}
			).ok
		).toBe(true);
		expect(
			core.spotsValidateNewRows(
				[{ dateIso: '2026-12-21', start: '6am', end: '8am', location: 'Oak Library' }],
				{ startList: allowed, endList: allowed }
			).ok
		).toBe(false);
	});
});

describe('spotsPlanRow date limits & skip list', () => {
	test('skips 2026-12-25 and 2027-01-01 and uses named constants', () => {
		expect(core.SPOTS_CAMPAIGN_END).toBe('2027-01-03');
		expect([...core.SPOTS_SKIP_DATES]).toEqual(['2026-12-25', '2027-01-01']);

		const place = makePlace({ days: 'Fri', startTime: '10am', endTime: '12pm' });
		const plan = core.spotsPlanRow({
			placeRow: place,
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(plan.ok).toBe(true);
		// Both Fridays in Dec 19 .. Jan 1 are Dec 25 and Jan 1
		expect(plan.added.length).toBe(0);
	});

	test('caps at 2027-01-03 and handles today >= 2027-01-03', () => {
		const range = core.spotsDateRange('2026-12-22'); // +14 = 2027-01-05 -> capped at 2027-01-03
		expect(range.startIso).toBe('2026-12-23');
		expect(range.endIso).toBe('2027-01-03');
		expect(range.dates).not.toContain('2026-12-25');
		expect(range.dates).not.toContain('2027-01-01');
		expect(range.dates[range.dates.length - 1]).toBe('2027-01-03');

		const ended = core.spotsPlanRow({
			placeRow: makePlace({ days: 'Mon' }),
			todayIso: '2027-01-03',
			whenLabel: 'Jan 3, 9:00am'
		});
		expect(ended.added.length).toBe(0);
		expect(ended.note).toContain('no dates remain through Jan 3');
	});

	test('handles single-date Event inside and outside range', () => {
		const inside = core.spotsPlanRow({
			placeRow: makePlace({
				type: 'Event',
				days: '',
				eventDate: '2026-12-27',
				startTime: '1pm',
				endTime: '3pm',
				spotsPerShift: 2
			}),
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(inside.added.length).toBe(2);
		expect(inside.added.map((a) => `${a.dateIso} ${a.start}-${a.end}`)).toEqual([
			'2026-12-27 1pm-3pm',
			'2026-12-27 1pm-3pm'
		]);

		const onHoliday = core.spotsPlanRow({
			placeRow: makePlace({
				type: 'Event',
				days: '',
				eventDate: '2026-12-25',
				startTime: '1pm',
				endTime: '3pm'
			}),
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(onHoliday.added.length).toBe(0);
	});
});

describe('spotsPlanRow eligibility & refusals', () => {
	test('refuses Done row and writes nothing', () => {
		const plan = core.spotsPlanRow({
			placeRow: makePlace({ status: 'Done' }),
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(plan.ok).toBe(false);
		expect(plan.added.length).toBe(0);
		expect(plan.note).toContain('Status is Done');
		expect(plan.untick).toBe(true);
	});

	test('finds Display Shifts (in Shifts tab) under its new name and Create Shifts, and Info is in Order under its new and old names (2026-12-20)', () => {
		const fillSpecs = { fill: { header: 'Display Shifts (in Shifts tab)', aliases: ['Create Shifts'] } };
		expect(core.spotsFindCols(['Name', 'Display Shifts (in Shifts tab)'], fillSpecs)).toEqual({
			cols: { fill: 1 },
			missing: []
		});
		expect(core.spotsFindCols(['Name', 'Create Shifts'], fillSpecs)).toEqual({ cols: { fill: 1 }, missing: [] });
		expect(core.spotsFindCols(['Name'], fillSpecs).missing).toEqual(['Display Shifts (in Shifts tab)']);

		const sendSpecs = { send: { header: 'Info is in Order', aliases: ['Ready for Shifts', 'Send volunteers'] } };
		expect(core.spotsFindCols(['Name', 'Info is in Order'], sendSpecs)).toEqual({ cols: { send: 1 }, missing: [] });
		expect(core.spotsFindCols(['Name', 'Ready for Shifts'], sendSpecs)).toEqual({ cols: { send: 1 }, missing: [] });
		expect(core.spotsFindCols(['Name', 'Send volunteers'], sendSpecs)).toEqual({ cols: { send: 1 }, missing: [] });
		expect(core.spotsFindCols(['Name'], sendSpecs).missing).toEqual(['Info is in Order']);
	});

	test('refuses Info is in Order off, Suggested status, or unlisted place before writing', () => {
		const sendOff = core.spotsPlanRow({
			placeRow: makePlace({ sendVolunteers: false }),
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(sendOff.ok).toBe(false);
		expect(sendOff.added.length).toBe(0);
		expect(sendOff.note).toBe('Not displayed: Info is in Order is off.');
		expect(sendOff.untick).toBe(true);

		const suggested = core.spotsPlanRow({
			placeRow: makePlace({ status: 'Suggested' }),
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(suggested.ok).toBe(false);
		expect(suggested.added.length).toBe(0);
		expect(suggested.note).toBe('Not displayed: Status is Suggested.');

		const unlisted = core.spotsPlanRow({
			placeRow: makePlace({ name: 'Unlisted Event Park' }),
			placeListSet: { 'maple station': true } as unknown as undefined,
			todayIso: TODAY,
			whenLabel: WHEN
		} as unknown as Parameters<SpotsCore['spotsPlanRow']>[0]);
		expect(unlisted.ok).toBe(false);
		expect(unlisted.added.length).toBe(0);
		expect(unlisted.note).toBe("Not displayed: The place list isn't picking up this row. Tell Dom.");
	});

	test('says why a place is missing from the place list', () => {
		const noteFor = (overrides: Parameters<typeof makePlace>[0]) =>
			core.spotsPlanRow({
				placeRow: makePlace({ name: 'Unlisted Event Park', ...overrides }),
				placeListSet: { 'maple station': true } as unknown as undefined,
				todayIso: TODAY,
				whenLabel: WHEN
			} as unknown as Parameters<SpotsCore['spotsPlanRow']>[0]).note;
		const broken = "Not displayed: The place list isn't picking up this row. Tell Dom.";
		expect(noteFor({ type: 'Event', days: '', eventDate: '2026-12-05' })).toBe(
			'Not displayed: Event date has passed (Sat, Dec 5).'
		);
		expect(noteFor({ type: 'Event', days: '', eventDate: TODAY })).toBe(broken);
		expect(noteFor({ type: 'Location', eventDate: '2026-12-05' })).toBe(broken);
		expect(noteFor({ type: '' })).toBe('Not displayed: Type must be Location or Event.');
		expect(noteFor({ type: 'Market' })).toBe('Not displayed: Type must be Location or Event.');
	});

	test('refuses missing Days/Date or missing Start/End times and names what is missing', () => {
		const noTimes = core.spotsPlanRow({
			placeRow: makePlace({ startTime: '', endTime: '' }),
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(noTimes.ok).toBe(false);
		expect(noTimes.added.length).toBe(0);
		expect(noTimes.note).toContain('Start time');
		expect(noTimes.note).toContain('End time');

		const noDays = core.spotsPlanRow({
			placeRow: makePlace({ days: '', eventDate: '' }),
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(noDays.ok).toBe(false);
		expect(noDays.note).toContain('Days or event Date');

		const badSpots = core.spotsPlanRow({
			placeRow: makePlace({ spotsPerShift: '1.5' }),
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(badSpots.ok).toBe(false);
		expect(badSpots.note).toContain('whole number');
	});

	test('refuses a blank Spots per shift and changes nothing on Shifts', () => {
		const place = makePlace({ days: 'Mon', startTime: '10am', endTime: '12pm', spotsPerShift: '' });
		const plan = core.spotsPlanRow({
			placeRow: place,
			shiftRows: [makeShift({ rowIndex: 5, date: '2026-12-21', start: '10am', end: '12pm', volunteer: '', status: '' })],
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(plan.ok).toBe(false);
		expect(plan.note).toBe('Not displayed: Spots per shift missing.');
		expect(plan.added).toEqual([]);
		expect(plan.removedRowIndices).toEqual([]);

		const several = core.spotsPlanRow({
			placeRow: { ...place, startTime: '', endTime: '' },
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(several.note).toBe('Not displayed: Start time and End time and Spots per shift missing.');
	});

	test('a tick on one row keeps open shifts that belong to a blank-spots row for the same place', () => {
		const morning = makePlace({ rowIndex: 2, days: 'Mon', startTime: '10am', endTime: '12pm', spotsPerShift: 1 });
		const evening = makePlace({ rowIndex: 3, days: 'Mon', startTime: '4pm', endTime: '6pm', spotsPerShift: '' });
		const plan = core.spotsPlanRow({
			placeRow: morning,
			allPlaceRows: [morning, evening],
			shiftRows: [makeShift({ rowIndex: 5, date: '2026-12-21', start: '4pm', end: '6pm', volunteer: '', status: '' })],
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(plan.ok).toBe(true);
		expect(plan.removedRowIndices).toEqual([]);
	});
});

describe('spotsPlanRow matching, counts, edits, and memory', () => {
	test('ticking twice creates no duplicates on second tick', () => {
		const place = makePlace({ days: 'Mon, Wed', startTime: '10am', endTime: '12pm', spotsPerShift: 2 });
		const first = core.spotsPlanRow({ placeRow: place, todayIso: TODAY, whenLabel: WHEN });
		// From Dec 19 .. Jan 1: Mon Dec 21, Wed Dec 23, Mon Dec 28, Wed Dec 30 (4 dates * 2 spots = 8)
		expect(first.added.length).toBe(8);
		expect(first.note).toContain('Displayed 10am–12pm, 2 spots each, Dec 19 to Jan 1. Added 8, removed 0.');

		const shiftsAfterFirst = first.added.map((a, idx) =>
			makeShift({ rowIndex: idx + 2, date: a.dateIso, start: a.start, end: a.end, location: a.location })
		);
		const second = core.spotsPlanRow({
			placeRow: { ...place, note: first.note },
			shiftRows: shiftsAfterFirst,
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(second.added.length).toBe(0);
		expect(second.removedRowIndices.length).toBe(0);
	});

	test('hand-typed Monday counts; Tuesday to Friday are added', () => {
		// Today Friday Dec 18 -> Mon..Fri in Dec 19..Jan 1 are:
		// Dec 21, 22, 23, 24, (25 skipped), 28, 29, 30, 31, (Jan 1 skipped) = 8 dates
		const place = makePlace({
			days: 'Mon, Tue, Wed, Thu, Fri',
			startTime: '9am',
			endTime: '11am',
			spotsPerShift: 1
		});
		const hand = core.spotsPlanRow({
			placeRow: place,
			shiftRows: [
				makeShift({ rowIndex: 10, date: '2026-12-21', start: '9:30am', end: '10:30am', volunteer: '' })
			],
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(hand.added.length).toBe(7);
		expect(hand.added.map((a) => a.dateIso)).not.toContain('2026-12-21');
		expect(hand.removedRowIndices.length).toBe(0);
	});

	test('spots up adds missing spots; spots down removes empty rows only', () => {
		const place = makePlace({ days: 'Mon', startTime: '10am', endTime: '12pm', spotsPerShift: 3 });
		// Existing on Dec 21: 1 row; Dec 28: 1 row
		const existing = [
			makeShift({ rowIndex: 2, date: '2026-12-21', start: '10am', end: '12pm' }),
			makeShift({ rowIndex: 3, date: '2026-12-28', start: '10am', end: '12pm' })
		];
		const up = core.spotsPlanRow({ placeRow: place, shiftRows: existing, todayIso: TODAY, whenLabel: WHEN });
		expect(up.added.length).toBe(4); // +2 on Dec 21, +2 on Dec 28

		const afterUp = existing.concat(
			up.added.map((a, i) => makeShift({ rowIndex: 10 + i, date: a.dateIso, start: a.start, end: a.end }))
		);
		const down = core.spotsPlanRow({
			placeRow: { ...place, spotsPerShift: 1, note: up.note },
			shiftRows: afterUp,
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(down.added.length).toBe(0);
		expect(down.removedRowIndices.length).toBe(4); // removes 2 empty from Dec 21 and 2 empty from Dec 28
	});

	test('keeps all booked rows when booked exceed Spots and lists them in the note', () => {
		const place = makePlace({ days: 'Mon', startTime: '10am', endTime: '12pm', spotsPerShift: 1 });
		const existing = [
			makeShift({ rowIndex: 2, date: '2026-12-21', start: '10am', end: '12pm', volunteer: 'Alex Reed' }),
			makeShift({ rowIndex: 3, date: '2026-12-21', start: '10am', end: '12pm', volunteer: 'Jordan Lee' }),
			makeShift({ rowIndex: 4, date: '2026-12-21', start: '10am', end: '12pm', volunteer: '' }),
			makeShift({ rowIndex: 5, date: '2026-12-28', start: '10am', end: '12pm', volunteer: 'Samira Patel' })
		];
		const plan = core.spotsPlanRow({ placeRow: place, shiftRows: existing, todayIso: TODAY, whenLabel: WHEN });
		expect(plan.added.length).toBe(0);
		// Row 4 is empty so it gets removed (leaving 2 booked rows > 1 spot); booked rows 2 and 3 stay and are listed
		expect([...plan.removedRowIndices]).toEqual([4]);
		expect(plan.keptBooked.map((b) => b.volunteer)).toEqual(['Alex Reed', 'Jordan Lee']);
		expect(plan.note).toContain('Alex Reed');
		expect(plan.note).toContain('Jordan Lee');
		expect(plan.note).not.toContain('Samira Patel'); // Dec 28 has 1 booked row matching 1 spot
	});

	test('ignores Cancelled shifts when counting active spots', () => {
		const place = makePlace({ days: 'Mon', startTime: '10am', endTime: '12pm', spotsPerShift: 1 });
		const existing = [
			makeShift({
				rowIndex: 2,
				date: '2026-12-21',
				start: '10am',
				end: '12pm',
				volunteer: 'Alex Reed',
				status: 'Cancelled'
			}),
			makeShift({ rowIndex: 3, date: '2026-12-21', start: '10am', end: '12pm', volunteer: '', status: '' }),
			makeShift({ rowIndex: 4, date: '2026-12-28', start: '10am', end: '12pm', volunteer: '', status: '' })
		];
		const plan = core.spotsPlanRow({ placeRow: place, shiftRows: existing, todayIso: TODAY, whenLabel: WHEN });
		expect(plan.added.length).toBe(0);
		expect(plan.removedRowIndices.length).toBe(0);
	});

	test('S Street time change: removes empty out-of-date rows and adds new window rows', () => {
		const sStreet = makePlace({
			name: 'S Street Dog Park',
			days: 'Sat, Sun',
			startTime: '10am',
			endTime: '12pm',
			spotsPerShift: 1
		});
		// Sat/Sun in Dec 19..Jan 1: Dec 19 (Sat), Dec 20 (Sun), Dec 26 (Sat), Dec 27 (Sun)
		const existing = [
			makeShift({ rowIndex: 2, date: '2026-12-19', start: '4pm', end: '6pm', location: 'S Street Dog Park' }),
			makeShift({ rowIndex: 3, date: '2026-12-20', start: '4pm', end: '6pm', location: 'S Street Dog Park' }),
			makeShift({
				rowIndex: 4,
				date: '2026-12-26',
				start: '4pm',
				end: '6pm',
				location: 'S Street Dog Park',
				volunteer: 'Taylor Kim'
			})
		];
		const plan = core.spotsPlanRow({
			placeRow: sStreet,
			allPlaceRows: [sStreet],
			shiftRows: existing,
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect([...plan.removedRowIndices]).toEqual([3, 2]);
		expect(plan.added.length).toBe(4);
		expect(plan.added.every((a) => a.start === '10am' && a.end === '12pm')).toBe(true);
		expect(plan.keptBooked.map((b) => b.volunteer)).toEqual(['Taylor Kim']);
		expect(plan.note).toContain('Taylor Kim');
	});

	test('Spots 0 undo removes empty rows in window, lists booked ones, and clears memory', () => {
		const place = makePlace({
			days: 'Mon',
			startTime: '10am',
			endTime: '12pm',
			spotsPerShift: 0,
			note: 'Filled 10am–12pm, 2 spots each, Dec 21 to Jan 1. Added 4, removed 0. Dec 18, 3:00pm'
		});
		const existing = [
			makeShift({ rowIndex: 2, date: '2026-12-21', start: '10am', end: '12pm', volunteer: '' }),
			makeShift({ rowIndex: 3, date: '2026-12-21', start: '10am', end: '12pm', volunteer: 'Chris Vance' }),
			makeShift({ rowIndex: 4, date: '2026-12-28', start: '10am', end: '12pm', volunteer: '' })
		];
		const plan = core.spotsPlanRow({
			placeRow: place,
			allPlaceRows: [place],
			shiftRows: existing,
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(plan.added.length).toBe(0);
		expect([...plan.removedRowIndices]).toEqual([4, 2]);
		expect(plan.keptBooked.map((b) => b.volunteer)).toEqual(['Chris Vance']);
		expect(plan.note).toContain('Cleared 10am–12pm');
		expect(core.spotsParseNote(plan.note, TODAY)).toBeNull();
	});

	test('deleted day stays deleted on later tick through remembered date, then fills newer dates', () => {
		const place = makePlace({ days: 'Mon', startTime: '10am', endTime: '12pm', spotsPerShift: 2 });
		const tick1 = core.spotsPlanRow({ placeRow: place, todayIso: '2026-12-18', whenLabel: WHEN });
		// Dec 21 (2), Dec 28 (2)
		expect(tick1.added.length).toBe(4);
		expect(core.spotsParseNote(tick1.note, '2026-12-18')?.throughIso).toBe('2027-01-01');

		// Dennis deletes all rows on Dec 21 and keeps 1 row on Dec 28; now today is 2026-12-22 (+14 = 2027-01-05 -> capped at 2027-01-03)
		// Actually wait: no Monday between Jan 1 and Jan 3; test with Fri/Sat to see post-throughDate fill!
		const satPlace = makePlace({
			days: 'Sat',
			startTime: '10am',
			endTime: '12pm',
			spotsPerShift: 2
		});
		const sat1 = core.spotsPlanRow({ placeRow: satPlace, todayIso: '2026-12-18', whenLabel: WHEN });
		// Dec 19 (2), Dec 26 (2), through Jan 1
		expect(sat1.added.length).toBe(4);

		// On Dec 19, Dennis deletes all Dec 26 rows by hand, keeps 1 row on Dec 20? Wait: Sat Dec 19 is gone (today=Dec 20, next Sats = Dec 26 & Jan 2).
		// Wait: on Dec 20, throughIso was Jan 1, and Jan 2 > Jan 1!
		// So if Dennis keeps 1 row on Dec 26 and we also test Fri/Sat where one remembered date is deleted (0 rows) and one kept (1 row):
		const tueThu = makePlace({ days: 'Tue, Thu', startTime: '10am', endTime: '12pm', spotsPerShift: 2 });
		const tt1 = core.spotsPlanRow({ placeRow: tueThu, todayIso: '2026-12-18', whenLabel: WHEN });
		// Dec 22, Dec 24, Dec 29, Dec 31 -> 8 spots through Jan 1
		expect(tt1.added.length).toBe(8);

		// Dennis deletes all Dec 24 rows, deletes 1 of Dec 29's 2 rows (leaving 1), keeps Dec 22 (2) and Dec 31 (2).
		const afterEdits = [
			makeShift({ rowIndex: 2, date: '2026-12-22', start: '10am', end: '12pm' }),
			makeShift({ rowIndex: 3, date: '2026-12-22', start: '10am', end: '12pm' }),
			makeShift({ rowIndex: 4, date: '2026-12-29', start: '10am', end: '12pm' }),
			makeShift({ rowIndex: 5, date: '2026-12-31', start: '10am', end: '12pm' }),
			makeShift({ rowIndex: 6, date: '2026-12-31', start: '10am', end: '12pm' })
		];
		// Refresh on Dec 20 -> active dates include Jan 2 (Sat, not Tue/Thu) -> let's use Sat on Dec 18 vs Dec 20!
		const tt2 = core.spotsPlanRow({
			placeRow: { ...tueThu, note: tt1.note },
			shiftRows: afterEdits,
			todayIso: '2026-12-20',
			whenLabel: 'Dec 20, 9:00am'
		});
		// Dec 24 stays deleted (0 rows), Dec 29 gets topped back up from 1 -> 2!
		expect(tt2.added.map((a) => a.dateIso)).toEqual(['2026-12-29']);

		// Also verify dates after remembered throughIso ARE filled on Sat Place (Dec 26 deleted, Jan 2 after Jan 1 is filled)
		const sat2 = core.spotsPlanRow({
			placeRow: { ...satPlace, note: sat1.note },
			shiftRows: [], // Dec 26 deleted by hand (today Dec 20 -> range Dec 21 .. Jan 3; Dec 26 <= Jan 1 stays deleted, Jan 2 > Jan 1 is filled!)
			todayIso: '2026-12-20',
			whenLabel: 'Dec 20, 9:00am'
		});
		expect(sat2.added.map((a) => a.dateIso)).toEqual(['2027-01-02', '2027-01-02']);
	});

	test('times changed since note treats row as new from tomorrow, removes empty old rows, keeps booked old rows', () => {
		const satPlace = makePlace({
			days: 'Sat',
			startTime: '1pm',
			endTime: '3pm',
			spotsPerShift: 1,
			note: 'Filled 10am–12pm, 1 spot each, Dec 19 to Jan 1. Added 2, removed 0. Dec 18, 1:00pm'
		});
		const existing = [
			makeShift({ rowIndex: 2, date: '2026-12-26', start: '10am', end: '12pm', volunteer: '' }),
			makeShift({ rowIndex: 3, date: '2026-12-19', start: '10am', end: '12pm', volunteer: 'Morgan Wu' })
		];
		const plan = core.spotsPlanRow({
			placeRow: satPlace,
			allPlaceRows: [satPlace],
			shiftRows: existing,
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect([...plan.removedRowIndices]).toEqual([2]);
		expect(plan.added.map((a) => `${a.dateIso} ${a.start}-${a.end}`)).toEqual([
			'2026-12-19 1pm-3pm',
			'2026-12-26 1pm-3pm'
		]);
		expect(plan.keptBooked.map((b) => b.volunteer)).toEqual(['Morgan Wu']);
	});

	test('unparseable note falls back cleanly to never filled without creating duplicates', () => {
		const place = makePlace({
			days: 'Mon',
			startTime: '10am',
			endTime: '12pm',
			spotsPerShift: 1,
			note: 'Some hand note typed by organizer'
		});
		expect(core.spotsParseNote(place.note, TODAY)).toBeNull();
		const existing = [makeShift({ rowIndex: 2, date: '2026-12-21', start: '10am', end: '12pm' })];
		const plan = core.spotsPlanRow({ placeRow: place, shiftRows: existing, todayIso: TODAY, whenLabel: WHEN });
		expect(plan.added.map((a) => a.dateIso)).toEqual(['2026-12-28']);
	});

	test('four Places rows at one station (weekday x2, Saturday x2) do not block or wipe each other', () => {
		const station = 'Columbia Heights Metro Station';
		const rows = [
			makePlace({ rowIndex: 2, name: station, days: 'Mon, Tue, Wed, Thu, Fri', startTime: '8am', endTime: '10am', spotsPerShift: 2 }),
			makePlace({ rowIndex: 3, name: station, days: 'Mon, Tue, Wed, Thu, Fri', startTime: '4pm', endTime: '6pm', spotsPerShift: 2 }),
			makePlace({ rowIndex: 4, name: station, days: 'Sat', startTime: '9am', endTime: '11am', spotsPerShift: 1 }),
			makePlace({ rowIndex: 5, name: station, days: 'Sat', startTime: '1pm', endTime: '3pm', spotsPerShift: 1 })
		];
		const existing = [
			makeShift({ rowIndex: 10, date: '2026-12-21', start: '4pm', end: '6pm', location: station }),
			makeShift({ rowIndex: 11, date: '2026-12-19', start: '9am', end: '11am', location: station }),
			makeShift({ rowIndex: 12, date: '2026-12-19', start: '1pm', end: '3pm', location: station })
		];
		// Ticking row 2 (weekday 8am-10am) must NOT delete row 3's 4pm-6pm shift or Sat rows
		const plan2 = core.spotsPlanRow({
			placeRow: rows[0],
			allPlaceRows: rows,
			shiftRows: existing,
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(plan2.removedRowIndices.length).toBe(0);
		expect(plan2.keptBooked.length).toBe(0);
		expect(plan2.added.every((a) => a.start === '8am' && a.end === '10am')).toBe(true);

		// Ticking row 4 (Sat 9am-11am) must NOT remove Sat 1pm-3pm shift
		const plan4 = core.spotsPlanRow({
			placeRow: rows[2],
			allPlaceRows: rows,
			shiftRows: existing,
			todayIso: TODAY,
			whenLabel: WHEN
		});
		expect(plan4.removedRowIndices.length).toBe(0);
		expect(plan4.added.map((a) => a.dateIso)).toEqual(['2026-12-26']);
	});
});

describe('spotsNote round-trip & spotsSelectRefreshRows', () => {
	test('round-trips note across Dec->Jan year boundary', () => {
		const mem = core.spotsParseNote(
			'Filled 10am–12pm, 1 spot each, Dec 21 to Jan 1. Added 10, removed 2. Dec 18, 4:12pm\nKept booked: Dec 21 10am–12pm (Alex)',
			'2026-12-22'
		);
		expect(mem).toEqual({
			startMin: 600,
			endMin: 720,
			spots: 1,
			fromIso: '2026-12-21',
			throughIso: '2027-01-01',
			added: 10,
			removed: 2
		});
	});

	test('reads the new Displayed wording and the older Filled wording as the same memory (2026-12-20)', () => {
		const body = ' 4:30pm–5:30pm, 1 spot each, Dec 21 to Jan 3. Added 4, removed 0. Dec 20, 8:52pm';
		const displayed = core.spotsParseNote('Displayed' + body, '2026-12-20');
		expect(displayed).toMatchObject({ startMin: 990, endMin: 1050, fromIso: '2026-12-21', throughIso: '2027-01-03' });
		expect(core.spotsParseNote('Filled' + body, '2026-12-20')).toEqual(displayed);
		expect(core.spotsParseNote('Not displayed: Info is in Order is off.', '2026-12-20')).toBeNull();
	});

	test('spotsSelectRefreshRows picks every ready row, ticked before or not, and rows displayed before (2026-12-21)', () => {
		const placesValues = [
			['Name', 'Status', 'Start time', 'End time', 'Info is in Order', 'Display Shifts (in Shifts tab)'],
			['Maple Station', 'Active', '9am', '11am', true, false],
			['Oak Park', 'Done', '10am', '12pm', true, false],
			['Pine Library', '', '1pm', '3pm', true, false],
			['Cedar Plaza', '', '', '', true, false],
			['Elm Market', '', '3pm', '5pm', false, false],
			['Birch Hall', '', '3pm', '5pm', false, false],
			['Fir Corner', 'Suggested', '3pm', '5pm', true, false],
			['', '', '', '', true, false]
		];
		const memory = 'Displayed 3pm–5pm, 1 spot each, Dec 19 to Jan 1. Added 4, removed 0. Dec 18, 3:00pm';
		const notes = ['', memory, memory, '', 'Not displayed: Start time and End time missing.', '', memory, '', ''];
		const sel = core.spotsSelectRefreshRows(placesValues, notes, TODAY);
		expect(sel.rows).toEqual([
			{ rowIndex: 2, name: 'Maple Station', windowLabel: '9am–11am' },
			{ rowIndex: 4, name: 'Pine Library', windowLabel: '1pm–3pm' },
			{ rowIndex: 5, name: 'Cedar Plaza', windowLabel: 'no times yet' },
			// Info is in Order was turned off after it displayed: it runs so the sheet says why it stopped.
			{ rowIndex: 7, name: 'Birch Hall', windowLabel: '3pm–5pm' }
		]);
		// The older headers still work
		const oldHeaderValues = [
			['Name', 'Status', 'Start time', 'End time', 'Ready for Shifts', 'Create Shifts'],
			...placesValues.slice(1)
		];
		expect(core.spotsSelectRefreshRows(oldHeaderValues, notes, TODAY)).toEqual(sel);
	});

	test('spotsFormatRefreshPrompt lists rows, and shortens a long list', () => {
		const row = (n: number) => ({ rowIndex: n, name: `Place ${n}`, windowLabel: '9am–11am' });
		expect(core.spotsFormatRefreshPrompt([row(2)], TODAY)).toBe(
			'Refresh 1 Places row through Jan 1?\n\n- Place 2 (9am–11am)'
		);
		const many = Array.from({ length: 23 }, (_, i) => row(i + 2));
		const lines = core.spotsFormatRefreshPrompt(many, '2026-12-22').split('\n');
		expect(lines[0]).toBe('Refresh 23 Places rows through Jan 3?');
		expect(lines.length).toBe(23);
		expect(lines[22]).toBe('- and 3 more');
	});

	test('spotsOrphanShiftNames counts upcoming shifts whose place is no longer on Places', () => {
		const at = (location: string, dateIso: string, status = '') => ({ location, dateIso, status });
		expect(
			core.spotsOrphanShiftNames(
				[
					at('Maple Station', '2026-12-21'),
					at(' maple station ', '2026-12-22'),
					at('Maple Stn', '2026-12-21'),
					at('Maple Stn', '2026-12-22'),
					at('Maple Stn', TODAY),
					at('Old Hall', '2026-12-01'),
					at('Gone Hall', '2026-12-22', 'Cancelled'),
					at('', '2026-12-22')
				],
				['Maple Station', ''],
				TODAY
			)
		).toEqual([{ name: 'Maple Stn', count: 2 }]);
	});

	test('spotsNewId creates unique 12-char base64url strings', () => {
		const seen: Record<string, boolean> = {};
		for (let i = 0; i < 50; i++) {
			const id = core.spotsNewId(seen);
			expect(id).toMatch(/^[A-Za-z0-9_-]{12}$/);
		}
		expect(Object.keys(seen).length).toBe(50);
	});
});

describe('spotsRowsStillOpen', () => {
	const cols = { date: 0, start: 1, end: 2, location: 3, volunteer: 4, status: 5, id: 6 };
	const header = ['Date', 'Start', 'End', 'Location', 'Volunteer', 'Status', 'ID'];

	test('follows unique IDs when rows move and returns row numbers highest first', () => {
		const first = [
			header,
			['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'ID_A'],
			['2026-12-22', '9am', '11am', 'Cedar Cafe', 'Taylor Kim', 'Confirmed with sheets', 'ID_B'],
			['2026-12-28', '10am', '12pm', 'Oak Library', '', '', 'ID_C']
		];
		// Sorted / shifted: new row inserted at top, ID_A moved to row 5, ID_C moved to row 3
		const fresh = [
			header,
			['2026-12-20', '1pm', '3pm', 'Pine Library', 'Jordan Lee', 'Tentative', 'ID_NEW'],
			['2026-12-28', '10am', '12pm', 'Oak Library', '', '', 'ID_C'],
			['2026-12-22', '9am', '11am', 'Cedar Cafe', 'Taylor Kim', 'Confirmed with sheets', 'ID_B'],
			['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'ID_A']
		];
		expect([...core.spotsRowsStillOpen([4, 2], first, fresh, cols)]).toEqual([5, 3]);
	});

	test('leaves alone unique IDs that disappear or become duplicated in freshValues', () => {
		const first = [
			header,
			['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'ID_GONE'],
			['2026-12-28', '10am', '12pm', 'Oak Library', '', '', 'ID_DUP']
		];
		const fresh = [
			header,
			['2026-12-28', '10am', '12pm', 'Oak Library', '', '', 'ID_DUP'],
			['2026-12-28', '10am', '12pm', 'Oak Library', '', '', 'ID_DUP']
		];
		expect([...core.spotsRowsStillOpen([3, 2], first, fresh, cols)]).toEqual([]);
	});

	test('handles repeated IDs in firstValues only at the same row number with unchanged ID', () => {
		const first = [
			header,
			['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'DUP_ID'],
			['2026-12-28', '10am', '12pm', 'Oak Library', '', '', 'DUP_ID']
		];
		// Row 2 stayed at row 2 unchanged; row 3 moved to row 4 (must NOT follow a repeated ID)
		const freshMoved = [
			header,
			['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'DUP_ID'],
			['2026-12-20', '9am', '11am', 'Cedar Cafe', 'Taylor Kim', '', 'OTHER_ID'],
			['2026-12-28', '10am', '12pm', 'Oak Library', '', '', 'DUP_ID']
		];
		expect([...core.spotsRowsStillOpen([3, 2], first, freshMoved, cols)]).toEqual([2]);

		// If the ID cell at row 2 changed, even with identical shift fields, leave it alone
		const freshIdChanged = [
			header,
			['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'NEW_ID'],
			['2026-12-28', '10am', '12pm', 'Oak Library', '', '', 'DUP_ID']
		];
		expect([...core.spotsRowsStillOpen([2], first, freshIdChanged, cols)]).toEqual([]);

		// Blank ID that gains an ID cell at the same row number is also left alone
		const firstBlank = [header, ['2026-12-21', '10am', '12pm', 'Oak Library', '', '', '']];
		const freshFilledId = [header, ['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'ADDED_ID']];
		expect([...core.spotsRowsStillOpen([2], firstBlank, freshFilledId, cols)]).toEqual([]);
	});

	test('compares cross-realm Date objects by getTime() and everything else as trimmed text', () => {
		const d1 = new Date('2026-12-21T05:00:00.000Z');
		const d1Same = new Date('2026-12-21T05:00:00.000Z');
		const d2 = new Date('2026-12-22T05:00:00.000Z');
		const dInvalid = new Date('invalid');
		const first = [
			header,
			[d1, '10am', '12pm', 'Oak Library', '', '', 'ID_1'],
			[d1, '10am', '12pm', 'Oak Library', '', '', 'ID_2'],
			[d1, '10am', '12pm', 'Oak Library', '', '', 'ID_3'],
			[dInvalid, '10am', '12pm', 'Oak Library', '', '', 'ID_4']
		];
		const fresh = [
			header,
			// Same timestamp Date + whitespace differences on text fields -> still matches
			[d1Same, ' 10am ', '12pm ', ' Oak Library ', '  ', '', 'ID_1'],
			// Different Date timestamp -> left alone
			[d2, '10am', '12pm', 'Oak Library', '', '', 'ID_2'],
			// Date turned into string -> left alone
			['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'ID_3'],
			// Invalid Date -> left alone
			[new Date('invalid'), '10am', '12pm', 'Oak Library', '', '', 'ID_4']
		];
		expect([...core.spotsRowsStillOpen([5, 4, 3, 2], first, fresh, cols)]).toEqual([2]);
	});

	test('never returns the header row or duplicates, and checks volunteer, status, start, end, and location', () => {
		const first = [
			header,
			['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'ID'],
			['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'ID_VOL'],
			['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'ID_STAT'],
			['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'ID_START'],
			['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'ID_END'],
			['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'ID_LOC']
		];
		const fresh = [
			header,
			['2026-12-21', '10am', '12pm', 'Oak Library', '', '', 'ID'],
			['2026-12-21', '10am', '12pm', 'Oak Library', 'Alex Reed', '', 'ID_VOL'],
			['2026-12-21', '10am', '12pm', 'Oak Library', '', 'Tentative', 'ID_STAT'],
			['2026-12-21', '11am', '12pm', 'Oak Library', '', '', 'ID_START'],
			['2026-12-21', '10am', '1pm', 'Oak Library', '', '', 'ID_END'],
			['2026-12-21', '10am', '12pm', 'Pine Library', '', '', 'ID_LOC']
		];
		// Planned rows include header (1), invalid (0, -1, 99), and duplicate row 2
		expect([...core.spotsRowsStillOpen([1, 0, -1, 99, 2, 2, 3, 4, 5, 6, 7], first, fresh, cols)]).toEqual([2]);
	});
});

describe('SpotsMain + WelcomeMain + Sort guard + app reader integration', () => {
	function makeFakeSheetEnv(opts: {
		placesData: unknown[][];
		placesNotes: string[];
		shiftsData: unknown[][];
		shiftsFormulas?: string[][];
		lockBusy?: boolean;
		alertChoice?: 'OK' | 'CANCEL';
		throwOnShiftsSetValues?: Error;
		throwOnSecondFlush?: Error;
		onGetFrozenRows?: () => void;
	}) {
		const logs: string[] = [];
		const menus: { title: string; items: { label: string; fn: string }[] }[] = [];
		const alerts: { title: string; body: string }[] = [];
		const toasts: string[] = [];
		const shiftsSetValuesCalls: { row: number; col: number; rows: number; cols: number }[] = [];
		const shiftsDeleteRowsCalls: { start: number; count: number }[] = [];
		const shiftsOps: string[] = [];
		const placesSetValuesCalls: { row: number; col: number; rows: number; cols: number }[] = [];
		const placesGetRangeCalls: { row: number; col: number; rows: number; cols: number }[] = [];
		const shiftsGetRangeCalls: { row: number; col: number; rows: number; cols: number }[] = [];
		const shiftsNumberFormats: Record<string, string> = {};
		const placesNumberFormats: Record<string, string> = {};
		let flushCount = 0;

		const placesNotesGrid = opts.placesNotes.map((n) => {
			const row = new Array(opts.placesData[0].length).fill('');
			const fillIdx = opts.placesData[0].includes('Display Shifts (in Shifts tab)')
				? opts.placesData[0].indexOf('Display Shifts (in Shifts tab)')
				: opts.placesData[0].indexOf('Create Shifts');
			if (fillIdx >= 0) row[fillIdx] = n;
			return row;
		});

		const makeSheetObj = (name: string, grid: unknown[][], notesGrid: string[][], formulaGrid?: string[][]) => {
			const ensureRow = (r0: number) => {
				while (grid.length <= r0) grid.push(new Array(grid[0].length).fill(''));
				while (notesGrid.length <= r0) notesGrid.push(new Array(grid[0].length).fill(''));
				if (formulaGrid) {
					while (formulaGrid.length <= r0) formulaGrid.push(new Array(grid[0].length).fill(''));
				}
			};
			const sheetObj = {
				getName: () => name,
				getParent: () => ssObj,
				getFrozenRows: () => {
					if (name === 'Shifts') {
						shiftsOps.push('getFrozenRows');
						if (opts.onGetFrozenRows) opts.onGetFrozenRows();
					}
					return 1;
				},
				getMaxRows: () => {
					if (name === 'Shifts') shiftsOps.push('getMaxRows');
					return grid.length;
				},
				getLastRow: () => {
					if (name === 'Shifts') shiftsOps.push('getLastRow');
					return grid.length;
				},
				getLastColumn: () => {
					if (name === 'Shifts') shiftsOps.push('getLastColumn');
					return grid[0].length;
				},
				insertRowsAfter: (after: number, howMany: number) => {
					if (name === 'Shifts') shiftsOps.push(`insertRowsAfter:${after},${howMany}`);
					for (let k = 0; k < howMany; k++) {
						grid.splice(after + k, 0, new Array(grid[0].length).fill(''));
						notesGrid.splice(after + k, 0, new Array(grid[0].length).fill(''));
						if (formulaGrid) formulaGrid.splice(after + k, 0, new Array(grid[0].length).fill(''));
					}
				},
				insertRowAfter: (after: number) => sheetObj.insertRowsAfter(after, 1),
				deleteRow: (rowNum: number) => {
					if (name === 'Shifts') shiftsOps.push(`deleteRow:${rowNum}`);
					grid.splice(rowNum - 1, 1);
					notesGrid.splice(rowNum - 1, 1);
					if (formulaGrid) formulaGrid.splice(rowNum - 1, 1);
				},
				deleteRows: (start: number, count: number) => {
					if (count < 1 || start < 1 || start + count - 1 > grid.length) {
						throw new Error(`Invalid deleteRows(${start}, ${count}) for ${grid.length} rows`);
					}
					if (grid.length - count <= 1) {
						throw new Error('Cannot delete all non-frozen rows');
					}
					if (name === 'Shifts') {
						shiftsDeleteRowsCalls.push({ start, count });
						shiftsOps.push(`deleteRows:${start},${count}`);
					}
					grid.splice(start - 1, count);
					notesGrid.splice(start - 1, count);
					if (formulaGrid) formulaGrid.splice(start - 1, count);
				},
				getRange: (row: number, col: number, numRows = 1, numCols = 1) => {
					if (name === 'Places') placesGetRangeCalls.push({ row, col, rows: numRows, cols: numCols });
					if (name === 'Shifts') {
						shiftsGetRangeCalls.push({ row, col, rows: numRows, cols: numCols });
						shiftsOps.push(`getRange:${row},${col},${numRows},${numCols}`);
					}
					return {
					getSheet: () => sheetObj,
					getRow: () => row,
					getLastRow: () => row + numRows - 1,
					getColumn: () => col,
					getLastColumn: () => col + numCols - 1,
					getNumRows: () => numRows,
					getNumColumns: () => numCols,
					getValue: () => grid[row - 1][col - 1],
					setValue: (v: unknown) => {
						for (let r = 0; r < numRows; r++) {
							ensureRow(row - 1 + r);
							for (let c = 0; c < numCols; c++) {
								grid[row - 1 + r][col - 1 + c] = v;
							}
						}
					},
					clearContent: () => {
						for (let r = 0; r < numRows; r++) {
							ensureRow(row - 1 + r);
							for (let c = 0; c < numCols; c++) {
								grid[row - 1 + r][col - 1 + c] = '';
							}
						}
					},
					setNumberFormat: (fmt: string) => {
						const target = name === 'Shifts' ? shiftsNumberFormats : name === 'Places' ? placesNumberFormats : null;
						if (target) {
							for (let r = 0; r < numRows; r++) {
								for (let c = 0; c < numCols; c++) {
									target[`${row + r}:${col + c}`] = fmt;
								}
							}
						}
					},
					getNote: () => notesGrid[row - 1][col - 1] || '',
					setNote: (n: string) => {
						ensureRow(row - 1);
						notesGrid[row - 1][col - 1] = n;
					},
					getValues: () => {
						const out: unknown[][] = [];
						for (let r = 0; r < numRows; r++) {
							ensureRow(row - 1 + r);
							out.push(grid[row - 1 + r].slice(col - 1, col - 1 + numCols));
						}
						return out;
					},
					getDisplayValues: () => {
						const out: string[][] = [];
						for (let r = 0; r < numRows; r++) {
							ensureRow(row - 1 + r);
							out.push(
								grid[row - 1 + r]
									.slice(col - 1, col - 1 + numCols)
									.map((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '')))
							);
						}
						return out;
					},
					setValues: (vals: unknown[][]) => {
						if (name === 'Shifts') {
							if (opts.throwOnShiftsSetValues) throw opts.throwOnShiftsSetValues;
							shiftsSetValuesCalls.push({ row, col, rows: vals.length, cols: vals[0]?.length || 0 });
						}
						if (name === 'Places') {
							placesSetValuesCalls.push({ row, col, rows: vals.length, cols: vals[0]?.length || 0 });
						}
						for (let r = 0; r < vals.length; r++) {
							ensureRow(row - 1 + r);
							for (let c = 0; c < vals[r].length; c++) {
								const cellVal = vals[r][c];
								if (typeof cellVal === 'string' && cellVal.startsWith('=') && formulaGrid) {
									formulaGrid[row - 1 + r][col - 1 + c] = cellVal;
								} else {
									grid[row - 1 + r][col - 1 + c] = cellVal;
								}
							}
						}
					},
					getNotes: () => {
						const out: string[][] = [];
						for (let r = 0; r < numRows; r++) {
							ensureRow(row - 1 + r);
							out.push(notesGrid[row - 1 + r].slice(col - 1, col - 1 + numCols));
						}
						return out;
					},
					getFormulas: () => {
						const out: string[][] = [];
						for (let r = 0; r < numRows; r++) {
							ensureRow(row - 1 + r);
							out.push(
								formulaGrid ? formulaGrid[row - 1 + r].slice(col - 1, col - 1 + numCols) : new Array(numCols).fill('')
							);
						}
						return out;
					},
					getFormula: () => (formulaGrid ? formulaGrid[row - 1]?.[col - 1] || '' : ''),
					getDataValidation: () => null,
					setDataValidation: () => {},
					copyTo: (dest: { getRow: () => number; getColumn: () => number; getNumRows: () => number; getNumColumns: () => number }) => {
						if (!formulaGrid) return;
						const f = formulaGrid[row - 1]?.[col - 1] || '';
						if (!f) return;
						for (let r = 0; r < dest.getNumRows(); r++) {
							ensureRow(dest.getRow() - 1 + r);
							formulaGrid[dest.getRow() - 1 + r][dest.getColumn() - 1] = f;
						}
					}
					};
				}
			};
			return sheetObj;
		};

		const placesSheet = makeSheetObj('Places', opts.placesData, placesNotesGrid);
		const shiftsNotesGrid = opts.shiftsData.map(() => new Array(opts.shiftsData[0].length).fill(''));
		const shiftsSheet = makeSheetObj('Shifts', opts.shiftsData, shiftsNotesGrid, opts.shiftsFormulas);

		const ssObj = {
			getSpreadsheetTimeZone: () => 'America/New_York',
			getSheetByName: (n: string) => (n === 'Places' ? placesSheet : n === 'Shifts' ? shiftsSheet : null),
			toast: (msg: string) => toasts.push(msg)
		};

		const uiObj = {
			Button: { OK: 'OK', CANCEL: 'CANCEL' },
			ButtonSet: { OK: 'OK', OK_CANCEL: 'OK_CANCEL' },
			createMenu: (title: string) => {
				const items: { label: string; fn: string }[] = [];
				menus.push({ title, items });
				const menu = {
					addItem: (label: string, fn: string) => {
						items.push({ label, fn });
						return menu;
					},
					addToUi: () => {}
				};
				return menu;
			},
			alert: (title: string, body: string) => {
				alerts.push({ title, body });
				return opts.alertChoice === 'CANCEL' ? 'CANCEL' : 'OK';
			}
		};

		let released = false;
		const ctx = vm.createContext({
			console: { log: (s: unknown) => logs.push(String(s)) },
			SpreadsheetApp: {
				getActiveSpreadsheet: () => ssObj,
				getUi: () => uiObj,
				flush: () => {
					flushCount += 1;
					if (opts.throwOnSecondFlush && flushCount === 2) {
						throw opts.throwOnSecondFlush;
					}
				}
			},
			LockService: {
				getScriptLock: () => ({
					tryLock: () => !opts.lockBusy,
					releaseLock: () => {
						released = true;
					}
				})
			},
			Utilities: {
				formatDate: (dt: Date, _tz: string, fmt: string) => {
					const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
					const fixedNow = '2026-12-18';
					if (fmt === 'yyyy-MM-dd') {
						// Use date if passed, else fixed test clock
						return isNaN(dt.getTime()) || dt.getUTCFullYear() === new Date().getUTCFullYear() && dt.getUTCMonth() === new Date().getUTCMonth() && dt.getUTCDate() === new Date().getUTCDate()
							? fixedNow
							: dt.toISOString().slice(0, 10);
					}
					if (fmt === 'MMM d') return 'Dec 18';
					if (fmt === 'h:mma') return '4:12pm';
					return `${months[dt.getUTCMonth()]} ${dt.getUTCDate()}`;
				},
				parseDate: (iso: string) => new Date(`${iso}T12:00:00.000Z`)
			}
		});

		vm.runInContext(SPOTS_CORE, ctx, { filename: 'SpotsCore.js' });
		vm.runInContext(SPOTS_MAIN, ctx, { filename: 'SpotsMain.js' });
		vm.runInContext(WELCOME_CORE, ctx, { filename: 'WelcomeCore.js' });
		vm.runInContext(WELCOME_MAIN, ctx, { filename: 'WelcomeMain.js' });
		vm.runInContext(EMAILS_CORE, ctx, { filename: 'EmailsCore.js' });

		return {
			ctx: ctx as vm.Context & {
				onOpen: () => void;
				onEditWelcome: (e: unknown) => void;
				refreshAllPlaces: () => void;
				spotsSweepTicked_: () => number;
				spotsFillShiftsEdit_: (e: unknown) => boolean;
				spotsRunPlaceRows_: (
					ss: unknown,
					rowNumbers: number[]
				) => {
					processedCount: number;
					refusedCount: number;
					notDisplayedCount: number;
					totalAdded: number;
					totalRemoved: number;
					keptBookedCount: number;
				};
				emailsShiftsFingerprint: (grid: unknown[][]) => Record<string, string>;
				emailsCheckShiftsSort: (
					stored: Record<string, string> | null,
					current: Record<string, string>
				) => { hold: boolean };
			},
			placesSheet,
			shiftsSheet,
			placesData: opts.placesData,
			shiftsData: opts.shiftsData,
			shiftsSetValuesCalls,
			shiftsDeleteRowsCalls,
			shiftsOps,
			placesSetValuesCalls,
			placesGetRangeCalls,
			shiftsGetRangeCalls,
			shiftsNumberFormats,
			placesNumberFormats,
			logs,
			menus,
			alerts,
			toasts,
			wasLockReleased: () => released
		};
	}

	const PLACES_HEADERS = [
		'Name',
		'Type',
		'Status',
		'Area',
		'Quadrant',
		'Address',
		'Days (locations)',
		'Date (events)',
		'Start time',
		'End time',
		'Hours',
		'Spots per shift',
		'Display Shifts (in Shifts tab)',
		'Notes',
		'Info is in Order',
		'Priority',
		'Counted signatures',
		'Place list for Shifts (automatic)'
	];
	const SHIFTS_HEADERS = [
		'Date',
		'Start',
		'End',
		'Time',
		'Location',
		'Ward',
		'Spots',
		'Volunteer',
		'Status',
		'Emails sent',
		'Going with a friend',
		'Caller',
		'Notes',
		'Signatures reported',
		'ID',
		'Worth going back',
		'Report note'
	];

	test('onOpen adds Volunteer HQ menu with Refresh all places and Clear Email Blast', () => {
		const env = makeFakeSheetEnv({
			placesData: [PLACES_HEADERS],
			placesNotes: [''],
			shiftsData: [SHIFTS_HEADERS]
		});
		env.ctx.onOpen();
		expect(env.menus).toEqual([
			{
				title: 'Volunteer HQ',
				items: [
					{ label: 'Refresh all places', fn: 'refreshAllPlaces' },
					{ label: 'Clear Email Blast', fn: 'clearWelcomeBlastTicks' }
				]
			}
		]);
	});

	test('onEditWelcome ticking Display Shifts (in Shifts tab) adds shifts with IDs, writes note, unticks, and keeps sort guard happy', () => {
		const placesData = [
			PLACES_HEADERS,
			[
				'Oak Library',
				'Location',
				'Active',
				'Ward 2',
				'NW',
				'100 Oak St',
				'Mon',
				'',
				'10am',
				'12pm',
				'10am–12pm',
				2,
				true,
				'',
				true,
				'1',
				0,
				'Oak Library'
			],
			[
				'Cedar Cafe',
				'Location',
				'Active',
				'Ward 3',
				'NW',
				'200 Cedar St',
				'Tue',
				'',
				'9am',
				'11am',
				'9am–11am',
				'',
				false,
				'',
				true,
				'',
				0,
				'Cedar Cafe'
			]
		];
		const shiftsData = [
			SHIFTS_HEADERS,
			[
				'2026-12-20',
				'9am',
				'11am',
				'9am–11am',
				'Cedar Cafe',
				'Ward 3',
				'1 of 1',
				'Taylor Kim',
				'Confirmed with sheets',
				'',
				'',
				'',
				'',
				'',
				'BookedRow001',
				'',
				''
			]
		];
		const shiftsFormulas = [
			new Array(SHIFTS_HEADERS.length).fill(''),
			[
				'',
				'',
				'',
				'=IF($B2="","",$B2&"–"&$C2)',
				'',
				'=IF($E2="","",IFERROR(XLOOKUP(TRIM($E2),Places!$A$2:$A,Places!$D$2:$D,"")&"",""))',
				'=IF($B2="","","0 of 1")',
				'',
				'',
				'',
				'',
				'',
				'',
				'',
				'',
				'',
				''
			]
		];

		const env = makeFakeSheetEnv({
			placesData,
			placesNotes: ['', '', ''],
			shiftsData,
			shiftsFormulas
		});

		const beforeFp = env.ctx.emailsShiftsFingerprint(env.shiftsData);

		const fillCol = PLACES_HEADERS.indexOf('Display Shifts (in Shifts tab)') + 1;
		env.ctx.onEditWelcome({
			range: env.placesSheet.getRange(2, fillCol, 1, 1),
			value: 'TRUE'
		});

		expect(env.wasLockReleased()).toBe(true);
		// Start & End cells forced to plain text '@' before writing
		expect(env.shiftsNumberFormats['3:2']).toBe('@');
		expect(env.shiftsNumberFormats['3:3']).toBe('@');
		// Single atomic full-row setValues call for all appended rows (never column-by-column partial writes)
		expect(env.shiftsSetValuesCalls).toEqual([
			{ row: 3, col: 1, rows: 4, cols: SHIFTS_HEADERS.length }
		]);
		// Mon Dec 21 & Mon Dec 28 * 2 spots = 4 rows added after row 2 -> total 6 rows (header + 1 + 4)
		expect(env.shiftsData.length).toBe(6);
		const idCol = SHIFTS_HEADERS.indexOf('ID');
		const locCol = SHIFTS_HEADERS.indexOf('Location');
		const wardCol = SHIFTS_HEADERS.indexOf('Ward');
		for (let r = 2; r < env.shiftsData.length; r++) {
			expect(env.shiftsData[r][locCol]).toBe('Oak Library');
			expect(String(env.shiftsData[r][idCol])).toMatch(/^[A-Za-z0-9_-]{12}$/);
			expect(env.shiftsData[r][wardCol]).toBe(''); // formula cell never overwritten with literal value
			expect(shiftsFormulas[r][wardCol]).toContain('XLOOKUP'); // Ward formula preserved / copied
		}

		// Display Shifts (in Shifts tab) unticked and note written
		expect(env.placesSheet.getRange(2, fillCol).getValue()).toBe(false);
		expect(env.placesSheet.getRange(2, fillCol).getNote()).toContain('Displayed 10am–12pm, 2 spots each');

		// Shifts sort guard stays clear after Spot Builder additions
		const afterFp = env.ctx.emailsShiftsFingerprint(env.shiftsData);
		expect(env.ctx.emailsCheckShiftsSort(beforeFp, afterFp).hold).toBe(false);

		// App workbook reader accepts the new columns and ignores unknown headers cleanly
		const toSerialWb = (rows: unknown[][]) =>
			rows.map((row, ri) =>
				ri === 0
					? row
					: row.map((v) =>
							v instanceof Date
								? Math.floor(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()) / 86400000) + 25569
								: typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
									? Math.floor(Date.parse(`${v}T00:00:00Z`) / 86400000) + 25569
									: v
						)
			);
		const baseWb = makeWorkbook();
		baseWb.Places = toSerialWb(placesData) as typeof baseWb.Places;
		baseWb.Shifts = toSerialWb(shiftsData) as typeof baseWb.Shifts;
		delete baseWb.Locations;
		delete baseWb.Events;
		const appParsed = readWorkbook(baseWb);
		expect(appParsed.ok).toBe(true);
		if (appParsed.ok) {
			expect(appParsed.counts['Places']).toEqual({ rowsIn: 2, placed: 2, problems: 0 });
			expect(appParsed.counts['Shifts'].rowsIn).toBe(5);
			expect(appParsed.shifts.length).toBeGreaterThanOrEqual(2);
			expect(appParsed.problems.filter((p) => p.tab === 'Places')).toEqual([]);
		}

		// Logs never include place names, volunteer names, or cell notes
		const joinedLogs = env.logs.join('\n');
		expect(joinedLogs).not.toContain('Oak Library');
		expect(joinedLogs).not.toContain('Taylor Kim');
		expect(joinedLogs).not.toContain('Displayed 10am');
	});

	test('rows the shift builder adds say Automatic when Shifts has the column, and other rows are untouched (2026-12-21)', () => {
		const at = SHIFTS_HEADERS.indexOf('Location') + 1;
		const put = (row: unknown[], v: unknown) => [...row.slice(0, at), v, ...row.slice(at)];
		const place = ['Oak Library', 'Location', 'Active', 'Ward 2', 'NW', '100 Oak St', 'Mon', '', '10am', '12pm', '10am–12pm', 2, true, '', true, '1', 0, 'Oak Library'];
		const typed = ['2026-12-20', '9am', '11am', '9am–11am', 'Cedar Cafe', 'Ward 3', '1 of 1', 'Taylor Kim', 'Confirmed with sheets', '', '', '', '', '', 'BookedRow001', '', ''];
		const env = makeFakeSheetEnv({
			placesData: [PLACES_HEADERS, place],
			placesNotes: ['', ''],
			shiftsData: [put(SHIFTS_HEADERS, 'Automatic or Manual'), put(typed, 'Manual')]
		});
		env.ctx.onEditWelcome({
			range: env.placesSheet.getRange(2, PLACES_HEADERS.indexOf('Display Shifts (in Shifts tab)') + 1, 1, 1),
			value: 'TRUE'
		});
		expect(env.shiftsData.slice(1).map((r) => r[at])).toEqual(['Manual', 'Automatic', 'Automatic', 'Automatic', 'Automatic']);
	});

	test.each(['Pinned Priority', 'Priority shift', 'Prioritize just this shift', 'Priority'])('rows the shift builder adds start unticked under %s, even over a leftover tick, and existing ticks stay (2026-12-22)', (heading) => {
		const at = SHIFTS_HEADERS.indexOf('Location') + 1;
		const put = (row: unknown[], v: unknown) => [...row.slice(0, at), v, ...row.slice(at)];
		const place = ['Oak Library', 'Location', 'Active', 'Ward 2', 'NW', '100 Oak St', 'Mon', '', '10am', '12pm', '10am–12pm', 2, true, '', true, '1', 0, 'Oak Library'];
		const typed = ['2026-12-20', '9am', '11am', '9am–11am', 'Cedar Cafe', 'Ward 3', '1 of 1', 'Taylor Kim', 'Confirmed with sheets', '', '', '', '', '', 'BookedRow001', '', ''];
		const env = makeFakeSheetEnv({
			placesData: [PLACES_HEADERS, place],
			placesNotes: ['', ''],
			shiftsData: [put(SHIFTS_HEADERS, heading), put(typed, true), put(SHIFTS_HEADERS.map(() => ''), true)]
		});
		env.ctx.onEditWelcome({
			range: env.placesSheet.getRange(2, PLACES_HEADERS.indexOf('Display Shifts (in Shifts tab)') + 1, 1, 1),
			value: 'TRUE'
		});
		expect(env.shiftsData.slice(1).map((r) => r[at])).toEqual([true, false, false, false, false]);
	});

	test.each(['Priority location', 'Place is a priority'])('the formula column %s is found, so new rows get its formula (2026-12-27)', (heading) => {
		const env = makeFakeSheetEnv({ placesData: [PLACES_HEADERS], placesNotes: [''], shiftsData: [[...SHIFTS_HEADERS, heading]] });
		const grid = (env.ctx as unknown as { spotsReadShiftsGrid_(s: unknown): { ok: boolean; cols: Record<string, number> } }).spotsReadShiftsGrid_(env.shiftsSheet);
		expect(grid.ok).toBe(true);
		expect(grid.cols.placePriority).toBe(SHIFTS_HEADERS.length);
	});

	test('refreshAllPlaces previews every ready non-Done row, touches nothing on Cancel, updates on OK', () => {
		const placesData = [
			PLACES_HEADERS,
			['Oak Library', 'Location', 'Active', 'Ward 2', 'NW', '', 'Mon', '', '10am', '12pm', '', 1, false, '', true, '', 0, 'Oak Library'],
			['Done Spot', 'Location', 'Done', 'Ward 1', 'NW', '', 'Mon', '', '10am', '12pm', '', 1, false, '', true, '', 0, 'Done Spot'],
			['Never Ticked', 'Location', 'Active', 'Ward 4', 'NW', '', 'Tue', '', '10am', '12pm', '', 1, false, '', true, '', 0, 'Never Ticked']
		];
		const notes = [
			'',
			'Filled 10am–12pm, 1 spot each, Dec 19 to Dec 22. Added 1, removed 0. Dec 17, 1:00pm',
			'Filled 10am–12pm, 1 spot each, Dec 19 to Dec 22. Added 1, removed 0. Dec 17, 1:00pm',
			''
		];

		// Cancel leaves Shifts untouched
		const cancelEnv = makeFakeSheetEnv({
			placesData: placesData.map((r) => [...r]),
			placesNotes: [...notes],
			shiftsData: [SHIFTS_HEADERS],
			alertChoice: 'CANCEL'
		});
		cancelEnv.ctx.refreshAllPlaces();
		expect(cancelEnv.alerts.length).toBe(1);
		expect(cancelEnv.alerts[0].body).toContain('Oak Library');
		expect(cancelEnv.alerts[0].body).not.toContain('Done Spot');
		expect(cancelEnv.alerts[0].body).toContain('Never Ticked');
		expect(cancelEnv.alerts[0].body).not.toContain('no longer on Places');
		expect(cancelEnv.toasts).toEqual([]);
		expect(cancelEnv.shiftsData.length).toBe(1);

		// OK runs and adds shifts through Jan 1 (Dec 28 is after remembered Dec 22!)
		const okEnv = makeFakeSheetEnv({
			placesData: placesData.map((r) => [...r]),
			placesNotes: [...notes],
			shiftsData: [SHIFTS_HEADERS],
			alertChoice: 'OK'
		});
		okEnv.ctx.refreshAllPlaces();
		expect(okEnv.alerts.length).toBe(2);
		expect(okEnv.alerts[1].body).toContain('Refreshed 2 of 2 Places rows.');
		expect(okEnv.toasts).toEqual([
			'Displaying shifts for the next two weeks. This can take a minute.',
			'Done.'
		]);
		// Oak Library: Mon Dec 28 only (Dec 21 <= Dec 22 treated as deleted). Never Ticked: Tue Dec 22 and 29.
		expect(okEnv.shiftsData.length).toBe(4);

		// A second run adds nothing
		okEnv.ctx.refreshAllPlaces();
		expect(okEnv.alerts[3].body).toContain('Added 0, removed 0.');
		expect(okEnv.shiftsData.length).toBe(4);
	});

	test('refreshAllPlaces warns before OK when a renamed place left shifts under its old name', () => {
		const oldShift: unknown[] = new Array(SHIFTS_HEADERS.length).fill('');
		oldShift[0] = '2026-12-22';
		oldShift[1] = '10am';
		oldShift[2] = '12pm';
		oldShift[4] = 'Oak Lib';
		const env = makeFakeSheetEnv({
			placesData: [
				PLACES_HEADERS,
				['Oak Library', 'Location', 'Active', 'Ward 2', 'NW', '', 'Tue', '', '10am', '12pm', '', 1, false, '', true, '', 0, 'Oak Library']
			],
			placesNotes: ['', ''],
			shiftsData: [SHIFTS_HEADERS, oldShift],
			alertChoice: 'CANCEL'
		});
		env.ctx.refreshAllPlaces();
		expect(env.alerts.length).toBe(1);
		expect(env.alerts[0].body).toContain('- Oak Lib (1 shift)');
		expect(env.alerts[0].body).toContain('press Cancel');
		expect(env.shiftsData.length).toBe(2);
		expect(env.logs.join('\n')).not.toContain('Oak Lib');
	});

	test('rolls back appended rows, unticks Display Shifts (in Shifts tab), and writes error kind note if Shifts write throws', () => {
		const placesData = [
			PLACES_HEADERS,
			[
				'Oak Library',
				'Location',
				'Active',
				'Ward 2',
				'NW',
				'',
				'Mon',
				'',
				'10am',
				'12pm',
				'10am–12pm',
				2,
				true,
				'',
				true,
				'',
				0,
				'Oak Library'
			]
		];
		const validationErr = new Error('The data entered in cell E3 violates validation for SecretPlaceName');
		validationErr.name = 'Exception';
		const env = makeFakeSheetEnv({
			placesData,
			placesNotes: ['', ''],
			shiftsData: [SHIFTS_HEADERS],
			throwOnShiftsSetValues: validationErr
		});
		const fillCol = PLACES_HEADERS.indexOf('Display Shifts (in Shifts tab)') + 1;
		env.ctx.onEditWelcome({
			range: env.placesSheet.getRange(2, fillCol, 1, 1),
			value: 'TRUE'
		});
		// Newly expanded rows beyond initial maxRows=1 are removed cleanly
		expect(env.shiftsData.length).toBe(1);
		expect(env.placesSheet.getRange(2, fillCol).getValue()).toBe(false);
		expect(env.placesSheet.getRange(2, fillCol).getNote()).toBe('Not displayed: Exception.');
		expect(env.toasts).toEqual([
			'Displaying shifts for the next two weeks. This can take about half a minute.',
			"Didn't work. Tick the box again."
		]);
		expect(env.logs.join('\n')).not.toContain('SecretPlaceName');
		expect(env.logs.join('\n')).not.toContain('Oak Library');
		expect(env.wasLockReleased()).toBe(true);
	});

	test('rolls back pre-allocated rows on Shifts when flush() throws after partial write', () => {
		const placesData = [
			PLACES_HEADERS,
			[
				'Oak Library',
				'Location',
				'Active',
				'Ward 2',
				'NW',
				'',
				'Mon',
				'',
				'3pm',
				'6pm',
				'3pm–6pm',
				2,
				true,
				'',
				true,
				'',
				0,
				'Oak Library'
			]
		];
		// Pre-allocated blank Shifts rows (like rows 2..718 in Workbook) where flush() throws after partial setValues
		const emptyRow = () => new Array(SHIFTS_HEADERS.length).fill('');
		const preAllocatedShifts = [SHIFTS_HEADERS, emptyRow(), emptyRow(), emptyRow(), emptyRow(), emptyRow(), emptyRow(), emptyRow(), emptyRow()];
		const dvErr = new Error('Pick the start time. SecretVal');
		dvErr.name = 'Exception';
		const env = makeFakeSheetEnv({
			placesData,
			placesNotes: ['', ''],
			shiftsData: preAllocatedShifts,
			throwOnSecondFlush: dvErr
		});
		const fillCol = PLACES_HEADERS.indexOf('Display Shifts (in Shifts tab)') + 1;
		env.ctx.onEditWelcome({
			range: env.placesSheet.getRange(2, fillCol, 1, 1),
			value: 'TRUE'
		});
		// Every pre-allocated Shifts row was cleared cleanly back to blank (0 partial rows)
		for (let r = 1; r < env.shiftsData.length; r++) {
			expect(env.shiftsData[r].every((v) => v === '')).toBe(true);
		}
		expect(env.placesSheet.getRange(2, fillCol).getValue()).toBe(false);
		expect(env.placesSheet.getRange(2, fillCol).getNote()).toBe('Not displayed: Exception.');
		expect(env.logs.join('\n')).not.toContain('SecretVal');
	});

	test('refuses Places row not in Place list for Shifts when Info is in Order is off', () => {
		const placesData = [
			PLACES_HEADERS,
			[
				'Off Place',
				'Location',
				'Active',
				'Ward 2',
				'NW',
				'',
				'Mon',
				'',
				'10am',
				'12pm',
				'10am–12pm',
				2,
				true,
				'',
				false,
				'',
				0,
				''
			]
		];
		const env = makeFakeSheetEnv({
			placesData,
			placesNotes: ['', ''],
			shiftsData: [SHIFTS_HEADERS]
		});
		const fillCol = PLACES_HEADERS.indexOf('Display Shifts (in Shifts tab)') + 1;
		env.ctx.onEditWelcome({
			range: env.placesSheet.getRange(2, fillCol, 1, 1),
			value: 'TRUE'
		});
		expect(env.shiftsData.length).toBe(1);
		expect(env.placesSheet.getRange(2, fillCol).getValue()).toBe(false);
		expect(env.placesSheet.getRange(2, fillCol).getNote()).toBe('Not displayed: Info is in Order is off.');
		expect(env.toasts).toEqual([
			'Displaying shifts for the next two weeks. This can take about half a minute.',
			'Not displayed. Hover over the box to see why.'
		]);
	});

	test('leaves Display Shifts (in Shifts tab) ticked with no note when LockService is busy', () => {
		const placesData = [
			PLACES_HEADERS,
			['Oak Library', 'Location', 'Active', 'Ward 2', 'NW', '', 'Mon', '', '10am', '12pm', '', 1, true]
		];
		const env = makeFakeSheetEnv({
			placesData,
			placesNotes: ['', ''],
			shiftsData: [SHIFTS_HEADERS],
			lockBusy: true
		});
		const fillCol = PLACES_HEADERS.indexOf('Display Shifts (in Shifts tab)') + 1;
		env.ctx.onEditWelcome({
			range: env.placesSheet.getRange(2, fillCol, 1, 1),
			value: 'TRUE'
		});
		expect(env.shiftsData.length).toBe(1);
		expect(env.placesSheet.getRange(2, fillCol).getValue()).toBe(true);
		expect(env.placesSheet.getRange(2, fillCol).getNote()).toBe('');
		expect(env.toasts).toEqual([
			'Displaying shifts for the next two weeks. This can take about half a minute.',
			'Still working. This will finish within 5 minutes.'
		]);
		expect(env.logs.some((l) => /^timing spotsFillShiftsEdit lock=\d+ run=0 total=\d+ rows=0$/.test(l))).toBe(true);
		expect(env.logs.join('\n')).not.toContain('Oak Library');
	});

	test('a tick shows Displaying shifts at once, then Done, and keeps the fill memory in the note', () => {
		const placesData = [
			PLACES_HEADERS,
			['Oak Library', 'Location', 'Active', 'Ward 2', 'NW', '100 Oak St', 'Mon', '', '10am', '12pm', '10am–12pm', 1, true, '', true, '1', 0, 'Oak Library']
		];
		const env = makeFakeSheetEnv({
			placesData,
			placesNotes: ['', ''],
			shiftsData: [SHIFTS_HEADERS]
		});
		const fillCol = PLACES_HEADERS.indexOf('Display Shifts (in Shifts tab)') + 1;
		env.ctx.onEditWelcome({
			range: env.placesSheet.getRange(2, fillCol, 1, 1),
			value: 'TRUE'
		});
		expect(env.toasts).toEqual([
			'Displaying shifts for the next two weeks. This can take about half a minute.',
			'Done. Hover over the box to see what changed.'
		]);
		expect(env.placesSheet.getRange(2, fillCol).getNote()).toContain('Displayed');
		expect(env.placesSheet.getRange(2, fillCol).getNote()).not.toContain('Displaying');
	});

	test('unticking Display Shifts (in Shifts tab) shows no toast', () => {
		const placesData = [
			PLACES_HEADERS,
			['Oak Library', 'Location', 'Active', 'Ward 2', 'NW', '', 'Mon', '', '10am', '12pm', '', 1, false]
		];
		const env = makeFakeSheetEnv({
			placesData,
			placesNotes: ['', ''],
			shiftsData: [SHIFTS_HEADERS]
		});
		const fillCol = PLACES_HEADERS.indexOf('Display Shifts (in Shifts tab)') + 1;
		env.ctx.onEditWelcome({
			range: env.placesSheet.getRange(2, fillCol, 1, 1),
			value: 'FALSE'
		});
		expect(env.toasts).toEqual([]);
	});

	test('onEditWelcome ticking the old Create Shifts header with Ready for Shifts still fills shifts (2026-12-20)', () => {
		const oldHeaders = PLACES_HEADERS.map((h) =>
			h === 'Display Shifts (in Shifts tab)' ? 'Create Shifts' : h === 'Info is in Order' ? 'Ready for Shifts' : h
		);
		const placesData = [
			oldHeaders,
			[
				'Oak Library',
				'Location',
				'Active',
				'Ward 2',
				'NW',
				'100 Oak St',
				'Mon',
				'',
				'10am',
				'12pm',
				'10am–12pm',
				1,
				true,
				'',
				true,
				'',
				0,
				'Oak Library'
			]
		];
		const env = makeFakeSheetEnv({
			placesData,
			placesNotes: ['', ''],
			shiftsData: [SHIFTS_HEADERS]
		});
		const fillCol = oldHeaders.indexOf('Create Shifts') + 1;
		env.ctx.onEditWelcome({
			range: env.placesSheet.getRange(2, fillCol, 1, 1),
			value: 'TRUE'
		});
		expect(env.shiftsData.length).toBe(3); // header + Mon Dec 21 & Mon Dec 28
		expect(env.placesSheet.getRange(2, fillCol).getValue()).toBe(false);
		expect(env.placesSheet.getRange(2, fillCol).getNote()).toContain('Displayed 10am–12pm, 1 spot each');
		expect(env.logs.some((l) => /^timing spotsFillShiftsEdit lock=\d+ run=\d+ total=\d+ rows=1$/.test(l))).toBe(true);
	});

	test('spotsSweepTicked_ processes several ticked rows in one batch and writes Shifts displayed through in one setValues', () => {
		const headersWithThrough = [
			...PLACES_HEADERS.slice(0, 13),
			'Shifts displayed through',
			...PLACES_HEADERS.slice(13)
		];
		const throughCol = headersWithThrough.indexOf('Shifts displayed through') + 1;
		const fillCol = headersWithThrough.indexOf('Display Shifts (in Shifts tab)') + 1;
		const placesData = [
			headersWithThrough,
			[
				'TEST Market',
				'Location',
				'Active',
				'Ward 2',
				'NW',
				'100 Test St',
				'Mon',
				'',
				'10am',
				'12pm',
				'10am–12pm',
				1,
				true,
				'',
				'',
				true,
				'',
				0,
				'TEST Market'
			],
			[
				'TEST Refused',
				'Location',
				'Active',
				'Ward 3',
				'NW',
				'200 Test St',
				'Tue',
				'',
				'9am',
				'11am',
				'9am–11am',
				1,
				true,
				'Prior Text',
				'',
				false,
				'',
				0,
				''
			],
			[
				'TEST Unticked',
				'Location',
				'Active',
				'Ward 4',
				'NW',
				'300 Test St',
				'Wed',
				'',
				'9am',
				'11am',
				'9am–11am',
				1,
				false,
				'Keep Me',
				'',
				true,
				'',
				0,
				'TEST Unticked'
			],
			[
				'TEST Fair',
				'Event',
				'Active',
				'Ward 5',
				'NE',
				'400 Test St',
				'',
				'2026-12-27',
				'1pm',
				'3pm',
				'1pm–3pm',
				2,
				true,
				'',
				'',
				true,
				'',
				0,
				'TEST Fair'
			]
		];
		const env = makeFakeSheetEnv({
			placesData,
			placesNotes: ['', '', '', '', ''],
			shiftsData: [SHIFTS_HEADERS]
		});

		const count = env.ctx.spotsSweepTicked_();
		expect(count).toBe(3);

		// Mon Dec 21 & Mon Dec 28 (2 rows) + Sun Dec 27 * 2 spots (2 rows) = 4 rows added in one batch
		expect(env.shiftsSetValuesCalls).toEqual([
			{ row: 2, col: 1, rows: 4, cols: SHIFTS_HEADERS.length }
		]);
		expect(env.shiftsData.length).toBe(5);

		// All three ticked rows unticked; unticked row untouched
		expect(env.placesSheet.getRange(2, fillCol).getValue()).toBe(false);
		expect(env.placesSheet.getRange(3, fillCol).getValue()).toBe(false);
		expect(env.placesSheet.getRange(4, fillCol).getValue()).toBe(false);
		expect(env.placesSheet.getRange(5, fillCol).getValue()).toBe(false);
		expect(env.placesSheet.getRange(2, fillCol).getNote()).toContain('Displayed 10am–12pm');
		expect(env.placesSheet.getRange(3, fillCol).getNote()).toBe('Not displayed: Info is in Order is off.');
		expect(env.placesSheet.getRange(4, fillCol).getNote()).toBe('');
		expect(env.placesSheet.getRange(5, fillCol).getNote()).toContain('Displayed 1pm–3pm');

		// Shifts displayed through written in ONE batched setValues with '@' format; a refused row says why, an unticked row is kept as-is
		expect(env.placesSetValuesCalls).toEqual([{ row: 2, col: throughCol, rows: 4, cols: 1 }]);
		expect(env.placesNumberFormats[`2:${throughCol}`]).toBe('@');
		expect(env.placesNumberFormats[`5:${throughCol}`]).toBe('@');
		expect(env.placesSheet.getRange(2, throughCol).getValue()).toBe('Fri, Jan 1');
		expect(env.placesSheet.getRange(3, throughCol).getValue()).toBe('Not displayed: Info is in Order is off.');
		expect(env.placesSheet.getRange(4, throughCol).getValue()).toBe('Keep Me');
		expect(env.placesSheet.getRange(5, throughCol).getValue()).toBe('Sun, Dec 27');

		// No cell values, names, or notes in logs
		const joined = env.logs.join('\n');
		expect(joined).toContain('spotsSweepTicked: tab=Places rows=2,3,5 added=4 removed=0');
		expect(joined).not.toContain('TEST Market');
		expect(joined).not.toContain('TEST Refused');
		expect(joined).not.toContain('TEST Fair');
		expect(joined).not.toContain('Prior Text');
	});

	test('spotsSweepTicked_ does nothing and reads only the header and checkbox column when nothing is ticked', () => {
		const placesData = [
			PLACES_HEADERS,
			['TEST Market', 'Location', 'Active', 'Ward 2', 'NW', '', 'Mon', '', '10am', '12pm', '', 1, false, '', true, '', 0, 'TEST Market'],
			['TEST Plaza', 'Location', 'Active', 'Ward 3', 'NW', '', 'Tue', '', '9am', '11am', '', 1, false, '', true, '', 0, 'TEST Plaza']
		];
		const env = makeFakeSheetEnv({
			placesData,
			placesNotes: ['', '', ''],
			shiftsData: [SHIFTS_HEADERS]
		});
		const fillCol = PLACES_HEADERS.indexOf('Display Shifts (in Shifts tab)') + 1;

		expect(env.ctx.spotsSweepTicked_()).toBe(0);
		expect(env.placesGetRangeCalls).toEqual([
			{ row: 1, col: 1, rows: 1, cols: PLACES_HEADERS.length },
			{ row: 2, col: fillCol, rows: 2, cols: 1 }
		]);
		expect(env.shiftsGetRangeCalls).toEqual([]);
		expect(env.shiftsData.length).toBe(1);
	});

	test('spotsSweepTicked_ catches thrown write errors, unticks rows with error kind note, and never throws', () => {
		const headersWithThrough = [
			...PLACES_HEADERS.slice(0, 13),
			'Shifts displayed through',
			...PLACES_HEADERS.slice(13)
		];
		const fillCol = headersWithThrough.indexOf('Display Shifts (in Shifts tab)') + 1;
		const throughCol = headersWithThrough.indexOf('Shifts displayed through') + 1;
		const err = new Error('SensitivePlaceError');
		err.name = 'Exception';
		const env = makeFakeSheetEnv({
			placesData: [
				headersWithThrough,
				['TEST Market', 'Location', 'Active', 'Ward 2', 'NW', '', 'Mon', '', '10am', '12pm', '', 1, true, 'Keep Old', '', true, '', 0, 'TEST Market']
			],
			placesNotes: ['', ''],
			shiftsData: [SHIFTS_HEADERS],
			throwOnShiftsSetValues: err
		});
		expect(() => env.ctx.spotsSweepTicked_()).not.toThrow();
		expect(env.placesSheet.getRange(2, fillCol).getValue()).toBe(false);
		expect(env.placesSheet.getRange(2, fillCol).getNote()).toBe('Not displayed: Exception.');
		expect(env.placesSheet.getRange(2, throughCol).getValue()).toBe("Didn't work. Tick the box again.");
		expect(env.logs.join('\n')).toContain('spotsSweepTicked error: tab=Places rows=2 kind=Exception');
		expect(env.logs.join('\n')).not.toContain('SensitivePlaceError');
		expect(env.logs.join('\n')).not.toContain('TEST Market');
	});

	test('spotsFillShiftsEdit_ logs header-missing and cell-not-ticked early exits with row/col only, and stays silent for other columns', () => {
		// 1. Missing Display Shifts header
		const noFillHeaders = PLACES_HEADERS.filter((h) => h !== 'Display Shifts (in Shifts tab)');
		const envMissing = makeFakeSheetEnv({
			placesData: [noFillHeaders, ['TEST Secret Name', 'Location', 'Active', 'Ward 2', 'NW', '', 'Mon', '', '10am', '12pm', '', 1, 'NoteVal', true, '', 0, 'TEST Secret Name']],
			placesNotes: ['', ''],
			shiftsData: [SHIFTS_HEADERS]
		});
		const handledMissing = envMissing.ctx.spotsFillShiftsEdit_({
			range: envMissing.placesSheet.getRange(2, 3, 1, 1),
			value: 'SecretCellVal'
		});
		expect(handledMissing).toBe(false);
		expect(envMissing.logs).toEqual(['spotsFillShiftsEdit: Display Shifts header not found on Places (row=2 col=3)']);
		expect(envMissing.logs.join('\n')).not.toContain('TEST Secret Name');
		expect(envMissing.logs.join('\n')).not.toContain('SecretCellVal');
		expect(envMissing.toasts).toEqual([]);

		// 2. Cell in Display Shifts column reads as not ticked
		const envUnticked = makeFakeSheetEnv({
			placesData: [
				PLACES_HEADERS,
				['TEST Secret Name', 'Location', 'Active', 'Ward 2', 'NW', '', 'Mon', '', '10am', '12pm', '', 1, false, 'NoteVal', true, '', 0, 'TEST Secret Name']
			],
			placesNotes: ['', ''],
			shiftsData: [SHIFTS_HEADERS]
		});
		const fillCol = PLACES_HEADERS.indexOf('Display Shifts (in Shifts tab)') + 1;
		const handledUnticked = envUnticked.ctx.spotsFillShiftsEdit_({
			range: envUnticked.placesSheet.getRange(2, fillCol, 1, 1),
			value: 'FALSE'
		});
		expect(handledUnticked).toBe(false);
		expect(envUnticked.logs).toEqual([`spotsFillShiftsEdit: cell not ticked on Places (row=2 col=${fillCol})`]);
		expect(envUnticked.logs.join('\n')).not.toContain('FALSE');
		expect(envUnticked.logs.join('\n')).not.toContain('TEST Secret Name');

		// 3. Edit on another Places column logs nothing
		const notesCol = PLACES_HEADERS.indexOf('Notes') + 1;
		envUnticked.logs.length = 0;
		const handledOther = envUnticked.ctx.spotsFillShiftsEdit_({
			range: envUnticked.placesSheet.getRange(2, notesCol, 1, 1),
			value: 'Edited notes'
		});
		expect(handledOther).toBe(false);
		expect(envUnticked.logs).toEqual([]);
	});

	test('Shifts displayed through writes plain text Sun, Jan 3 style on success, says why on refusal and keeps an earlier date, and works when column is absent', () => {
		expect(core.spotsFormatDisplayThrough('2027-01-03')).toBe('Sun, Jan 3');
		expect(core.spotsFormatDisplayThrough('2027-01-01')).toBe('Fri, Jan 1');
		expect(core.spotsFormatDisplayThrough('2026-12-27')).toBe('Sun, Dec 27');

		const headersWithThrough = [
			...PLACES_HEADERS.slice(0, 13),
			'Shifts displayed through',
			...PLACES_HEADERS.slice(13)
		];
		const fillCol = headersWithThrough.indexOf('Display Shifts (in Shifts tab)') + 1;
		const throughCol = headersWithThrough.indexOf('Shifts displayed through') + 1;

		// Success writes plain text with '@' format
		const envOk = makeFakeSheetEnv({
			placesData: [
				headersWithThrough,
				['TEST Market', 'Location', 'Active', 'Ward 2', 'NW', '', 'Mon', '', '10am', '12pm', '', 1, true, '', '', true, '', 0, 'TEST Market']
			],
			placesNotes: ['', ''],
			shiftsData: [SHIFTS_HEADERS]
		});
		envOk.ctx.onEditWelcome({ range: envOk.placesSheet.getRange(2, fillCol, 1, 1), value: 'TRUE' });
		expect(envOk.placesSheet.getRange(2, throughCol).getValue()).toBe('Fri, Jan 1');
		expect(envOk.placesNumberFormats[`2:${throughCol}`]).toBe('@');

		// Refusal keeps the earlier date and says why after it
		const envRefused = makeFakeSheetEnv({
			placesData: [
				headersWithThrough,
				['TEST Market', 'Location', 'Active', 'Ward 2', 'NW', '', 'Mon', '', '10am', '12pm', '', 1, true, 'Thu, Dec 24', '', false, '', 0, '']
			],
			placesNotes: ['', ''],
			shiftsData: [SHIFTS_HEADERS]
		});
		envRefused.ctx.onEditWelcome({ range: envRefused.placesSheet.getRange(2, fillCol, 1, 1), value: 'TRUE' });
		expect(envRefused.placesSheet.getRange(2, throughCol).getValue()).toBe(
			'Thu, Dec 24. Last tick not displayed: Info is in Order is off.'
		);

		// The words for a tick that displayed nothing (2026-12-20): an earlier date stays in front.
		expect(core.spotsThroughFailureText('', '')).toBe("Didn't work. Tick the box again.");
		expect(core.spotsThroughFailureText('Sun, Jan 3', '')).toBe("Sun, Jan 3. Last tick didn't work, tick again.");
		expect(core.spotsThroughFailureText('', 'Not displayed: Info is in Order is off.\nKept booked: x')).toBe(
			'Not displayed: Info is in Order is off.'
		);
		expect(core.spotsThroughFailureText("Sun, Jan 3. Last tick didn't work, tick again.", 'Not displayed: Status is Done.')).toBe(
			'Sun, Jan 3. Last tick not displayed: Status is Done.'
		);
		expect(core.spotsThroughFailureText("Didn't work. Tick the box again.", '')).toBe("Didn't work. Tick the box again.");

		// Absent Shifts displayed through column does not fail
		const envAbsent = makeFakeSheetEnv({
			placesData: [
				PLACES_HEADERS,
				['TEST Market', 'Location', 'Active', 'Ward 2', 'NW', '', 'Mon', '', '10am', '12pm', '', 1, true, '', true, '', 0, 'TEST Market']
			],
			placesNotes: ['', ''],
			shiftsData: [SHIFTS_HEADERS]
		});
		const absentFillCol = PLACES_HEADERS.indexOf('Display Shifts (in Shifts tab)') + 1;
		envAbsent.ctx.onEditWelcome({ range: envAbsent.placesSheet.getRange(2, absentFillCol, 1, 1), value: 'TRUE' });
		expect(envAbsent.placesSheet.getRange(2, absentFillCol).getNote()).toContain('Displayed 10am–12pm');
		expect(envAbsent.placesSetValuesCalls).toEqual([]);
	});

	function makeShiftGridRow(overrides: {
		date: unknown;
		start: string;
		end: string;
		location: string;
		volunteer?: string;
		status?: string;
		id?: string;
	}): unknown[] {
		const row: unknown[] = new Array(SHIFTS_HEADERS.length).fill('');
		row[SHIFTS_HEADERS.indexOf('Date')] = overrides.date;
		row[SHIFTS_HEADERS.indexOf('Start')] = overrides.start;
		row[SHIFTS_HEADERS.indexOf('End')] = overrides.end;
		row[SHIFTS_HEADERS.indexOf('Location')] = overrides.location;
		row[SHIFTS_HEADERS.indexOf('Volunteer')] = overrides.volunteer ?? '';
		row[SHIFTS_HEADERS.indexOf('Status')] = overrides.status ?? '';
		row[SHIFTS_HEADERS.indexOf('ID')] = overrides.id ?? '';
		return row;
	}

	function makeUndoOakPlaceRow(): unknown[] {
		return [
			'Oak Library',
			'Location',
			'Active',
			'Ward 2',
			'NW',
			'100 Oak St',
			'Mon',
			'',
			'10am',
			'12pm',
			'10am–12pm',
			0,
			true,
			'',
			true,
			'',
			0,
			'Oak Library'
		];
	}

	test('row planned for removal gets a Volunteer during the run: row stays and totalRemoved drops by one', () => {
		const volCol = SHIFTS_HEADERS.indexOf('Volunteer');
		const idCol = SHIFTS_HEADERS.indexOf('ID');
		const fillCol = PLACES_HEADERS.indexOf('Display Shifts (in Shifts tab)') + 1;
		const shiftsData = [
			SHIFTS_HEADERS,
			makeShiftGridRow({ date: '2026-12-21', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift001' }),
			makeShiftGridRow({ date: '2026-12-28', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift002' }),
			makeShiftGridRow({
				date: '2026-12-20',
				start: '9am',
				end: '11am',
				location: 'Cedar Cafe',
				volunteer: 'Taylor Kim',
				status: 'Confirmed with sheets',
				id: 'BookedRow001'
			})
		];
		const env = makeFakeSheetEnv({
			placesData: [PLACES_HEADERS, makeUndoOakPlaceRow()],
			placesNotes: ['', ''],
			shiftsData,
			onGetFrozenRows: () => {
				// Someone books row 2 while Display Shifts is planning
				shiftsData[1][volCol] = 'Jordan Lee';
			}
		});

		const result = env.ctx.spotsRunPlaceRows_(env.placesSheet.getParent(), [2]);
		expect(result.totalRemoved).toBe(1);
		expect(env.shiftsData.slice(1).map((r) => r[idCol])).toEqual(['OpenShift001', 'BookedRow001']);
		expect(env.shiftsData[1][volCol]).toBe('Jordan Lee');
		// Planner note text stays as the planner wrote it
		expect(env.placesSheet.getRange(2, fillCol).getNote()).toContain('Removed 2.');
		expect(env.logs).toContain('spotsRunPlaceRows: left 1 Shifts row that changed during the run.');
		expect(env.logs.join('\n')).not.toContain('Jordan Lee');
		expect(env.logs.join('\n')).not.toContain('Oak Library');
		expect(env.logs.join('\n')).not.toContain('OpenShift001');
	});

	test('row planned for removal gets only a Status during the run: row stays', () => {
		const statusCol = SHIFTS_HEADERS.indexOf('Status');
		const idCol = SHIFTS_HEADERS.indexOf('ID');
		const shiftsData = [
			SHIFTS_HEADERS,
			makeShiftGridRow({ date: '2026-12-21', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift001' }),
			makeShiftGridRow({ date: '2026-12-28', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift002' }),
			makeShiftGridRow({
				date: '2026-12-20',
				start: '9am',
				end: '11am',
				location: 'Cedar Cafe',
				volunteer: 'Taylor Kim',
				status: 'Confirmed with sheets',
				id: 'BookedRow001'
			})
		];
		const env = makeFakeSheetEnv({
			placesData: [PLACES_HEADERS, makeUndoOakPlaceRow()],
			placesNotes: ['', ''],
			shiftsData,
			onGetFrozenRows: () => {
				shiftsData[1][statusCol] = 'Tentative';
			}
		});

		const result = env.ctx.spotsRunPlaceRows_(env.placesSheet.getParent(), [2]);
		expect(result.totalRemoved).toBe(1);
		expect(env.shiftsData.slice(1).map((r) => r[idCol])).toEqual(['OpenShift001', 'BookedRow001']);
		expect(env.shiftsData[1][statusCol]).toBe('Tentative');
		expect(env.logs).toContain('spotsRunPlaceRows: left 1 Shifts row that changed during the run.');
		expect(env.logs.join('\n')).not.toContain('Tentative');
	});

	test('Shifts is sorted during the run: every booked row stays and only planned open rows are deleted', () => {
		const idCol = SHIFTS_HEADERS.indexOf('ID');
		const shiftsData = [
			SHIFTS_HEADERS,
			makeShiftGridRow({ date: '2026-12-21', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift001' }),
			makeShiftGridRow({
				date: '2026-12-20',
				start: '9am',
				end: '11am',
				location: 'Cedar Cafe',
				volunteer: 'Taylor Kim',
				status: 'Confirmed with sheets',
				id: 'BookedRow001'
			}),
			makeShiftGridRow({ date: '2026-12-28', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift002' }),
			makeShiftGridRow({
				date: '2026-12-21',
				start: '10am',
				end: '12pm',
				location: 'Oak Library',
				volunteer: 'Morgan Wu',
				status: 'Confirmed with sheets',
				id: 'BookedRow002'
			})
		];
		const env = makeFakeSheetEnv({
			placesData: [PLACES_HEADERS, makeUndoOakPlaceRow()],
			placesNotes: ['', ''],
			shiftsData,
			onGetFrozenRows: () => {
				// Reverse data rows so booked rows now occupy old planned row numbers 2 and 4
				const dataRows = shiftsData.slice(1).reverse();
				shiftsData.splice(1, dataRows.length, ...dataRows);
			}
		});

		const result = env.ctx.spotsRunPlaceRows_(env.placesSheet.getParent(), [2]);
		expect(result.totalRemoved).toBe(2);
		expect(env.shiftsData.slice(1).map((r) => r[idCol])).toEqual(['BookedRow002', 'BookedRow001']);
		expect(env.logs.some((l) => l.includes('changed during the run'))).toBe(false);
	});

	test('a row is inserted above during the run: every booked row stays and planned open rows are deleted at their new positions', () => {
		const idCol = SHIFTS_HEADERS.indexOf('ID');
		const shiftsData = [
			SHIFTS_HEADERS,
			makeShiftGridRow({ date: '2026-12-21', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift001' }),
			makeShiftGridRow({ date: '2026-12-28', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift002' }),
			makeShiftGridRow({
				date: '2026-12-20',
				start: '9am',
				end: '11am',
				location: 'Cedar Cafe',
				volunteer: 'Taylor Kim',
				status: 'Confirmed with sheets',
				id: 'BookedRow001'
			})
		];
		const env = makeFakeSheetEnv({
			placesData: [PLACES_HEADERS, makeUndoOakPlaceRow()],
			placesNotes: ['', ''],
			shiftsData,
			onGetFrozenRows: () => {
				shiftsData.splice(
					1,
					0,
					makeShiftGridRow({
						date: '2026-12-19',
						start: '9am',
						end: '11am',
						location: 'Pine Library',
						volunteer: 'Samira Patel',
						status: 'Confirmed with sheets',
						id: 'NewBooked001'
					})
				);
			}
		});

		const result = env.ctx.spotsRunPlaceRows_(env.placesSheet.getParent(), [2]);
		expect(result.totalRemoved).toBe(2);
		expect(env.shiftsData.slice(1).map((r) => r[idCol])).toEqual(['NewBooked001', 'BookedRow001']);
		expect(env.shiftsDeleteRowsCalls).toEqual([{ start: 3, count: 2 }]);
	});

	test('a person deletes one of the planned rows during the run: nothing else is deleted in its place', () => {
		const idCol = SHIFTS_HEADERS.indexOf('ID');
		const shiftsData = [
			SHIFTS_HEADERS,
			makeShiftGridRow({ date: '2026-12-21', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift001' }),
			makeShiftGridRow({ date: '2026-12-28', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift002' }),
			makeShiftGridRow({
				date: '2026-12-20',
				start: '9am',
				end: '11am',
				location: 'Cedar Cafe',
				volunteer: 'Taylor Kim',
				status: 'Confirmed with sheets',
				id: 'BookedRow001'
			})
		];
		const env = makeFakeSheetEnv({
			placesData: [PLACES_HEADERS, makeUndoOakPlaceRow()],
			placesNotes: ['', ''],
			shiftsData,
			onGetFrozenRows: () => {
				// Delete row 2 (OpenShift001); OpenShift002 shifts to row 2 and BookedRow001 shifts to row 3
				shiftsData.splice(1, 1);
			}
		});

		const result = env.ctx.spotsRunPlaceRows_(env.placesSheet.getParent(), [2]);
		expect(result.totalRemoved).toBe(1);
		expect(env.shiftsData.slice(1).map((r) => r[idCol])).toEqual(['BookedRow001']);
		expect(env.logs).toContain('spotsRunPlaceRows: left 1 Shifts row that changed during the run.');
	});

	test('planned row with blank ID is deleted when unchanged and kept when the row at that number is now different', () => {
		const idCol = SHIFTS_HEADERS.indexOf('ID');
		const locCol = SHIFTS_HEADERS.indexOf('Location');
		const booked = makeShiftGridRow({
			date: '2026-12-20',
			start: '9am',
			end: '11am',
			location: 'Cedar Cafe',
			volunteer: 'Taylor Kim',
			status: 'Confirmed with sheets',
			id: 'BookedRow001'
		});

		// Unchanged blank-ID row is deleted
		const envSame = makeFakeSheetEnv({
			placesData: [PLACES_HEADERS, makeUndoOakPlaceRow()],
			placesNotes: ['', ''],
			shiftsData: [
				SHIFTS_HEADERS,
				makeShiftGridRow({ date: '2026-12-21', start: '10am', end: '12pm', location: 'Oak Library', id: '' }),
				[...booked]
			]
		});
		const resSame = envSame.ctx.spotsRunPlaceRows_(envSame.placesSheet.getParent(), [2]);
		expect(resSame.totalRemoved).toBe(1);
		expect(envSame.shiftsData.slice(1).map((r) => r[idCol])).toEqual(['BookedRow001']);

		// Blank-ID row replaced by a different row at the same row number is kept
		const shiftsChanged = [
			SHIFTS_HEADERS,
			makeShiftGridRow({ date: '2026-12-21', start: '10am', end: '12pm', location: 'Oak Library', id: '' }),
			[...booked]
		];
		const envDiff = makeFakeSheetEnv({
			placesData: [PLACES_HEADERS, makeUndoOakPlaceRow()],
			placesNotes: ['', ''],
			shiftsData: shiftsChanged,
			onGetFrozenRows: () => {
				shiftsChanged[1] = makeShiftGridRow({
					date: '2026-12-22',
					start: '1pm',
					end: '3pm',
					location: 'Pine Library',
					id: ''
				});
			}
		});
		const resDiff = envDiff.ctx.spotsRunPlaceRows_(envDiff.placesSheet.getParent(), [2]);
		expect(resDiff.totalRemoved).toBe(0);
		expect(envDiff.shiftsDeleteRowsCalls).toEqual([]);
		expect(envDiff.shiftsData.slice(1).map((r) => r[locCol])).toEqual(['Pine Library', 'Cedar Cafe']);
		expect(envDiff.logs).toContain('spotsRunPlaceRows: left 1 Shifts row that changed during the run.');
	});

	test('when every planned row changes during the run, nothing is deleted and the plural count is logged', () => {
		const volCol = SHIFTS_HEADERS.indexOf('Volunteer');
		const idCol = SHIFTS_HEADERS.indexOf('ID');
		const shiftsData = [
			SHIFTS_HEADERS,
			makeShiftGridRow({ date: '2026-12-21', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift001' }),
			makeShiftGridRow({ date: '2026-12-28', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift002' })
		];
		const env = makeFakeSheetEnv({
			placesData: [PLACES_HEADERS, makeUndoOakPlaceRow()],
			placesNotes: ['', ''],
			shiftsData,
			onGetFrozenRows: () => {
				shiftsData[1][volCol] = 'Jordan Lee';
				shiftsData[2][volCol] = 'Samira Patel';
			}
		});

		const result = env.ctx.spotsRunPlaceRows_(env.placesSheet.getParent(), [2]);
		expect(result.totalRemoved).toBe(0);
		expect(env.shiftsDeleteRowsCalls).toEqual([]);
		expect(env.shiftsData.slice(1).map((r) => r[idCol])).toEqual(['OpenShift001', 'OpenShift002']);
		expect(env.logs).toContain('spotsRunPlaceRows: left 2 Shifts rows that changed during the run.');
	});

	test('nothing changes during the run: final Shifts grid matches and neighbouring rows go in one deleteRows call', () => {
		const idCol = SHIFTS_HEADERS.indexOf('ID');
		const booked = makeShiftGridRow({
			date: '2026-12-20',
			start: '9am',
			end: '11am',
			location: 'Cedar Cafe',
			volunteer: 'Taylor Kim',
			status: 'Confirmed with sheets',
			id: 'BookedRow001'
		});
		const shiftsData = [
			SHIFTS_HEADERS,
			makeShiftGridRow({ date: '2026-12-21', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift001' }),
			makeShiftGridRow({ date: '2026-12-21', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift002' }),
			[...booked],
			makeShiftGridRow({ date: '2026-12-28', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift003' }),
			makeShiftGridRow({ date: '2026-12-28', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift004' }),
			makeShiftGridRow({ date: '2026-12-28', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift005' })
		];
		const env = makeFakeSheetEnv({
			placesData: [PLACES_HEADERS, makeUndoOakPlaceRow()],
			placesNotes: ['', ''],
			shiftsData
		});

		const result = env.ctx.spotsRunPlaceRows_(env.placesSheet.getParent(), [2]);
		expect(result.totalRemoved).toBe(5);
		expect(env.shiftsData).toEqual([SHIFTS_HEADERS, booked]);
		expect(env.shiftsData.slice(1).map((r) => r[idCol])).toEqual(['BookedRow001']);
		expect(env.shiftsDeleteRowsCalls).toEqual([
			{ start: 5, count: 3 },
			{ start: 2, count: 2 }
		]);
		// Frozen/maxRows read before fresh getRange, and no reads/writes between fresh read and deletes
		const frozenIdx = env.shiftsOps.indexOf('getFrozenRows');
		expect(frozenIdx).toBeGreaterThan(-1);
		expect(env.shiftsOps.slice(frozenIdx)).toEqual([
			'getFrozenRows',
			'getMaxRows',
			'getLastRow',
			'getLastColumn',
			`getRange:1,1,7,${SHIFTS_HEADERS.length}`,
			'deleteRows:5,3',
			'deleteRows:2,2'
		]);
	});

	test('all open rows below the header are removed and none are added: no error and one blank row remains', () => {
		const shiftsData = [
			SHIFTS_HEADERS,
			makeShiftGridRow({ date: '2026-12-21', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift001' }),
			makeShiftGridRow({ date: '2026-12-21', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift002' }),
			makeShiftGridRow({ date: '2026-12-28', start: '10am', end: '12pm', location: 'Oak Library', id: 'OpenShift003' })
		];
		const env = makeFakeSheetEnv({
			placesData: [PLACES_HEADERS, makeUndoOakPlaceRow()],
			placesNotes: ['', ''],
			shiftsData
		});

		const result = env.ctx.spotsRunPlaceRows_(env.placesSheet.getParent(), [2]);
		expect(result.totalAdded).toBe(0);
		expect(result.totalRemoved).toBe(3);
		expect(env.shiftsDeleteRowsCalls).toEqual([{ start: 2, count: 3 }]);
		expect(env.shiftsData.length).toBe(2);
		expect(env.shiftsData[0]).toEqual(SHIFTS_HEADERS);
		expect(env.shiftsData[1].every((v) => v === '')).toBe(true);
	});
});
