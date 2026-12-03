import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Page from '../src/routes/+page.svelte';

describe('home page', () => {
	it('names the app and links to Google sign-in', () => {
		const body = render(Page).body.replace(/<!--[^>]*-->/g, '');
		expect(body).toContain('Volunteer HQ');
		expect(body).toMatch(/<a[^>]*href="\/sign-in"[^>]*>\s*Sign in with Google\s*<\/a>/);
	});
});
