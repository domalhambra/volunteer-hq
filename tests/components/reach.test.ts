import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Reach from '../../src/lib/components/Reach.svelte';

describe('Reach', () => {
	it('encodes the email in the mailto link, so an address read from the workbook cannot add headers', () => {
		const { body } = render(Reach, { props: { phone: '2025550101', email: 'a@b.org?bcc=x', name: 'Avery Example' } });
		expect(body).toContain('href="mailto:a%40b.org%3Fbcc%3Dx"');
		expect(body).not.toContain('mailto:a@b.org?bcc');
	});

	it('still links an ordinary address', () => {
		const { body } = render(Reach, { props: { phone: null, email: 'avery@example.org', name: 'Avery Example' } });
		expect(body).toContain('href="mailto:avery%40example.org"');
	});
});
