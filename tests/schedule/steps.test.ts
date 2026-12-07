import { describe, expect, it } from 'vitest';
import { STEPS, isStep, stepOf } from '../../src/lib/schedule/steps';
import { LATE } from '../../src/lib/schedule/custody';

describe('steps', () => {
	it('lists the four steps in order with their names', () => {
		expect(STEPS.map((s) => s.slug)).toEqual(['before', 'confirm', 'remind', 'after']);
		expect(STEPS.map((s) => s.name)).toEqual([
			'Before Booking: Send Onboarding Form, Ask About Sheets',
			'Confirmation: After Booking',
			'Reminder: The Day Before',
			'After-Shift: How Did It Go?'
		]);
		expect(STEPS.map((s) => s.emails)).toEqual([
			'onboarding forms and sheets questions',
			'confirmations',
			'reminders',
			'after-shift emails'
		]);
	});

	it('maps a message kind to its step', () => {
		expect(stepOf('setup')).toBe('before');
		expect(stepOf('sheets')).toBe('before');
		expect(stepOf('booked')).toBe('confirm');
		expect(stepOf('changed')).toBe('confirm');
		expect(stepOf('reminder')).toBe('remind');
		expect(stepOf('report')).toBe('after');
		expect(stepOf('ask')).toBeNull();
		expect(stepOf('free')).toBeNull();
	});

	it('knows a step slug', () => {
		expect(isStep('after')).toBe(true);
		expect(isStep('nope')).toBe(false);
	});

	it('asks for a report for 5 days', () => {
		expect(LATE.reportAskDays).toBe(5);
	});
});
