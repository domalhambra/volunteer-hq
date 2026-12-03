import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import type { Db } from '../db/client';
import { member, operator_session, org, session } from '../db/schema';

// Bootstrap queries. A session is looked up by token hash before any group is
// known, so this folder reads `session`, `member`, `org` and `operator_session`
// directly instead of through forOrg. Nothing else may.

export type Member = typeof member.$inferSelect;
export type Org = typeof org.$inferSelect;

export const SESSION_COOKIE = 'vhq_session';
export const OPERATOR_COOKIE = 'vhq_operator';
export const SESSION_DAYS = 30;
export const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;

export function hashToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

function newToken(): { token: string; hash: string; expiresAt: Date } {
	const token = randomBytes(32).toString('base64url');
	return {
		token,
		hash: hashToken(token),
		expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000)
	};
}

export async function createSession(db: Db, memberId: string) {
	const [m] = await db
		.select({ org_id: member.org_id })
		.from(member)
		.where(eq(member.id, memberId));
	if (!m) throw new Error('no such member');
	const { token, hash, expiresAt } = newToken();
	await db.insert(session).values({
		org_id: m.org_id,
		member_id: memberId,
		token_hash: hash,
		expires_at: expiresAt
	});
	return { token, expiresAt };
}

export async function readSession(
	db: Db,
	token: string
): Promise<{ member: Member; org: Org } | null> {
	const rows = await db
		.select({ member, org })
		.from(session)
		.innerJoin(member, eq(session.member_id, member.id))
		.innerJoin(org, eq(session.org_id, org.id))
		.where(and(eq(session.token_hash, hashToken(token)), gt(session.expires_at, new Date())));
	return rows[0] ?? null;
}

export async function deleteSession(db: Db, token: string): Promise<void> {
	await db.delete(session).where(eq(session.token_hash, hashToken(token)));
}

export async function createOperatorSession(db: Db, email: string) {
	const { token, hash, expiresAt } = newToken();
	await db.insert(operator_session).values({
		email: email.toLowerCase(),
		token_hash: hash,
		expires_at: expiresAt
	});
	return { token, expiresAt };
}

export async function readOperatorSession(db: Db, token: string): Promise<string | null> {
	const rows = await db
		.select({ email: operator_session.email })
		.from(operator_session)
		.where(
			and(
				eq(operator_session.token_hash, hashToken(token)),
				gt(operator_session.expires_at, new Date())
			)
		);
	return rows[0]?.email ?? null;
}

export async function deleteOperatorSession(db: Db, token: string): Promise<void> {
	await db.delete(operator_session).where(eq(operator_session.token_hash, hashToken(token)));
}

interface CookieJar {
	get(name: string): string | undefined;
	delete(name: string, options: { path: string }): void;
}

/** Ends any existing sign-in on this browser, so a new sign-in starts as one identity. */
export async function clearSignIn(db: Db, cookies: CookieJar): Promise<void> {
	const token = cookies.get(SESSION_COOKIE);
	const operatorToken = cookies.get(OPERATOR_COOKIE);
	if (token) await deleteSession(db, token);
	if (operatorToken) await deleteOperatorSession(db, operatorToken);
	cookies.delete(SESSION_COOKIE, { path: '/' });
	cookies.delete(OPERATOR_COOKIE, { path: '/' });
}
