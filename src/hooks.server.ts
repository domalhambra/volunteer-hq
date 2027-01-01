import type { Handle } from '@sveltejs/kit/hooks';
import {
	OPERATOR_COOKIE,
	SESSION_COOKIE,
	readOperatorSession,
	readSession
} from './lib/server/auth/session';
import { activeOperator } from './lib/server/auth/google';
import { getDb } from './lib/server/db/client';
import { markUsed, readOnlyWhenUsed } from './lib/server/sync/used';
import { blobKeep } from './lib/server/sync/watch';

/** Minimum gap between page-request stamps on one running instance. */
const STAMP_EVERY_MS = 10 * 60 * 1000;
let lastStampedAt: number | null = null;

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.member = null;
	event.locals.org = null;
	event.locals.operator = null;

	// The local preview only. Vite sets `import.meta.env.DEV` to false in a build,
	// so the build leaves this branch and its import out.
	if (import.meta.env.DEV && (process.env.VHQ_DEV === 'seeded' || process.env.VHQ_DEV === 'crowd' || process.env.VHQ_DEV === 'parity' || process.env.VHQ_DEV === 'newlook')) {
		const { devLocals } = await import('./lib/server/dev');
		Object.assign(event.locals, await devLocals(event.url));
		return resolve(event);
	}

	if (readOnlyWhenUsed() && event.url.pathname !== '/warm') {
		const now = Date.now();
		if (lastStampedAt === null || now - lastStampedAt >= STAMP_EVERY_MS) {
			lastStampedAt = now;
			const stamp = markUsed(blobKeep(), new Date(now));
			event.platform?.context?.waitUntil?.(stamp);
		}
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
