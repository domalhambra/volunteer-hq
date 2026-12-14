import { describe, expect, test } from 'vitest';
import {
	applySet,
	beforeReportsFrom,
	draftQuery,
	gapOf,
	hasFlaggedSheets,
	MISSING,
	nextStep,
	prevStep,
	problemAt,
	readDraft,
	REPORTS_FROM,
	stepOf,
	stepsOf,
	toFollowUp,
	wentElsewhere,
	type Shape
} from '../../src/lib/schedule/followUp';

const ON: Shape = { petitionOn: true, nextShift: true };
const q = (s: string) => new URLSearchParams(s);
const full = 'went=yes&sig=34&back=pickup&blank=more&n=3&how=dropoff&checked=ok&place=time&time=evenings&note=By+the+doors';

describe('the follow-up answers in the address (spec 6, 4.3 pattern)', () => {
	test('a full answer reads back the same, and writes the same address', () => {
		const d = readDraft(q(full), ON);
		expect(d).toEqual({
			went: 'yes',
			instead: null,
			insteadOther: null,
			sig: 34,
			back: 'pickup',
			blank: 'more',
			n: 3,
			how: 'dropoff',
			checked: 'ok',
			flag: null,
			place: 'time',
			time: 'evenings',
			note: 'By the doors'
		});
		expect(readDraft(new URLSearchParams(draftQuery(d)), ON)).toEqual(d);
	});

	test('an answer that does not fit the question before it is dropped', () => {
		// The place fields only with "I petitioned somewhere else" (B17): a plain Yes drops them.
		expect(readDraft(q(`went=yes&instead=Test+Plaza&insteadOther=Metro&place=good&time=y`), ON)).toMatchObject({
			instead: null,
			insteadOther: null,
			time: null
		});
		// Somewhere else keeps the list's place and the typed one, side by side.
		expect(readDraft(q('went=place&instead=Test+Plaza&insteadOther=North+exit'), ON, ['Test Plaza'])).toMatchObject({
			instead: 'Test Plaza',
			insteadOther: 'North exit'
		});
		expect(readDraft(q('went=place&insteadOther=Metro+Center'), ON, ['Test Plaza'])).toMatchObject({ instead: null, insteadOther: 'Metro Center' });
		// A place not in the group's list is dropped when places are checked, and so is the old "not on the list" key.
		expect(readDraft(q('went=place&instead=Unknown+Place'), ON, ['Test Plaza']).instead).toBeNull();
		expect(readDraft(q('went=place&instead=__other__&insteadOther=Metro'), ON, ['Test Plaza'])).toMatchObject({ instead: null, insteadOther: 'Metro' });
		// The dropped "Yes, at a different time" reads as unanswered, and its typed time is gone.
		expect(readDraft(q('went=time&what=2+pm+to+4+pm&sig=3'), ON)).toMatchObject({ went: null, sig: null });
		expect(readDraft(q('went=time&what=2+pm'), ON)).not.toHaveProperty('what');
		// No: nothing past Did you go.
		expect(readDraft(q(`went=no&${full.slice('went=yes&'.length)}`), ON)).toEqual({
			went: 'no',
			instead: null,
			insteadOther: null,
			sig: null,
			back: null,
			blank: null,
			n: null,
			how: null,
			checked: null,
			flag: null,
			place: null,
			time: null,
			note: null
		});
		// No signatures: no way back, and no Your sheets answers. Enough sheets: no count.
		expect(readDraft(q('went=yes&sig=0&back=pickup&blank=enough&n=3&how=pickup&checked=flag&flag=Missing+date'), ON)).toMatchObject({
			sig: 0,
			back: null,
			blank: 'enough',
			n: null,
			how: null,
			checked: null,
			flag: null
		});
		// Checked ok drops flag; checked not flag drops flag; petition off drops checked and flag.
		expect(readDraft(q('went=yes&sig=4&checked=ok&flag=Missing+date'), ON)).toMatchObject({ checked: 'ok', flag: null });
		expect(readDraft(q('went=yes&sig=4&flag=Missing+date'), ON)).toMatchObject({ checked: null, flag: null });
		expect(readDraft(q('went=yes&sig=4&checked=flag&flag=Missing+date'), ON)).toMatchObject({ checked: 'flag', flag: 'Missing date' });
		// No other shift ahead: no blank-sheets question. Petition off: no Sheets step at all.
		expect(readDraft(q(full), { petitionOn: true, nextShift: false })).toMatchObject({ blank: null, n: null, how: null, sig: 34, checked: 'ok' });
		expect(readDraft(q('went=yes&sig=34&checked=flag&flag=Missing+date&place=time'), { petitionOn: false, nextShift: true })).toMatchObject({
			sig: null,
			back: null,
			blank: null,
			checked: null,
			flag: null,
			place: 'time'
		});
	});

	test('a tampered address reads as unanswered, never as an error', () => {
		const d = readDraft(q('went=maybe&sig=-4&back=post&blank=lots&checked=later&place=great&n=abc'), ON);
		expect(d).toMatchObject({ went: null, sig: null, back: null, blank: null, checked: null, place: null, n: null });
		expect(readDraft(q('went=yes&sig=10001'), ON).sig).toBeNull();
		expect(readDraft(q('went=yes&sig=3&back=pickup&blank=more&n=501&how=pickup'), ON).n).toBeNull();
		expect(readDraft(q(`went=yes&note=${'x'.repeat(2000)}`), ON).note).toHaveLength(500);
		expect(readDraft(q(`went=yes&sig=3&checked=flag&flag=${'y'.repeat(2000)}`), ON).flag).toHaveLength(500);
	});

	test('the steps: Your shift, Your sheets (petition on, went yes/place, sig > 0), The place, Check and send; two after No', () => {
		expect(stepsOf(readDraft(q(''), ON), ON)).toEqual(['shift', 'place', 'check']);
		expect(stepsOf(readDraft(q('went=yes'), ON), ON)).toEqual(['shift', 'place', 'check']);
		expect(stepsOf(readDraft(q('went=yes&sig=0'), ON), ON)).toEqual(['shift', 'place', 'check']);
		expect(stepsOf(readDraft(q('went=yes&sig=1'), ON), ON)).toEqual(['shift', 'sheets', 'place', 'check']);
		expect(stepsOf(readDraft(q('went=place'), ON), ON)).toEqual(['shift', 'place', 'check']);
		expect(stepsOf(readDraft(q('went=place&sig=5'), ON), ON)).toEqual(['shift', 'sheets', 'place', 'check']);
		expect(stepsOf(readDraft(q('went=no'), ON), ON)).toEqual(['shift', 'check']);
		const off = { petitionOn: false, nextShift: false };
		expect(stepsOf(readDraft(q('went=yes'), off), off)).toEqual(['shift', 'place', 'check']);
		expect(stepsOf(readDraft(q('went=yes&sig=5'), off), off)).toEqual(['shift', 'place', 'check']);
	});

	test('a step asked for past the first unanswered question falls back to it', () => {
		expect(stepOf('check', readDraft(q('went=yes&sig=3'), ON), ON)).toBe('shift');
		expect(stepOf('place', readDraft(q('went=yes&sig=3&back=bring&blank=enough'), ON), ON)).toBe('sheets');
		expect(stepOf('sheets', readDraft(q('went=yes&sig=3&back=bring&blank=enough'), ON), ON)).toBe('sheets');
		expect(stepOf('place', readDraft(q('went=yes&sig=3&back=bring&blank=enough&checked=ok'), ON), ON)).toBe('place');
		expect(stepOf('sheets', readDraft(q('went=yes&sig=0&blank=enough'), ON), ON)).toBe('place');
		expect(stepOf('place', readDraft(q('went=no'), ON), ON)).toBe('check');
		expect(stepOf('nonsense', readDraft(q(''), ON), ON)).toBe('shift');
		expect(stepOf(null, readDraft(q(full), ON), ON)).toBe('shift');
		// An old step name in an address reads as the first step.
		expect(stepOf('went', readDraft(q(full), ON), ON)).toBe('shift');
		expect(gapOf(readDraft(q(full), ON), ON)).toBe('check');
	});

	test('Next and Back walk the steps', () => {
		const d = readDraft(q(full), ON);
		expect(nextStep('shift', d, ON)).toBe('sheets');
		expect(nextStep('sheets', d, ON)).toBe('place');
		expect(nextStep('place', d, ON)).toBe('check');
		expect(prevStep('check', d, ON)).toBe('place');
		expect(prevStep('place', d, ON)).toBe('sheets');
		expect(prevStep('sheets', d, ON)).toBe('shift');
		expect(prevStep('shift', d, ON)).toBeNull();
		const zero = readDraft(q('went=yes&sig=0&blank=enough&place=good'), ON);
		expect(nextStep('shift', zero, ON)).toBe('place');
		expect(prevStep('place', zero, ON)).toBe('shift');
		const no = readDraft(q('went=no'), ON);
		expect(nextStep('shift', no, ON)).toBe('check');
		expect(prevStep('check', no, ON)).toBe('shift');
	});

	test("each step's problem is the mockup's words", () => {
		const at = (step: Parameters<typeof problemAt>[0], s: string, shape = ON) => problemAt(step, readDraft(q(s), shape), shape);
		expect(at('shift', '')).toBe('Pick one answer.');
		expect(at('shift', 'went=time')).toBe('Pick one answer.');
		// Somewhere else needs a place: from the list, or typed.
		expect(at('shift', 'went=place')).toBe('Pick where you went, or type the place.');
		expect(at('shift', 'went=place&instead=Test+Plaza&sig=0&blank=enough')).toBeNull();
		expect(at('shift', 'went=place&insteadOther=Metro+Center&sig=0&blank=enough')).toBeNull();
		// The signed-sheets questions ask on the same page, after Did you go, with the petition on.
		expect(at('shift', 'went=place&instead=Test+Plaza')).toBe(MISSING.signatures);
		expect(at('shift', 'went=yes')).toBe('Type how many signatures you got. A guess is fine.');
		expect(at('shift', 'went=yes&sig=3')).toBe('Pick how the signed sheets get back to us.');
		expect(at('shift', 'went=yes&sig=0')).toBe('Say whether you have blank sheets left.');
		expect(at('shift', 'went=yes&sig=0', { petitionOn: true, nextShift: false })).toBeNull();
		expect(at('shift', 'went=yes&sig=0&blank=more')).toBe('Type how many sheets you would like.');
		expect(at('shift', 'went=yes&sig=0&blank=more&n=2')).toBe('Pick how you want to get them.');
		expect(at('shift', 'went=yes&sig=0&blank=more&n=2&how=pickup')).toBeNull();
		// Your sheets asks when petition is on, went yes/place, and sig > 0.
		expect(at('sheets', 'went=yes&sig=3&back=bring&blank=enough')).toBe('Say whether you checked every sheet.');
		expect(at('sheets', 'went=yes&sig=3&back=bring&blank=enough&checked=flag')).toBe("Say what you couldn't fix.");
		expect(at('sheets', 'went=yes&sig=3&back=bring&blank=enough&checked=ok')).toBeNull();
		expect(at('sheets', 'went=yes&sig=3&back=bring&blank=enough&checked=flag&flag=Missing+date')).toBeNull();
		expect(at('sheets', 'went=yes&sig=0&blank=enough')).toBeNull();
		// No needs nothing more; with the petition off, Yes needs nothing more.
		expect(at('shift', 'went=no')).toBeNull();
		expect(at('shift', 'went=yes', { petitionOn: false, nextShift: false })).toBeNull();
		expect(at('place', 'went=yes')).toBe('Pick one answer about the place.');
		expect(at('place', 'went=yes&place=no')).toBeNull();
	});

	test('a choice clears what hung off the old one', () => {
		const d = readDraft(q('went=yes&sig=3&back=bring&blank=more&n=2&how=pickup&place=time&time=Noon'), ON);
		// Did you go is radio buttons sent with Next (B17): a went choice key changes nothing, and readDraft tidies.
		expect(applySet(d, 'went:no')).toEqual(d);
		expect(readDraft(q('went=no&sig=3&back=bring&place=time&time=Noon'), ON)).toMatchObject({ went: 'no', sig: null, back: null, place: null, time: null });
		expect(applySet(d, 'blank:enough')).toMatchObject({ blank: 'enough', n: null, how: null });
		expect(applySet(d, 'place:good')).toMatchObject({ place: 'good', time: null });
		// Anything else changes nothing.
		expect(applySet(d, 'went:maybe')).toEqual(d);
		expect(applySet(d, 'sig:9')).toEqual(d);
		expect(applySet(d, null)).toEqual(d);
	});

	test('complete answers make the FollowUp Send takes; anything missing makes none', () => {
		expect(toFollowUp(readDraft(q(full), ON), ON)).toEqual({
			went: 'yes',
			instead: null,
			elsewhere: null,
			signatures: 34,
			back: 'pickup',
			blank: { count: 3, how: 'dropoff' },
			flag: null,
			place: 'time',
			time: 'evenings',
			note: 'By the doors'
		});
		expect(
			toFollowUp(readDraft(q('went=yes&sig=34&back=pickup&blank=enough&checked=flag&flag=Missing+date&place=good'), ON), ON)
		).toMatchObject({ flag: 'Missing date' });
		expect(
			toFollowUp(readDraft(q('went=place&insteadOther=Metro+Center&sig=5&back=bring&blank=enough&checked=ok&place=good'), ON), ON)
		).toMatchObject({
			went: 'place',
			instead: null,
			elsewhere: 'Metro Center',
			flag: null
		});
		expect(
			toFollowUp(readDraft(q('went=place&instead=Test+Plaza&sig=5&back=bring&blank=enough&checked=ok&place=good'), ON, ['Test Plaza']), ON)
		).toMatchObject({
			went: 'place',
			instead: 'Test Plaza',
			elsewhere: null,
			flag: null
		});
		expect(toFollowUp(readDraft(q('went=no&sig=3'), ON), ON)).toEqual({
			went: 'no',
			instead: null,
			elsewhere: null,
			signatures: null,
			back: null,
			blank: null,
			flag: null,
			place: null,
			time: null,
			note: null
		});
		expect(toFollowUp(readDraft(q('went=yes&sig=0&blank=enough&place=no'), ON), ON)).toMatchObject({
			signatures: 0,
			back: null,
			blank: 'enough',
			flag: null
		});
		expect(toFollowUp(readDraft(q('went=yes&sig=3&back=bring&blank=enough&place=good'), ON), ON)).toBeNull();
		expect(toFollowUp(readDraft(q('went=yes&sig=3&back=bring&blank=enough&checked=flag&place=good'), ON), ON)).toBeNull();
		expect(toFollowUp(readDraft(q('went=yes&sig=3&back=bring&blank=enough&checked=ok'), ON), ON)).toBeNull();
		expect(toFollowUp(readDraft(q('went=yes&place=good'), { petitionOn: false, nextShift: false }), { petitionOn: false, nextShift: false })).toMatchObject({ signatures: null, flag: null, place: 'good' });
	});
});

describe('the fresh start for reports (B16, 2026-12-12)', () => {
	test('a shift dated before 11 December 2026 is past asking for, once that day has come', () => {
		expect(REPORTS_FROM).toBe('2026-12-11');
		expect(beforeReportsFrom('2026-12-10', '2026-12-12')).toBe(true);
		expect(beforeReportsFrom('2026-11-29', '2026-12-11')).toBe(true);
		expect(beforeReportsFrom('2026-12-11', '2026-12-12')).toBe(false);
		expect(beforeReportsFrom('2026-12-12', '2026-12-12')).toBe(false);
		// Before the fresh start began, every shift was asked about.
		expect(beforeReportsFrom('2026-12-09', '2026-12-10')).toBe(false);
	});

	test('wentElsewhere: a Places name, or a typed place in the note', () => {
		expect(wentElsewhere({ went_instead_to: 'Test Plaza', note: null })).toBe(true);
		expect(wentElsewhere({ went_instead_to: null, note: 'Went instead to: Metro Center · Shady' })).toBe(true);
		expect(wentElsewhere({ went_instead_to: null, note: 'Shady. Went instead to: nowhere' })).toBe(false);
		expect(wentElsewhere({ went_instead_to: null, note: null })).toBe(false);
	});

	test('hasFlaggedSheets: detects Sheets flagged part in the note', () => {
		expect(hasFlaggedSheets({ note: 'Sheets flagged: Missing signer date' })).toBe(true);
		expect(hasFlaggedSheets({ note: 'Went instead to: Metro Center · Better time: Mornings · Shady · Sheets flagged: Smudged' })).toBe(true);
		expect(hasFlaggedSheets({ note: 'Better time: Mornings · Shady' })).toBe(false);
		expect(hasFlaggedSheets({ note: null })).toBe(false);
	});
});
