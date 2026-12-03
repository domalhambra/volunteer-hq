import type { Handle } from '@sveltejs/kit/hooks';
import { dev } from '$app/env';
import {
	OPERATOR_COOKIE,
	SESSION_COOKIE,
	readOperatorSession,
	readSession
} from './lib/server/auth/session';
import { activeOperator } from './lib/server/auth/google';
import { getDb } from './lib/server/db/client';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.member = null;
	event.locals.org = null;
	event.locals.operator = null;

	// The local preview only: never in a build, where `dev` is false.
	if (dev && process.env.VHQ_DEV === 'seeded') {
		const { devLocals } = await import('./lib/server/dev');
		Object.assign(event.locals, await devLocals(event.url));
		return resolve(event);
	}

	const token = event.cookies.get(SESSION_COOKIE);
	const operatorToken = event.cookies.get(OPERATOR_COOKIE);
	if (token || operatorToken) {
		const db = getDb();
		if (token) {
			const found = await readSession(db, token);
			if (found) {
				event.locals.member = found.member;
				event.locals.org = found.org;
			}
		}
		if (operatorToken) {
			event.locals.operator = activeOperator(await readOperatorSession(db, operatorToken));
		}
	}
	return resolve(event);
};
