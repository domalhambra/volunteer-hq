import { isRedirect } from '@sveltejs/kit';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { GET } from '../../src/routes/sign-in/+server';

const SETTINGS = {
	GOOGLE_CLIENT_ID: 'made-up-client.apps.googleusercontent.com',
	GOOGLE_CLIENT_SECRET: 'made-up-secret',
	ORIGIN: 'https://vhq.example.org'
};

function fakeCookies() {
	const set = new Map<string, string>();
	return { set: (name: string, value: string) => void set.set(name, value), jar: set };
}

describe('GET /sign-in', () => {
	const before: Record<string, string | undefined> = {};
	beforeEach(() => {
		for (const [k, v] of Object.entries(SETTINGS)) {
			before[k] = process.env[k];
			process.env[k] = v;
		}
	});
	afterEach(() => {
		for (const k of Object.keys(SETTINGS)) {
			if (before[k] === undefined) delete process.env[k];
			else process.env[k] = before[k];
		}
	});

	test('redirects to Google sign-in, which Kit 3 allows only for a listed origin', () => {
		const cookies = fakeCookies();
		let thrown: unknown;
		try {
			GET({ cookies } as never);
		} catch (e) {
			thrown = e;
		}
		expect(isRedirect(thrown)).toBe(true);
		const location = new URL((thrown as { location: string }).location);
		expect(location.origin).toBe('https://accounts.google.com');
		expect(location.searchParams.get('redirect_uri')).toBe('https://vhq.example.org/sign-in/callback');
		expect(location.searchParams.get('scope')).toBe('openid email');
		expect([...cookies.jar.keys()].sort()).toEqual(['vhq_oauth_state', 'vhq_oauth_verifier']);
	});
});
