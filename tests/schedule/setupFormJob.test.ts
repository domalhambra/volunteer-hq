import { describe, expect, test } from 'vitest';
import { setupFormJob } from '../../src/lib/schedule/pipeline';

describe('setupFormJob', () => {
	const base = { first: 'Joe', personKey: 'p:joe sample', formLink: true, hasContact: true };

	test('with a form link and a way to reach them: send the form', () => {
		const j = setupFormJob(base);
		expect(j.words).toBe('Send Joe the Onboarding form');
		expect(j.href).toBe('/messages?only=setup%3Ap%3Ajoe%20sample');
		expect(j.note).toBe('Joe needs the Onboarding form on file before a spot.');
	});

	test('no phone or email: still send, and say how', () => {
		const j = setupFormJob({ ...base, hasContact: false });
		expect(j.words).toBe('Send Joe the Onboarding form');
		expect(j.note).toContain('No phone or email yet');
	});

	test('no form link in Settings: add it first', () => {
		const j = setupFormJob({ ...base, formLink: false, hasContact: false });
		expect(j.words).toBe('Add the Onboarding form link');
		expect(j.href).toBe('/settings#setup');
		expect(j.note).toContain('Add the form');
	});
});
