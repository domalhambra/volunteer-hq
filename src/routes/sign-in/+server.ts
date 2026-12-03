import { redirect } from '@sveltejs/kit';
import { generateCodeVerifier, generateState } from 'arctic';
import type { RequestHandler } from './$types';
import { GOOGLE_SCOPES, googleClient } from '../../lib/server/auth/google';

const TEN_MINUTES = 10 * 60;

export const GET: RequestHandler = ({ cookies }) => {
	const state = generateState();
	const verifier = generateCodeVerifier();
	const url = googleClient().createAuthorizationURL(state, verifier, GOOGLE_SCOPES);
	const options = {
		path: '/',
		httpOnly: true,
		secure: true,
		sameSite: 'lax',
		maxAge: TEN_MINUTES
	} as const;
	cookies.set('vhq_oauth_state', state, options);
	cookies.set('vhq_oauth_verifier', verifier, options);
	// Kit 3 refuses an external redirect unless its origin is allowed. Only Google's is.
	redirect(302, url.toString(), { external: ['https://accounts.google.com'] });
};
