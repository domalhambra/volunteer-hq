import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	OPERATOR_COOKIE,
	SESSION_COOKIE,
	deleteOperatorSession,
	deleteSession
} from '../../lib/server/auth/session';
import { getDb } from '../../lib/server/db/client';

// POST only, so a link or an image on another site cannot sign anyone out.
export const POST: RequestHandler = async ({ cookies }) => {
	const token = cookies.get(SESSION_COOKIE);
	const operatorToken = cookies.get(OPERATOR_COOKIE);
	const db = getDb();
	if (token) await deleteSession(db, token);
	if (operatorToken) await deleteOperatorSession(db, operatorToken);
	cookies.delete(SESSION_COOKIE, { path: '/' });
	cookies.delete(OPERATOR_COOKIE, { path: '/' });
	redirect(303, '/');
};
