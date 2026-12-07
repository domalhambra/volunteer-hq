import type { Handle } from '@sveltejs/kit/hooks';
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

	// The local preview only. Vite sets `import.meta.env.DEV` to false in a build,
	// so the build leaves this branch and its import out.
	if (import.meta.env.DEV && (process.env.VHQ_DEV === 'seeded' || process.env.VHQ_DEV === 'crowd' || process.env.VHQ_DEV === 'parity')) {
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
