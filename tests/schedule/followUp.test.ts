import { describe, expect, test } from 'vitest';
import {
	applySet,
	draftQuery,
	gapOf,
	MISSING,
	nextStep,
	OTHER_PLACE,
	prevStep,
	problemAt,
	readDraft,
	stepOf,
	stepsOf,
	toFollowUp,
	type Shape
} from '../../src/lib/schedule/followUp';

const ON: Shape = { petitionOn: true, nextShift: true };
const q = (s: string) => new URLSearchParams(s);
const full = 'went=yes&sig=34&back=pickup&blank=more&n=3&how=dropoff&place=time&time=evenings&note=By+the+doors';

describe('the follow-up answers in the address (spec 6, 4.3 pattern)', () => {
	test('a full answer reads back the same, and writes the same address', () => {
		const d = readDraft(q(full), ON);
		expect(d).toEqual({
			went: 'yes',
			what: null,
			instead: null,
			insteadOther: null,
			sig: 34,
			back: 'pickup',
			blank: 'more',
			n: 3,
			how: 'dropoff',
			place: 'time',
			time: 'evenings',
			note: 'By the doors'
		});
		expect(readDraft(new URLSearchParams(draftQuery(d)), ON)).toEqual(d);
	});

	test('an answer that does not fit the question before it is dropped', () => {
		// "What time did you go?" only with "at a different time"; instead only with "at a different place".
		expect(readDraft(q(`went=yes&what=x&instead=Test+Plaza&insteadOther=Metro&place=good&time=y`), ON)).toMatchObject({
			what: null,
			instead: null,
			insteadOther: null,
			time: null
		});
		expect(readDraft(q('went=time&what=2+pm+to+4+pm&instead=Test+Plaza&place=time&time=Mornings'), ON)).toMatchObject({
			what: '2 pm to 4 pm',
			instead: null,
			time: 'Mornings'
		});
		expect(readDraft(q('went=place&what=2+pm&instead=Test+Plaza&insteadOther=Metro'), ON, ['Test Plaza'])).toMatchObject({
			what: null,
			instead: 'Test Plaza',
			insteadOther: null
		});
		expect(readDraft(q(`went=place&instead=${OTHER_PLACE}&insteadOther=Metro+Center`), ON, ['Test Plaza'])).toMatchObject({
			instead: OTHER_PLACE,
			insteadOther: 'Metro Center'
		});
		// Place not in the group's list is dropped when places are checked.
		expect(readDraft(q('went=place&instead=Unknown+Place'), ON, ['Test Plaza']).instead).toBeNull();
		// No: nothing past Did you go.
		expect(readDraft(q(`went=no&${full.slice('went=yes&'.length)}`), ON)).toEqual({
			went: 'no',
			what: null,
			instead: null,
			insteadOther: null,
			sig: null,
			back: null,
			blank: null,
			n: null,
			how: null,
			place: null,
			time: null,
			note: null
		});
		// No signatures: no way back. Enough sheets: no count.
		expect(readDraft(q('went=yes&sig=0&back=pickup&blank=enough&n=3&how=pickup'), ON)).toMatchObject({ sig: 0, back: null, blank: 'enough', n: null, how: null });
		// No other shift ahead: no blank-sheets question. Petition off: no Sheets step at all.
		expect(readDraft(q(full), { petitionOn: true, nextShift: false })).toMatchObject({ blank: null, n: null, how: null, sig: 34 });
		expect(readDraft(q(full), { petitionOn: false, nextShift: true })).toMatchObject({ sig: null, back: null, blank: null, place: 'time' });
	});

	test('a tampered address reads as unanswered, never as an error', () => {
		const d = readDraft(q('went=maybe&sig=-4&back=post&blank=lots&place=great&n=abc'), ON);
		expect(d).toMatchObject({ went: null, sig: null, back: null, blank: null, place: null, n: null });
		expect(readDraft(q('went=yes&sig=10001'), ON).sig).toBeNull();
		expect(readDraft(q('went=yes&sig=3&back=pickup&blank=more&n=501&how=pickup'), ON).n).toBeNull();
		expect(readDraft(q(`went=yes&note=${'x'.repeat(2000)}`), ON).note).toHaveLength(500);
	});

	test('the steps: three and Check and send; two after No; the place only with the petition off', () => {
		expect(stepsOf(readDraft(q('went=yes'), ON), ON)).toEqual(['went', 'sheets', 'place', 'check']);
		expect(stepsOf(readDraft(q('went=no'), ON), ON)).toEqual(['went', 'check']);
		const off = { petitionOn: false, nextShift: false };
		expect(stepsOf(readDraft(q('went=yes'), off), off)).toEqual(['went', 'place', 'check']);
	});

	test('a step asked for past the first unanswered question falls back to it', () => {
		expect(stepOf('check', readDraft(q('went=yes&sig=3'), ON), ON)).toBe('sheets');
		expect(stepOf('place', readDraft(q('went=yes&sig=3&back=bring&blank=enough'), ON), ON)).toBe('place');
		expect(stepOf('sheets', readDraft(q('went=no'), ON), ON)).toBe('check');
		expect(stepOf('nonsense', readDraft(q(''), ON), ON)).toBe('went');
		expect(stepOf(null, readDraft(q(full), ON), ON)).toBe('went');
		expect(gapOf(readDraft(q(full), ON), ON)).toBe('check');
	});

	test('Next and Back walk the steps', () => {
		const d = readDraft(q(full), ON);
		expect(nextStep('went', d, ON)).toBe('sheets');
		expect(nextStep('sheets', d, ON)).toBe('place');
		expect(nextStep('place', d, ON)).toBe('check');
		expect(prevStep('check', d, ON)).toBe('place');
		expect(prevStep('went', d, ON)).toBeNull();
		const no = readDraft(q('went=no'), ON);
		expect(nextStep('went', no, ON)).toBe('check');
		expect(prevStep('check', no, ON)).toBe('went');
	});

	test("each step's problem is the mockup's words", () => {
		const at = (step: Parameters<typeof problemAt>[0], s: string, shape = ON) => problemAt(step, readDraft(q(s), shape), shape);
		expect(at('went', '')).toBe('Pick one answer.');
		expect(at('went', 'went=time')).toBeNull();
		expect(at('went', 'went=place')).toBe(MISSING.instead);
		expect(at('went', `went=place&instead=${OTHER_PLACE}`)).toBe(MISSING.insteadOther);
		expect(at('went', 'went=place&instead=Test+Plaza')).toBeNull();
		expect(at('went', `went=place&instead=${OTHER_PLACE}&insteadOther=Metro+Center`)).toBeNull();
		expect(at('sheets', 'went=yes')).toBe('Type how many signatures you got. A guess is fine.');
		expect(at('sheets', 'went=yes&sig=3')).toBe('Pick how the signed sheets get back to us.');
		expect(at('sheets', 'went=yes&sig=0')).toBe('Say whether you have blank sheets left.');
		expect(at('sheets', 'went=yes&sig=0', { petitionOn: true, nextShift: false })).toBeNull();
		expect(at('sheets', 'went=yes&sig=0&blank=more')).toBe('Type how many sheets you would like.');
		expect(at('sheets', 'went=yes&sig=0&blank=more&n=2')).toBe('Pick how you want to get them.');
		expect(at('sheets', 'went=yes&sig=0&blank=more&n=2&how=pickup')).toBeNull();
		expect(at('place', 'went=yes')).toBe('Pick one answer about the place.');
		expect(at('place', 'went=yes&place=no')).toBeNull();
	});

	test('a choice clears what hung off the old one', () => {
		const d = readDraft(q('went=time&what=Later&sig=3&back=bring&blank=more&n=2&how=pickup&place=time&time=Noon'), ON);
		expect(applySet(d, 'went:yes')).toMatchObject({ went: 'yes', what: null, sig: 3 });
		expect(applySet(d, 'went:no')).toMatchObject({ went: 'no', sig: null, back: null, blank: null, place: null });
		const dp = readDraft(q(`went=place&instead=${OTHER_PLACE}&insteadOther=Metro&sig=3`), ON);
		expect(applySet(dp, 'went:time')).toMatchObject({ went: 'time', instead: null, insteadOther: null, sig: 3 });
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
			what: null,
			instead: null,
			signatures: 34,
			back: 'pickup',
			blank: { count: 3, how: 'dropoff' },
			place: 'time',
			time: 'evenings',
			note: 'By the doors'
		});
		expect(toFollowUp(readDraft(q(`went=place&instead=${OTHER_PLACE}&insteadOther=Metro+Center&sig=5&back=bring&blank=enough&place=good`), ON), ON)).toMatchObject({
			went: 'place',
			instead: 'Metro Center'
		});
		expect(toFollowUp(readDraft(q('went=no&sig=3'), ON), ON)).toEqual({
			went: 'no',
			what: null,
			instead: null,
			signatures: null,
			back: null,
			blank: null,
			place: null,
			time: null,
			note: null
		});
		expect(toFollowUp(readDraft(q('went=yes&sig=0&blank=enough&place=no'), ON), ON)).toMatchObject({ signatures: 0, back: null, blank: 'enough' });
		expect(toFollowUp(readDraft(q('went=yes&sig=3&back=bring&blank=enough'), ON), ON)).toBeNull();
		expect(toFollowUp(readDraft(q('went=yes&place=good'), { petitionOn: false, nextShift: false }), { petitionOn: false, nextShift: false })).toMatchObject({ signatures: null, place: 'good' });
	});
});
