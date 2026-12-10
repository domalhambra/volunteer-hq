import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Page from '../src/routes/+page.svelte';
import { elements } from './helpers/html';

describe('home page', () => {
	it('names the app and links to Google sign-in', () => {
		const body = render(Page).body.replace(/<!--[^>]*-->/g, '');
		expect(body).toContain('Volunteer HQ');
		const signIn = elements(body, 'a').find((a) => a.text === 'Sign in with Google');
		expect(signIn?.attrs.href).toBe('/sign-in');
	});
});
