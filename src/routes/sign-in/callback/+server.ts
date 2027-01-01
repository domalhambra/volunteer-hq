import { error, redirect } from '@sveltejs/kit';
import { decodeIdToken } from 'arctic';
import type { RequestHandler } from './$types';
import { googleClient, isOperator, memberForGoogle } from '../../../lib/server/auth/google';
import {
	OPERATOR_COOKIE,
	SESSION_COOKIE,
	SESSION_SECONDS,
	clearSignIn,
	createOperatorSession,
	createSession
} from '../../../lib/server/auth/session';
import { getDb } from '../../../lib/server/db/client';
import { landing } from '../../../lib/server/next/gate';

const cookieOptions = {
	path: '/',
	httpOnly: true,
	secure: true,
	sameSite: 'lax',
	maxAge: SESSION_SECONDS
} as const;

export const GET: RequestHandler = async ({ url, cookies }) => {
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const savedState = cookies.get('vhq_oauth_state');
	const verifier = cookies.get('vhq_oauth_verifier');
	cookies.delete('vhq_oauth_state', { path: '/' });
	cookies.delete('vhq_oauth_verifier', { path: '/' });
	if (!code || !state || !savedState || !verifier || state !== savedState) {
		error(400, 'Sign-in could not be checked. Start again.');
	}

	let claims: { email?: unknown; email_verified?: unknown };
	try {
		const tokens = await googleClient().validateAuthorizationCode(code, verifier);
		claims = decodeIdToken(tokens.idToken()) as typeof claims;
	} catch {
		error(400, 'Google did not accept the sign-in. Start again.');
	}
	const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
	const verified = claims.email_verified === true;
	const db = getDb();
	await clearSignIn(db, cookies);
	if (!email || !verified) redirect(303, '/sign-in/not-added');

	const found = await memberForGoogle(db, { email, email_verified: verified });
	const operator = isOperator(email);
	if (!found && !operator) redirect(303, '/sign-in/not-added');

	if (operator) {
		const { token } = await createOperatorSession(db, email);
		cookies.set(OPERATOR_COOKIE, token, cookieOptions);
	}
	if (found) {
		const { token } = await createSession(db, found.id);
		cookies.set(SESSION_COOKIE, token, cookieOptions);
	}
	redirect(303, found ? landing(found.role) : '/admin');
};
