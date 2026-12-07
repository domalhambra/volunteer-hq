import { describe, expect, test } from 'vitest';
import { LATE } from '../../src/lib/schedule/custody';
import { addDays } from '../../src/lib/schedule/dates';
import {
	STOPS,
	lateReason,
	lateReasons,
	pickupFor,
	stopOf,
	stopsFor,
	timeAtStop,
	type LineBooking,
	type LinePlan,
	type LineReport,
	type LineRun,
	type PersonLine
} from '../../src/lib/schedule/pipeline';

// Made-up people only. "Today" is Thu Dec 10 2026, late afternoon.
const today = '2026-12-10';
const now = new Date('2026-12-10T18:00:00Z');
const at = (iso: string, hour = 10) => new Date(`${iso}T${String(hour).padStart(2, '0')}:00:00Z`);
const ago = (n: number) => addDays(today, -n);
const ahead = (n: number) => addDays(today, n);

let seq = 0;
function booking(date: string, o: Partial<LineBooking> = {}): LineBooking {
	return {
		key: `b${++seq}`,
		date,
		start: at(date, 10),
		end: at(date, 13),
		state: 'booked',
		firstSeen: at(addDays(date, -10)),
		answeredAt: null,
		attendance: null,
		afterDone: false,
		withCirculator: null,
		inFieldHands: null,
		validated: null,
		retriever: null,
		pickedUpOn: null,
		keeperReceivedOn: null,
		keeperReceipt: false,
		receiptAt: null,
		deliveredOn: null,
		workbookGiver: null,
		plan: null,
		report: null,
		...o
	};
}

function plan(o: Partial<LinePlan> = {}): LinePlan {
	return {
		has: 'dropoff',
		answeredAt: at('2026-12-01'),
		giverKind: null,
		assignedAt: null,
		giverDay: null,
		deliverTo: null,
		returnHow: null,
		returnWhere: null,
		collector: null,
		collectOn: null,
		// The sheets out in these cases came for this plan.
		droppedSince: true,
		...o
	};
}

function report(o: Partial<LineReport> = {}): LineReport {
	return {
		went: 'yes',
		signatures: 34,
		goBack: null,
		returnHow: null,
		returnWhere: null,
		returnWhen: null,
		handedTo: null,
		toMember: false,
		spotTaker: null,
		finishedAt: now,
		wayBackAt: null,
		...o
	};
}

function run(o: Partial<LineRun> & { kind: LineRun['kind']; date: string }): LineRun {
	return { runner: null, doneAt: null, flag: null, plannedAt: at(ago(1)), ...o };
}

function person(o: Partial<PersonLine> = {}): PersonLine {
	return {
		key: `p${++seq}`,
		name: 'Rowan Example',
		mode: 'moved',
		petitionOn: true,
		isNew: false,
		contacted: true,
		setupOnFile: true,
		signedUpAt: at('2026-11-01'),
		canDo: null,
		sheetsOut: 0,
		workbookCollector: null,
		overdueDays: 10,
		bookings: [],
		runs: [],
		...o
	};
}

const stop = (p: PersonLine, n: Date = now, t: string = today) => stopOf(p, t, n).stop;

describe('STOPS', () => {
	test('the seven stops carry their names and next steps', () => {
		expect(STOPS).toEqual([
			{ n: 1, name: 'Volunteer signed up', next: 'give them a spot' },
			{ n: 2, name: 'Volunteer assigned', next: 'assign someone to give them sheets' },
			{ n: 3, name: 'Sheets assigned to volunteer', next: 'volunteers have sheets, last check-in confirmation before they are fully committed' },
			{ n: 4, name: 'Volunteer committed and with sheets', next: "they're going to the shift; we need their after-shift report and a person assigned to pick their sheets up" },
			{ n: 5, name: 'After action: Volunteer signature collection report', next: 'we need to have a final confirmation of how the sheets are coming back to the campaign' },
			{ n: 6, name: 'Sheet return planned', next: 'confirm our sheet collectors received the sheets, and they are coming back to the campaign now' },
			{ n: 7, name: 'Signatures collected by campaign', next: 'book them again' }
		]);
		expect(stopsFor(true)).toEqual(STOPS);
	});

	test('every next line starts in lowercase, as Dom wrote the threads (D1)', () => {
		for (const s of [...stopsFor(true), ...stopsFor(false)]) expect(s.next.charAt(0), s.next).toBe(s.next.charAt(0).toLowerCase());
	});
});

describe('stopOf', () => {
	test('each person is at exactly one stop', () => {
		const crowd = [
			person({ bookings: [] }), // 1
			person({ bookings: [booking(ahead(7))] }), // 2
			person({ bookings: [booking(ahead(7), { workbookGiver: 'Alex Sample' })] }), // 3
			person({ sheetsOut: 20, bookings: [booking(ahead(7), { state: 'confirmed' })] }), // 4
			person({ bookings: [booking(ago(3))] }), // 5
			person({ bookings: [booking(ago(3), { withCirculator: 34 })], workbookCollector: 'Dana Organizer' }), // 6
			person({ bookings: [booking(ago(3), { retriever: 'Dana Organizer', receiptAt: at(ago(1)) })] }), // 7
			person({ bookings: [booking(ago(200), { retriever: 'Dana Organizer', receiptAt: at(ago(190)) })] }) // off
		];
		const stops = crowd.map((p) => stop(p));
		expect(stops).toEqual([1, 2, 3, 4, 5, 6, 7, null]);
		// Every stop is one on the line, or none at all.
		const numbers = STOPS.map((s) => s.n);
		for (const s of stops) expect(s === null || numbers.includes(s)).toBe(true);
	});

	test('signatures not back win over the next shift, with no day limit', () => {
		const later = booking(ahead(10));
		const p = person({ bookings: [booking(ago(40), { withCirculator: 34 }), later] });
		const r = stopOf(p, today, now);
		expect(r.stop).toBe(5);
		expect(r.alsoNeedsSheets).toEqual({ bookingKey: later.key, late: false });
		const soon = booking(ahead(2));
		expect(stopOf(person({ bookings: [booking(ago(40)), soon] }), today, now).alsoNeedsSheets).toEqual({
			bookingKey: soon.key,
			late: true
		});
		// A later shift with a giver needs nothing.
		expect(
			stopOf(person({ bookings: [booking(ago(40)), booking(ahead(2), { workbookGiver: 'Alex Sample' })] }), today, now)
				.alsoNeedsSheets
		).toBeNull();
	});

	test('a report is in from a no-show, After done, With circulator or a receipt', () => {
		const noReport = stopOf(person({ bookings: [booking(ago(3))] }), today, now);
		// 10.1: the tag says whether the ask went; the late words stay "No report yet".
		expect(noReport.tag.words).toBe('Not asked yet');
		expect(noReport.late).toBe('No report yet');
		// A no-show has nothing to bring back.
		expect(stop(person({ bookings: [booking(ago(3), { attendance: 'no-show' })] }))).toBe(7);
		for (const b of [booking(ago(3), { afterDone: true }), booking(ago(3), { withCirculator: 34 })]) {
			const r = stopOf(person({ bookings: [b] }), today, now);
			expect(r.stop).toBe(5);
			expect(r.tag.words).toBe('No way back yet');
		}
		expect(stop(person({ bookings: [booking(ago(3), { inFieldHands: 34 })] }))).toBe(7);
	});

	test("any receipt ends the line; a runner's Done alone keeps 6 with Alex", () => {
		const shift = ago(3);
		const out = { withCirculator: 34, report: report({ returnHow: 'pickup', returnWhere: '12 Sample St NE', returnWhen: 'after 5' }) };
		const done = run({ kind: 'pickup', date: ago(1), runner: 'Alex Sample', doneAt: at(ago(1)) });
		const r = stopOf(person({ bookings: [booking(shift, out)], runs: [done] }), today, now);
		expect(r.stop).toBe(6);
		expect(r.tag.words).toBe('With Alex');
		for (const receipt of [
			{ retriever: 'Dana Organizer' },
			{ inFieldHands: 34 },
			{ validated: 30 },
			{ pickedUpOn: ago(1) },
			{ keeperReceivedOn: ago(1) },
			{ keeperReceipt: true }
		]) {
			expect(stop(person({ bookings: [booking(shift, { ...out, ...receipt })], runs: [done] }))).toBe(7);
		}
	});

	test("an earlier shift's delivery run names no giver for a later shift", () => {
		// Oct 1 shift, signatures back, its Sep 29 delivery run done; a new shift Dec 20.
		const p = person({
			bookings: [
				booking('2026-10-01', { retriever: 'Dana Organizer', receiptAt: at('2026-10-02') }),
				booking('2026-12-20')
			],
			runs: [run({ kind: 'delivery', date: '2026-09-29', runner: 'Alex Sample', doneAt: at('2026-09-29') })]
		});
		expect(stopOf(p, today, now)).toMatchObject({ stop: 2, late: null });
		// The same kind of run does not take a later shift out of the stop 2 fold.
		const out = person({
			bookings: [booking(ago(40), { withCirculator: 34 }), booking(ahead(2))],
			runs: [run({ kind: 'delivery', date: ago(42), runner: 'Alex Sample', doneAt: at(ago(42)) })]
		});
		expect(stopOf(out, today, now).alsoNeedsSheets).toMatchObject({ late: true });
		// A run between the two shifts is the later shift's.
		const between = person({
			bookings: [booking('2026-10-01', { retriever: 'Dana Organizer', receiptAt: at('2026-10-02') }), booking(ahead(10))],
			runs: [run({ kind: 'delivery', date: ahead(8), runner: 'Alex Sample' })]
		});
		expect(stop(between)).toBe(3);
	});

	test("a later shift's pickup run is not an earlier shift's way back", () => {
		const said = { withCirculator: 34, report: report({ returnHow: 'pickup', returnWhere: '12 Sample St NE', returnWhen: 'after 5' }) };
		const p = person({
			bookings: [booking(ago(10), said), booking(ago(2), said)],
			runs: [run({ kind: 'pickup', date: ago(1), runner: 'Alex Sample' })]
		});
		// The ago(10) shift has no pickup of its own, so it waits at 5.
		expect(stop(p)).toBe(5);
		const own = person({
			bookings: [booking(ago(10), said), booking(ago(2), said)],
			runs: [run({ kind: 'pickup', date: ago(9), runner: 'Alex Sample' }), run({ kind: 'pickup', date: ago(1), runner: 'Alex Sample' })]
		});
		expect(stop(own)).toBe(6);
	});

	test('mirror: no collector a day after With circulator is filled is late', () => {
		const p = person({ mode: 'mirror', bookings: [booking(ago(3), { withCirculator: 34 })] });
		expect(stopOf(p, today, now)).toMatchObject({ stop: 5, late: 'No way back yet', tag: { tone: 'act' } });
	});

	test('a pencilled booking is a shift ahead', () => {
		expect(stop(person({ bookings: [booking(ahead(7), { state: 'pencilled' })] }))).toBe(2);
	});

	test('a workbook giver puts the person at 3 in mirror and synced', () => {
		for (const mode of ['mirror', 'synced'] as const) {
			expect(stop(person({ mode, bookings: [booking(ahead(7), { workbookGiver: 'Alex Sample' })] }))).toBe(3);
		}
		const mirror = stopOf(person({ mode: 'mirror', bookings: [booking(ahead(7))] }), today, now);
		expect(mirror).toMatchObject({ stop: 2, tag: { words: 'No answer yet' } });
	});

	test('confirmed without a giver stays at 2; a giver named, not in hand, is 3; in hand and confirmed is 4', () => {
		const shift = ahead(7);
		expect(stop(person({ bookings: [booking(shift, { state: 'confirmed' })] }))).toBe(2);
		const delivery = run({ kind: 'delivery', date: ahead(5), runner: 'Alex Sample' });
		expect(stop(person({ bookings: [booking(shift, { state: 'confirmed' })], runs: [delivery] }))).toBe(3);
		// A run with no runner names nobody.
		const open = run({ kind: 'delivery', date: ahead(5) });
		expect(stop(person({ bookings: [booking(shift, { state: 'confirmed' })], runs: [open] }))).toBe(2);
		expect(stop(person({ sheetsOut: 30, bookings: [booking(shift, { state: 'booked' })] }))).toBe(3);
		expect(stop(person({ sheetsOut: 30, bookings: [booking(shift, { state: 'confirmed' })] }))).toBe(4);
		// Delivered on the Sheet log puts the sheets in hand.
		expect(
			stop(person({ mode: 'mirror', bookings: [booking(shift, { state: 'confirmed', workbookGiver: 'Alex Sample', deliveredOn: ago(1) })] }))
		).toBe(4);
	});

	test("Has sheets with nothing on record stays at 2 until the organizer's key", () => {
		const shift = ahead(7);
		const waiting = stopOf(person({ bookings: [booking(shift, { state: 'confirmed', plan: plan({ has: 'have' }) })] }), today, now);
		expect(waiting).toMatchObject({ stop: 2, tag: { words: 'Says they have sheets', tone: 'ask' } });
		const own = plan({ has: 'have', giverKind: 'own', assignedAt: at(ago(1)) });
		expect(stop(person({ bookings: [booking(shift, { state: 'confirmed', plan: own })] }))).toBe(4);
	});

	test('a member handing over at the shift goes from 3 to 5', () => {
		const shift = ahead(1);
		const member = plan({ giverKind: 'member', assignedAt: at(ago(2)) });
		const p = person({ bookings: [booking(shift, { state: 'confirmed', plan: member })] });
		expect(stop(p)).toBe(3);
		const during = new Date(`${shift}T11:00:00Z`);
		expect(stopOf(p, shift, during).stop).toBe(5);
	});

	test('B13: sheets still out from an earlier shift do not meet a drop-off asked for the next one', () => {
		const asked = plan({ has: 'dropoff', droppedSince: false });
		const p = person({ sheetsOut: 6, bookings: [booking(ahead(7), { state: 'confirmed', plan: asked })] });
		expect(stopOf(p, today, now).stop).toBe(2);
		expect(stopOf(person({ ...p, bookings: [booking(ahead(7), { state: 'confirmed', plan: plan({ has: 'pickup', droppedSince: false }) })] }), today, now).stop).toBe(2);
		// Delivered on or after the answer: in hand.
		expect(stopOf(person({ ...p, bookings: [booking(ahead(7), { state: 'confirmed', plan: { ...asked, droppedSince: true } })] }), today, now).stop).toBe(4);
		// "I have sheets" is met by the sheets already out.
		expect(stopOf(person({ ...p, bookings: [booking(ahead(7), { state: 'confirmed', plan: plan({ has: 'have', droppedSince: false }) })] }), today, now).stop).toBe(4);
	});

	test('Pickup ready shows at stop 4 for a sign-up plan with a collector', () => {
		const p = person({
			sheetsOut: 20,
			bookings: [booking(ahead(7), { state: 'confirmed', plan: plan({ returnHow: 'pickup', collector: 'Dana Organizer' }) })]
		});
		expect(stopOf(p, today, now)).toMatchObject({ stop: 4, tag: { words: 'Pickup ready' } });
		const plain = person({ sheetsOut: 20, bookings: [booking(ahead(7), { state: 'confirmed' })] });
		expect(stopOf(plain, today, now).tag.words).not.toBe('Pickup ready');
	});

	test('a pickup with a time and no runner stays at 5, late after 1 day; a runner moves it to 6', () => {
		const said = report({ returnHow: 'pickup', returnWhere: '12 Sample St NE', returnWhen: 'after 5', finishedAt: at(today, 9) });
		const b = booking(ago(1), { withCirculator: 34, report: said });
		const fresh = stopOf(person({ bookings: [b] }), today, now);
		expect(fresh).toMatchObject({ stop: 5, late: null, tag: { words: 'Nobody to pick up yet' } });
		const nextDay = new Date(now.getTime() + LATE.noCollectorDays * 86_400_000);
		const late = stopOf(person({ bookings: [b] }), ahead(1), nextDay);
		expect(late).toMatchObject({ stop: 5, late: 'Nobody to pick up yet', tag: { tone: 'act' } });
		const noTime = booking(ago(1), { withCirculator: 34, report: report({ returnHow: 'pickup', returnWhere: '12 Sample St NE' }) });
		expect(stopOf(person({ bookings: [noTime] }), today, now).tag.words).toBe('Said pickup, no time set');
		const withRunner = run({ kind: 'pickup', date: ahead(1), runner: 'Alex Sample' });
		const r = stopOf(person({ bookings: [b], runs: [withRunner] }), today, now);
		expect(r.stop).toBe(6);
		expect(r.tag.words).toBe('Alex picks up Fri Dec 11');
	});

	test('a drop at the office moves to 6 only when the office has a keeper', () => {
		const drop = (spotTaker: string | null) =>
			booking(ago(1), {
				withCirculator: 34,
				report: report({ returnHow: 'dropoff', returnWhere: 'office front desk', returnWhen: 'Monday', spotTaker })
			});
		expect(stopOf(person({ bookings: [drop(null)] }), today, now)).toMatchObject({
			stop: 5,
			tag: { words: 'Nobody to take them at office front desk' }
		});
		expect(stop(person({ bookings: [drop('Dana Organizer')] }))).toBe(6);
	});

	test('kept for a later shift is not late before that report is due', () => {
		const kept = booking(ago(5), { withCirculator: 34, report: report({ returnHow: 'keep', finishedAt: at(ago(5), 15) }) });
		const later = booking(ahead(5));
		const r = stopOf(person({ bookings: [kept, later] }), today, now);
		expect(r.stop).toBe(5);
		expect(r.late).toBeNull();
		expect(r.tag.words).toBe("Kept for Tuesday's shift");
		// After the later shift, its report due and missing, the kept one is late too.
		const after = addDays(later.date, LATE.noReportDays + 1);
		const lateR = stopOf(person({ bookings: [kept, later] }), after, at(after, 18));
		expect(lateR.stop).toBe(5);
		expect(lateR.late).not.toBeNull();
		// The later shift's report names a collector: both move to 6.
		const laterDone = booking(ago(1), {
			withCirculator: 20,
			report: report({ returnHow: 'handover', toMember: true, handedTo: 'Dana Organizer' })
		});
		const kept2 = booking(ago(5), { withCirculator: 34, report: report({ returnHow: 'keep' }) });
		expect(stop(person({ bookings: [kept2, laterDone] }))).toBe(6);
	});

	test('got none or did not go goes from 5 straight to 7', () => {
		expect(stop(person({ bookings: [booking(ago(2), { withCirculator: 0, report: report({ signatures: 0 }) })] }))).toBe(7);
		const didnt = stopOf(person({ bookings: [booking(ago(2), { attendance: 'no-show', report: report({ went: 'no', signatures: null }) })] }), today, now);
		expect(didnt).toMatchObject({ stop: 7, tag: { words: "Didn't go" } });
		const worth = stopOf(person({ bookings: [booking(ago(2), { retriever: 'Dana Organizer', report: report({ goBack: 'yes' }) })] }), today, now);
		expect(worth.tag.words).toBe('Worth going back: Yes');
	});

	test('stop 7 holds people for 14 days, then they leave the line (B12, M6)', () => {
		const back = (days: number) =>
			person({ bookings: [booking(ago(days + 2), { retriever: 'Dana Organizer', receiptAt: at(ago(days)) })] });
		expect(stop(back(13))).toBe(7);
		// "Here 15 days" and "Here 17 days" were still listed under the old 30.
		expect(stop(back(15))).toBeNull();
		expect(stop(back(17))).toBeNull();
		expect(stop(back(LATE.STOP7_DAYS - 1))).toBe(7);
		expect(stopOf(back(LATE.STOP7_DAYS - 1), today, now).since).toEqual(at(ago(LATE.STOP7_DAYS - 1)));
		expect(stop(back(LATE.STOP7_DAYS + 1))).toBeNull();
	});

	test('only cancelled bookings is stop 1', () => {
		expect(stop(person({ bookings: [booking(ago(3), { state: 'cancelled' }), booking(ahead(3), { state: 'cancelled' })] }))).toBe(1);
		expect(stop(person({ bookings: [] }))).toBe(1);
		const fresh = person({ isNew: true, contacted: false, signedUpAt: at(ago(1)) });
		expect(stopOf(fresh, today, now)).toMatchObject({ stop: 1, late: null });
		const waited = person({ isNew: true, contacted: false, signedUpAt: at(ago(LATE.notCalledDays)) });
		expect(stopOf(waited, today, now)).toMatchObject({ stop: 1, late: 'Not called in 3 days', tag: { tone: 'act' } });
		const noForm = person({ mode: 'synced', setupOnFile: false });
		expect(stopOf(noForm, today, now).tag).toEqual({ words: 'Onboarding form not on file', tone: 'act' });
	});

	test('mirror: 5 from a started shift, 6 with Who picks up, 7 with a Retriever or Picked up on', () => {
		const m = (b: Partial<LineBooking>, collector: string | null = null) =>
			person({ mode: 'mirror', workbookCollector: collector, bookings: [booking(ago(40), b)] });
		const five = stopOf(m({}), today, now);
		expect(five.stop).toBe(5);
		// A mirror group cannot ask for a report, so no report is never late.
		expect(five.late).toBeNull();
		expect(stop(m({ withCirculator: 34 }))).toBe(5);
		expect(stop(m({ withCirculator: 34 }, 'Dana Organizer'))).toBe(6);
		expect(stop(m({ withCirculator: 34, retriever: 'Dana Organizer', receiptAt: at(ago(1)) }, 'Dana Organizer'))).toBe(7);
		expect(stop(m({ withCirculator: 34, pickedUpOn: ago(1) }, 'Dana Organizer'))).toBe(7);
	});

	test('the late rules use LATE', () => {
		// Stop 3: the handoff day passed LATE.deliveredLateDays ago (PF28).
		const delivery = (date: string) => run({ kind: 'delivery', date, runner: 'Alex Sample' });
		const three = (date: string) => stopOf(person({ bookings: [booking(ahead(4))], runs: [delivery(date)] }), today, now);
		expect(three(today)).toMatchObject({ stop: 3, late: null });
		expect(three(ago(LATE.deliveredLateDays))).toMatchObject({ stop: 3, tag: { tone: 'act' } });
		expect(three(ago(LATE.deliveredLateDays)).late).not.toBeNull();
		// Stop 2: the shift within LATE.sheetsSoonDays and no giver.
		expect(stopOf(person({ bookings: [booking(ahead(LATE.sheetsSoonDays))] }), today, now).late).toBe('Shift soon, no sheets');
		expect(stopOf(person({ bookings: [booking(ahead(LATE.sheetsSoonDays + 1))] }), today, now).late).toBeNull();
		// Stop 5: no report LATE.noReportDays after the shift ended, synced and moved only.
		const ended = (days: number, mode: PersonLine['mode']) =>
			stopOf(person({ mode, bookings: [booking(ago(days))] }), today, now).late;
		expect(ended(LATE.noReportDays, 'synced')).toBe('No report yet');
		expect(ended(LATE.noReportDays, 'moved')).toBe('No report yet');
		expect(ended(LATE.noReportDays - 1, 'moved')).toBeNull();
		expect(ended(LATE.noReportDays, 'mirror')).toBeNull();
		// Stop 6: the planned day passed, or out longer than the overdue days.
		const six = (runDate: string, shift: string) =>
			stopOf(
				person({
					bookings: [booking(shift, { withCirculator: 34, report: report({ returnHow: 'pickup', returnWhere: '12 Sample St NE' }) })],
					runs: [run({ kind: 'pickup', date: runDate, runner: 'Alex Sample' })]
				}),
				today,
				now
			);
		expect(six(today, ago(2))).toMatchObject({ stop: 6, late: null });
		expect(six(ago(LATE.returnOverdueDays), ago(2)).late).not.toBeNull();
		expect(six(ahead(1), ago(11)).late).not.toBeNull();
	});

	test('with the petition off the line has five stops', () => {
		const off = stopsFor(false);
		expect(off.map((s) => [s.n, s.name])).toEqual([
			[1, 'Volunteer signed up'],
			[2, 'Volunteer assigned'],
			[3, 'Volunteer committed'],
			[4, 'After action report'],
			[5, 'Report in']
		]);
		expect(off[1].next).toBe('check in');
		expect(off[3].next).toBe('their report');
		expect(off[4].next).toBe('book them again');
		const p = (b: LineBooking[]) => stop(person({ petitionOn: false, bookings: b }));
		expect(p([booking(ahead(7))])).toBe(2);
		expect(p([booking(ahead(7), { state: 'confirmed' })])).toBe(3);
		expect(p([booking(ago(2))])).toBe(4);
		expect(p([booking(ago(2), { afterDone: true })])).toBe(5);
		expect(p([])).toBe(1);
		expect(stopOf(person({ petitionOn: false, bookings: [booking(ago(2)), booking(ahead(2))] }), today, now).alsoNeedsSheets).toBeNull();
	});

	test('a booking typed into Shifts starts its time at stop 2 at the read that found it', () => {
		const found = at(ago(4), 7);
		const r = stopOf(person({ bookings: [booking(ahead(7), { firstSeen: found })] }), today, now);
		expect(r).toMatchObject({ stop: 2, since: found });
		const answered = at(ago(2));
		expect(stopOf(person({ bookings: [booking(ahead(7), { firstSeen: found, plan: plan({ answeredAt: answered }) })] }), today, now).since).toEqual(answered);
	});
});

describe('pickupFor: a pickup names its shift (Dom, 2026-12-06)', () => {
	// Two past shifts, Thursday and Saturday; a pickup made from Thursday's report, dated after Saturday.
	const thu = () => booking(ago(7), { report: report({ returnHow: 'pickup', returnWhere: '12 Sample St NE', returnWhen: 'after 5 pm' }) });
	const sat = () => booking(ago(5));

	test("Blake's case: a pickup linked to Thursday is Thursday's, though dated after Saturday", () => {
		const t = thu();
		const s = sat();
		const r = run({ kind: 'pickup', date: ago(4), runner: 'Alex Sample', bookingKey: t.key });
		const p = person({ bookings: [t, s], runs: [r] });
		expect(pickupFor(t, p)).toBe(r);
		expect(pickupFor(s, p)).toBeNull();
	});

	test('a linked pickup is never taken by the date rule for another shift', () => {
		const t = thu();
		const s = sat();
		const r = run({ kind: 'pickup', date: ago(4), runner: 'Alex Sample', bookingKey: t.key });
		// Saturday's own pickup window holds the linked run's day; it still is not Saturday's.
		expect(pickupFor(s, person({ bookings: [t, s], runs: [r] }))).toBeNull();
	});

	test('an old row with no link keeps the date rule, as a read fallback only', () => {
		const t = thu();
		const s = sat();
		const old = run({ kind: 'pickup', date: ago(4), runner: 'Alex Sample' });
		const p = person({ bookings: [t, s], runs: [old] });
		expect(pickupFor(t, p)).toBeNull();
		expect(pickupFor(s, p)).toBe(old);
		const between = run({ kind: 'pickup', date: ago(6), runner: 'Alex Sample' });
		expect(pickupFor(t, person({ bookings: [t, s], runs: [between] }))).toBe(between);
	});
});

describe('timeAtStop', () => {
	test('the shift start at 5, the way back at 6, the receipt at 7', () => {
		const wayBackAt = at(ago(1), 12);
		const b = booking(ago(3), { report: report({ wayBackAt }), receiptAt: at(today, 8) });
		expect(timeAtStop(5, b, null)).toEqual(b.start);
		expect(timeAtStop(6, b, null)).toEqual(wayBackAt);
		expect(timeAtStop(7, b, null)).toEqual(at(today, 8));
		const planned = run({ kind: 'pickup', date: today, runner: 'Alex Sample', plannedAt: at(ago(2)) });
		expect(timeAtStop(6, booking(ago(3), { report: report() }), planned)).toEqual(at(ago(2)));
		// A Sheet log date when no receipt time is known.
		expect(timeAtStop(7, booking(ago(3), { keeperReceivedOn: ago(1) }), null)).toEqual(new Date(`${ago(1)}T00:00:00Z`));
	});
});

describe('late reasons on the stop key (D2)', () => {
	test('each late row has a short reason; rows that differ only by a day or number share one', () => {
		expect(lateReason('Not called in 3 days')).toBe('not called in 3 days');
		expect(lateReason('Shift soon, no sheets')).toBe('shift soon, no sheets');
		expect(lateReason('Handoff day passed, not delivered')).toBe('handoff overdue');
		expect(lateReason('No report yet')).toBe(`no report after ${LATE.noReportDays} days`);
		expect(lateReason('Nobody to collect yet')).toBe('nobody to collect yet');
		expect(lateReason("Kept for Thursday's shift")).toBe(lateReason('Kept for a later shift'));
		expect(lateReason('Out 9 days')).toBe(lateReason('Out 12 days'));
	});

	test('reasons are counted, the most first; on-time rows are left out', () => {
		expect(lateReasons(['No report yet', null, 'Nobody to collect yet', 'No report yet'])).toEqual([
			{ n: 2, words: `no report after ${LATE.noReportDays} days` },
			{ n: 1, words: 'nobody to collect yet' }
		]);
		expect(lateReasons([null, null])).toEqual([]);
	});
});
