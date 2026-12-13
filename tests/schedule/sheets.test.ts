import { describe, expect, test } from 'vitest';
import {
	returnDefault,
	returnLine,
	reportLine,
	reportNext,
	sheetLine,
	volunteerSheetLine,
	sheetsGaps,
	sheetTag,
	whatHappensNext,
	wayBackWords,
	type PlanLike
} from '../../src/lib/schedule/sheets';
import type { ReportReturn, ReturnHow, SheetHas } from '../../src/lib/server/db/schema';

const plan = (over: Partial<PlanLike> = {}): PlanLike => ({
	has: null,
	sheets: null,
	deliver_to: null,
	want_by: null,
	pickup_at: null,
	giver_day: null,
	return_how: null,
	return_where: null,
	...over
});

describe('sheetLine', () => {
	test('sheetLine words every answer', () => {
		expect(sheetLine(plan({ has: 'have', sheets: 20 }), '2026-12-01')).toBe('Has sheets, about 20');
		expect(sheetLine(plan({ has: 'have' }), '2026-12-01')).toBe('Has sheets');
		expect(sheetLine(plan({ has: 'print', sheets: 15 }), '2026-12-01')).toBe('Prints their own, about 15');
		expect(
			sheetLine(plan({ has: 'pickup', sheets: 30, pickup_at: 'office front desk' }), '2026-12-01')
		).toBe('Will pick up 30 sheets, office front desk');
		expect(
			sheetLine(plan({ has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE' }), '2026-12-01')
		).toBe('Needs a drop-off, 40 sheets, 12 Sample St NE');
		expect(sheetLine(plan({ has: 'unsure' }), '2026-12-01')).toBe('No answer yet');
		expect(sheetLine(null, '2026-12-01')).toBe('No answer yet');
	});

	test('a drop-off line names the day wanted', () => {
		// 2026-12-10 is a Thursday.
		expect(
			sheetLine(
				plan({ has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE', want_by: '2026-12-10' }),
				'2026-12-01'
			)
		).toBe('Needs a drop-off, 40 sheets, 12 Sample St NE, by Thursday');
	});

	test('a pickup line names the day the spot sets them aside, once assigned, and no time', () => {
		// 2026-12-11 is a Friday.
		const line = sheetLine(
			plan({ has: 'pickup', sheets: 30, pickup_at: 'office front desk', giver_day: '2026-12-11' }),
			'2026-12-01'
		);
		expect(line).toBe('Will pick up 30 sheets, office front desk, Friday');
		expect(sheetLine(plan({ has: 'pickup', sheets: 30, pickup_at: 'office front desk' }), '2026-12-01')).toBe(
			'Will pick up 30 sheets, office front desk'
		);
	});
});

describe('volunteerSheetLine (B7, 2026-12-12)', () => {
	// 2026-12-12 is a Saturday: the deadline is the shift's day.
	const shiftDay = '2026-12-12';
	const off = { inHand: false, scheduled: false };
	test('a drop-off asked for, in the volunteer voice', () => {
		expect(volunteerSheetLine(plan({ has: 'dropoff', sheets: 4 }), shiftDay, off)).toBe(
			'You need 4 petition sheets by Saturday. You asked for a drop-off. We will message you to schedule it.'
		);
	});
	test('a pickup asked for', () => {
		expect(volunteerSheetLine(plan({ has: 'pickup', sheets: 4 }), shiftDay, off)).toBe(
			"You need 4 petition sheets by Saturday. You'll pick them up. We will message you with a time and place."
		);
	});
	test('once the Sheet log shows it scheduled: no date, just that it is scheduled', () => {
		expect(volunteerSheetLine(plan({ has: 'dropoff', sheets: 4 }), shiftDay, { inHand: false, scheduled: true })).toBe('You need 4 petition sheets by Saturday. Drop-off is scheduled.');
		expect(volunteerSheetLine(plan({ has: 'pickup', sheets: 1 }), shiftDay, { inHand: false, scheduled: true })).toBe('You need 1 petition sheet by Saturday. Pickup is scheduled.');
	});
	test('their own sheets, or sheets that reached them', () => {
		expect(volunteerSheetLine(plan({ has: 'have' }), shiftDay, off)).toBe('You have your own petition sheets. Bring them to your shift, with a pen.');
		expect(volunteerSheetLine(plan({ has: 'print' }), shiftDay, off)).toBe('You have your own petition sheets. Bring them to your shift, with a pen.');
		expect(volunteerSheetLine(plan({ has: 'dropoff', sheets: 4 }), shiftDay, { inHand: true, scheduled: false })).toBe('You have your petition sheets. Bring them to your shift, with a pen.');
		expect(volunteerSheetLine(null, shiftDay, { inHand: true, scheduled: false })).toBe('You have your petition sheets. Bring them to your shift, with a pen.');
	});
	test('no answer yet asks for one', () => {
		expect(volunteerSheetLine(null, shiftDay, off)).toBe('Tell us if you have petition sheets for this shift.');
		expect(volunteerSheetLine(plan({ has: 'unsure' }), shiftDay, off)).toBe('Tell us if you have petition sheets for this shift.');
	});
	test('a count left blank still reads', () => {
		expect(volunteerSheetLine(plan({ has: 'pickup' }), shiftDay, off)).toBe("You need petition sheets by Saturday. You'll pick them up. We will message you with a time and place.");
	});
});

describe('returnLine', () => {
	test('returnLine words every way back', () => {
		expect(returnLine('pickup', '12 Sample St NE')).toBe('After: pick up from 12 Sample St NE');
		expect(returnLine('dropoff', 'office front desk')).toBe('After: drops them at the office front desk');
		expect(returnLine('handover', null)).toBe('After: hands them to the organizer at the shift');
		expect(returnLine('later', null)).toBe('After: decides after the shift');
		expect(returnLine('keep', null, 'Tuesday')).toBe("After: keeps them for Tuesday's shift");
		expect(returnLine('unsure', null)).toBe('After: not sure yet');
		expect(returnLine('none', null)).toBeNull();
		expect(returnLine(null, null)).toBeNull();
	});
});

describe('returnDefault', () => {
	test('the return default follows how the sheets came', () => {
		expect(returnDefault({ has: 'dropoff', deliver_to: '12 Sample St NE', pickup_at: null })).toEqual({
			how: 'pickup',
			where: '12 Sample St NE'
		});
		expect(returnDefault({ has: 'pickup', deliver_to: null, pickup_at: 'Office front desk' })).toEqual({
			how: 'dropoff',
			where: 'Office front desk'
		});
		expect(returnDefault({ has: 'pickup', deliver_to: null, pickup_at: null })).toEqual({
			how: 'dropoff',
			where: null
		});
		expect(returnDefault({ has: 'have', deliver_to: null, pickup_at: null })).toEqual({
			how: 'later',
			where: null
		});
		expect(returnDefault({ has: 'print', deliver_to: null, pickup_at: null })).toEqual({
			how: 'later',
			where: null
		});
		expect(returnDefault({ has: 'unsure', deliver_to: null, pickup_at: null })).toEqual({
			how: 'later',
			where: null
		});
		expect(returnDefault({ has: null, deliver_to: null, pickup_at: null })).toEqual({
			how: 'later',
			where: null
		});
	});
});

describe('sheetTag', () => {
	const base = {
		assigned: false,
		delivered: false,
		setupOnFile: true,
		hasAddress: true,
		shiftDate: '2026-12-10',
		today: '2026-12-01'
	};

	test('a tag turns red three days before the shift with no giver', () => {
		expect(sheetTag({ ...base, plan: null, shiftDate: '2026-12-04' })).toEqual({
			words: 'Shift soon, no sheets',
			tone: 'act'
		});
		expect(sheetTag({ ...base, plan: null, shiftDate: '2026-12-05' })).toEqual({
			words: 'No sheets assigned',
			tone: 'ask'
		});
	});

	test('the ready, set and ask tags', () => {
		expect(sheetTag({ ...base, plan: plan({ has: 'print' }) })).toEqual({
			words: 'Prints their own',
			tone: 'ready'
		});
		expect(
			sheetTag({ ...base, plan: plan({ has: 'dropoff', return_how: 'pickup' }), delivered: true })
		).toEqual({ words: 'Sheets delivered', tone: 'ready' });
		expect(sheetTag({ ...base, plan: plan({ has: 'pickup' }) })).toEqual({
			words: 'Will pick up',
			tone: 'set'
		});
		expect(sheetTag({ ...base, plan: plan({ has: 'dropoff' }) })).toEqual({
			words: 'Needs a drop-off',
			tone: 'set'
		});
		expect(
			sheetTag({ ...base, plan: plan({ has: 'dropoff' }), delivered: true })
		).toEqual({ words: 'No return plan', tone: 'ask' });
	});

	test('once someone is named to bring or hand over the sheets, the tag says Sheets assigned (B2)', () => {
		expect(sheetTag({ ...base, plan: plan({ has: 'dropoff' }), assigned: true })).toEqual({ words: 'Sheets assigned', tone: 'set' });
		expect(sheetTag({ ...base, plan: plan({ has: 'pickup' }), assigned: true })).toEqual({ words: 'Sheets assigned', tone: 'set' });
	});

	test('Onboarding form not on file and No address are red', () => {
		expect(sheetTag({ ...base, plan: plan({ has: 'dropoff' }), setupOnFile: false })).toEqual({
			words: 'Onboarding form not on file',
			tone: 'act'
		});
		expect(sheetTag({ ...base, plan: plan({ has: 'dropoff' }), hasAddress: false })).toEqual({
			words: 'No address',
			tone: 'act'
		});
		// Moved groups pass null: no Onboarding form to miss.
		expect(sheetTag({ ...base, plan: plan({ has: 'pickup' }), setupOnFile: null })).toEqual({
			words: 'Will pick up',
			tone: 'set'
		});
	});

	test('Says they have sheets is limonite until assigned', () => {
		expect(sheetTag({ ...base, plan: plan({ has: 'have' }) })).toEqual({
			words: 'Says they have sheets',
			tone: 'ask'
		});
		expect(sheetTag({ ...base, plan: plan({ has: 'have' }), assigned: true })).toEqual({
			words: 'Sheets delivered',
			tone: 'ready'
		});
	});
});

describe('sheetsGaps', () => {
	test('the gaps name what Lea needs on record, in order', () => {
		const none = { sheets: null, deliverTo: null, phone: null, email: null };
		expect(sheetsGaps({ ...none, setupOnFile: null, synced: true })).toEqual([
			'No sheet count.',
			'No address to deliver to.',
			'No phone or email.',
			'Onboarding form not on file.'
		]);
		expect(sheetsGaps({ ...none, setupOnFile: null, synced: false })).toEqual([
			'No sheet count.',
			'No address to deliver to.',
			'No phone or email.'
		]);
		expect(
			sheetsGaps({ sheets: 20, deliverTo: '12 Sample St NE', phone: null, email: 'a@example.com', setupOnFile: true, synced: true })
		).toEqual([]);
	});
});

describe('reportNext', () => {
	const r = (over: Partial<NonNullable<Parameters<typeof reportNext>[0]>> = {}) => ({
		went: 'yes' as const,
		signatures: null,
		return_how: null,
		finished: false,
		...over
	});

	test('the first screen asks if they went', () => {
		expect(reportNext(null, false, true)).toBe('went');
		expect(reportNext(r({ went: null }), false, true)).toBe('went');
	});

	test('report steps: count and back are skipped with the petition off', () => {
		expect(reportNext(r(), false, true)).toBe('count');
		expect(reportNext(r(), false, false)).toBe('place');
		expect(reportNext(r({ signatures: 12 }), false, true)).toBe('place');
		expect(reportNext(r({ signatures: 12 }), false, true, 'place')).toBe('back');
		expect(reportNext(r({ signatures: 12, return_how: 'pickup' }), false, true, 'back')).toBe('thanks');
		expect(reportNext(r({ signatures: 0 }), false, true, 'place')).toBe('thanks');
		expect(reportNext(r({ went: 'no' }), false, false)).toBe('thanks');
		// A skipped place step is not asked again.
		expect(reportNext(r({ signatures: 5, finished: true }), false, true)).toBe('thanks');
	});

	test('got none and holding sheets goes to the blank sheets question', () => {
		expect(reportNext(r({ signatures: 0 }), true, true, 'place')).toBe('blank');
		expect(reportNext(r({ signatures: 0 }), true, true, 'blank')).toBe('thanks');
		expect(reportNext(r({ went: 'no' }), true, true)).toBe('blank');
		expect(reportNext(r({ went: 'no' }), false, true)).toBe('thanks');
	});

	test('with the petition off, a skipped place step ends at thanks', () => {
		expect(reportNext(r(), true, false, 'place')).toBe('thanks');
	});
});

describe('words', () => {
	test('way back words name each way', () => {
		const first = 'Your organizer plans the pickup and tells you who is coming.';
		expect(wayBackWords('pickup', first)).toBe(first);
		expect(wayBackWords('dropoff', first, 'office front desk')).toBe(
			'Bring them to the office front desk when you said.'
		);
		expect(wayBackWords('dropoff', first)).toBe('Bring them to the place you chose, when you said.');
		expect(wayBackWords('handover', first)).toBe('Your organizer checks with the person who has them.');
		expect(wayBackWords('keep', first, null, 'Tuesday')).toBe(
			'Bring them to your shift on Tuesday. We ask again after it.'
		);
		expect(wayBackWords('keep', first)).toBe('Bring them to your next shift. We ask again after it.');
		expect(wayBackWords('unsure', first)).toBe('Your organizer will contact you about getting them back.');
		expect(wayBackWords('none', first)).toBe('Nothing to bring back. Thank you.');
	});

	test('giving blank sheets back goes to the way-back rows', () => {
		const base = { went: 'yes' as const, signatures: 0, return_how: null, finished: false };
		expect(reportNext({ ...base, giveBack: true }, true, true, 'blank')).toBe('back');
		expect(reportNext({ ...base, giveBack: false }, true, true, 'blank')).toBe('thanks');
		expect(reportNext({ ...base, giveBack: true }, true, true, 'back')).toBe('thanks');
	});

	test('what happens next is worded from the sign-up answer', () => {
		expect(whatHappensNext('have')).toBe('You have sheets: bring them, and a pen.');
		expect(whatHappensNext('print')).toBe('You print your own: bring them all back after, used or not.');
		expect(whatHappensNext('pickup')).toBe("You'll hear from us soon to schedule pickup.");
		expect(whatHappensNext('dropoff')).toBe("You'll hear from us soon to schedule drop-off.");
		const none =
			'Before your first shift: your organizer gets petition sheets to you and tells you where to meet.';
		expect(whatHappensNext('unsure')).toBe(none);
		expect(whatHappensNext(null)).toBe(none);
	});

	test('no word sheets.ts builds carries an em dash', () => {
		const HAS: (SheetHas | null)[] = ['have', 'print', 'pickup', 'dropoff', 'unsure', null];
		const RETURNS: ReportReturn[] = ['pickup', 'dropoff', 'handover', 'keep', 'none', 'unsure'];
		const HOWS: (ReturnHow | ReportReturn | null)[] = ['later', ...RETURNS, null];
		const built: string[] = [];
		for (const has of HAS) {
			for (const full of [true, false]) {
				const p = plan(full ? { has, sheets: 30, deliver_to: '12 Sample St NE', want_by: '2026-12-10', pickup_at: 'office front desk', giver_day: '2026-12-11' } : { has });
				built.push(sheetLine(p, '2026-12-01'), volunteerSheetLine(p, '2026-12-12', { inHand: full, scheduled: !full }), volunteerSheetLine(p, '2026-12-12', { inHand: false, scheduled: full }), whatHappensNext(has));
				for (const assigned of [true, false]) {
					for (const delivered of [true, false]) {
						built.push(sheetTag({ plan: p, assigned, delivered, setupOnFile: full ? null : false, hasAddress: full, shiftDate: '2026-12-03', today: '2026-12-01' }).words);
					}
				}
			}
		}
		for (const how of HOWS) built.push(returnLine(how, '12 Sample St NE') ?? '', returnLine(how, null, 'Tuesday') ?? '');
		for (const how of RETURNS) {
			built.push(wayBackWords(how, 'First line.', 'office front desk', 'Tuesday'), wayBackWords(how, 'First line.'));
			for (const went of ['yes', 'no'] as const) {
				const rep = { went, signatures: went === 'yes' ? 34 : null, busy: 'some' as const, go_back: 'maybe' as const, return_how: how, return_where: '12 Sample St NE', return_when: '2025-12-09' };
				built.push(reportLine(rep, { date: '2025-12-06', where: 'Sample Farmers Market' }, '2025-12-08', 'Dana Organizer'));
				built.push(reportLine({ ...rep, return_where: null, return_when: null }, { date: '2025-11-06', where: 'Sample Farmers Market' }, '2025-12-08'));
			}
		}
		built.push(...sheetsGaps({ sheets: null, deliverTo: null, phone: null, email: null, setupOnFile: null, synced: true }));
		expect(built.length).toBeGreaterThan(100);
		for (const w of built) expect(w).not.toContain('\u2014');
	});
});

describe('reportLine (8.2)', () => {
	const r = { went: 'yes' as const, signatures: 34, busy: 'busy' as const, go_back: 'yes' as const, return_how: 'pickup' as const, return_where: '12 Sample St NE', return_when: 'after 5 pm' };
	const shift = { date: '2025-12-06', where: 'Sample Farmers Market' };
	test('the spec line', () => {
		expect(reportLine(r, shift, '2025-12-08')).toBe('Saturday at Sample Farmers Market: went, 34 signatures, busy, worth going back. Way back: pick up from 12 Sample St NE after 5 pm.');
	});
	test('a way back dated as an ISO date reads as date words (B9)', () => {
		expect(reportLine({ ...r, return_where: '17 Sample St NW', return_when: '2025-12-09' }, shift, '2025-12-08')).toContain('Way back: pick up from 17 Sample St NW on Tue Dec 9.');
		expect(reportLine({ ...r, return_how: 'dropoff', return_where: 'office front desk', return_when: '2025-12-09' }, shift, '2025-12-08')).toContain(
			'Way back: drops them at the office front desk, on Tue Dec 9.'
		);
	});
	test('other ways back, a blank report, and an older shift by its date', () => {
		expect(reportLine({ ...r, busy: null, go_back: 'maybe', return_how: 'dropoff', return_where: 'office front desk', return_when: 'Monday' }, shift, '2025-12-08')).toBe(
			'Saturday at Sample Farmers Market: went, 34 signatures, maybe worth going back. Way back: drops them at the office front desk, Monday.'
		);
		expect(reportLine({ ...r, return_how: 'handover', return_where: null, return_when: null }, shift, '2025-12-08', 'Dana Organizer')).toContain('Way back: hands them to Dana Organizer.');
		expect(reportLine({ ...r, went: 'no', signatures: null, busy: null, go_back: null, return_how: 'none', return_where: null, return_when: null }, shift, '2025-12-20')).toBe(
			'Dec 6 at Sample Farmers Market: did not go. Way back: has no sheets.'
		);
		expect(reportLine({ ...r, signatures: 0, return_how: 'keep', return_where: null, return_when: null }, shift, '2025-12-08')).toContain('no signatures');
		expect(reportLine({ ...r, signatures: 0, return_how: 'keep', return_where: null, return_when: null }, shift, '2025-12-08')).toContain('Way back: keeps the blank sheets.');
		expect(reportLine({ ...r, return_how: null }, shift, '2025-12-08')).not.toContain('Way back');
	});
});
