import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import {
	clearSignIn,
	createOperatorSession,
	createSession,
	deleteOperatorSession,
	deleteSession,
	readOperatorSession,
	readSession
} from '../../src/lib/server/auth/session';
import { member, operator_session, session } from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { makeOrg, testDb } from '../helpers/db';

async function setup() {
	const db = await testDb();
	const orgId = await makeOrg(db, 'Test Group');
	const [m] = await forOrg(db, orgId).insert(member, {
		email: 'a@example.org',
		role: 'organizer',
		sees_private: false
	});
	return { db, orgId, m };
}

describe('member sessions', () => {
	test('a created session reads back with its member and group', async () => {
		const { db, orgId, m } = await setup();
		const { token, expiresAt } = await createSession(db, m.id);
		const found = await readSession(db, token);
		expect(found?.member.id).toBe(m.id);
		expect(found?.org.id).toBe(orgId);
		const days = (expiresAt.getTime() - Date.now()) / 86_400_000;
		expect(days).toBeGreaterThan(29.9);
		expect(days).toBeLessThanOrEqual(30);
	});

	test('a wrong token reads null', async () => {
		const { db, m } = await setup();
		await createSession(db, m.id);
		expect(await readSession(db, 'not-the-token')).toBeNull();
	});

	test('an expired session reads null', async () => {
		const { db, orgId, m } = await setup();
		const { token } = await createSession(db, m.id);
		await forOrg(db, orgId).update(session, {
			expires_at: new Date(Date.now() - 1000)
		});
		expect(await readSession(db, token)).toBeNull();
	});

	test('the stored value is the hash, not the token', async () => {
		const { db, orgId, m } = await setup();
		const { token } = await createSession(db, m.id);
		const [row] = await forOrg(db, orgId).select(session);
		expect(row.token_hash).not.toBe(token);
		expect(row.token_hash).toBe(createHash('sha256').update(token).digest('hex'));
	});

	test('deleting a session ends it', async () => {
		const { db, m } = await setup();
		const { token } = await createSession(db, m.id);
		await deleteSession(db, token);
		expect(await readSession(db, token)).toBeNull();
	});
});

describe('operator sessions', () => {
	test('a created operator session reads back the email, and only the hash is stored', async () => {
		const { db } = await setup();
		const { token } = await createOperatorSession(db, 'op@example.org');
		expect(await readOperatorSession(db, token)).toBe('op@example.org');
		const [row] = await db.select().from(operator_session);
		expect(row.token_hash).not.toBe(token);
	});

	test('a wrong, expired or deleted operator session reads null', async () => {
		const { db } = await setup();
		const { token } = await createOperatorSession(db, 'op@example.org');
		expect(await readOperatorSession(db, 'nope')).toBeNull();
		await db.update(operator_session).set({ expires_at: new Date(Date.now() - 1000) });
		expect(await readOperatorSession(db, token)).toBeNull();
		await db.update(operator_session).set({ expires_at: new Date(Date.now() + 100000) });
		expect(await readOperatorSession(db, token)).toBe('op@example.org');
		await deleteOperatorSession(db, token);
		expect(await readOperatorSession(db, token)).toBeNull();
	});
});

describe('clearSignIn', () => {
	test('deletes both rows and both cookies before a new sign-in', async () => {
		const { db, orgId, m } = await setup();
		const a = await createSession(db, m.id);
		const b = await createOperatorSession(db, 'op@example.org');
		const jar: Record<string, string> = { vhq_session: a.token, vhq_operator: b.token };
		const deleted: string[] = [];
		const cookies = {
			get: (n: string) => jar[n],
			delete: (n: string) => {
				deleted.push(n);
			}
		};
		await clearSignIn(db, cookies);
		expect(await readSession(db, a.token)).toBeNull();
		expect(await readOperatorSession(db, b.token)).toBeNull();
		expect(await forOrg(db, orgId).select(session)).toEqual([]);
		expect(deleted.sort()).toEqual(['vhq_operator', 'vhq_session']);
	});

	test('works when no cookies are present, and deletes no one else\'s sign-in', async () => {
		const { db, m } = await setup();
		// Someone else's sign-in stays: with no cookie, no row is deleted.
		const other = await createSession(db, m.id);
		const op = await createOperatorSession(db, 'op@example.org');
		await clearSignIn(db, { get: () => undefined, delete: () => {} });
		expect(await readSession(db, other.token)).not.toBeNull();
		expect(await readOperatorSession(db, op.token)).toBe('op@example.org');
	});
});
