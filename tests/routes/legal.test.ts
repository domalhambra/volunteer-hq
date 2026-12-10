import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Home from '../../src/routes/+page.svelte';
import Privacy from '../../src/routes/privacy/+page.svelte';
import Terms from '../../src/routes/terms/+page.svelte';

import { textOf } from '../helpers/html';

const text = (page: typeof Home) => render(page).body.replace(/<!--[^>]*-->/g, '');
const CONTACT = 'mailto:badwaterguidance@gmail.com';

describe('the privacy and terms pages', () => {
	it('links both from the home page, which Google checks before publishing sign-in', () => {
		const body = text(Home);
		expect(body).toMatch(/href="\/privacy"[^>]*>Privacy</);
		expect(body).toMatch(/href="\/terms"[^>]*>Terms</);
	});

	it('names who runs the app and how to reach them on both pages', () => {
		for (const page of [Privacy, Terms]) {
			const body = text(page);
			expect(body).toContain('Dom Alhambra');
			expect(body).toContain(CONTACT);
		}
	});

	it('says what Google sign-in gives the app and points to the Limited Use policy', () => {
		const body = text(Privacy);
		expect(body).toContain('your email address');
		expect(body).toContain('Limited Use');
		expect(body).toContain('https://developers.google.com/terms/api-services-user-data-policy');
	});

	it('says how to have information deleted', () => {
		const words = textOf(render(Privacy).body);
		expect(words).toContain(
			'Seeing or deleting your information To see what the app holds about you, correct it or have it deleted, write to badwaterguidance@gmail.com. You will get an answer within 30 days.'
		);
	});

	it('names the District of Columbia as the governing law', () => {
		expect(text(Terms)).toContain('District of Columbia');
	});

	it('uses no em dash on either page', () => {
		for (const page of [Privacy, Terms]) expect(text(page)).not.toContain('\u2014');
	});
});
