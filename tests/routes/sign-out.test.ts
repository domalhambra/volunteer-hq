import { isRedirect } from '@sveltejs/kit';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import {
	OPERATOR_COOKIE,
	SESSION_COOKIE,
	createOperatorSession,
	createSession,
	readOperatorSession,
	readSession
} from '../../src/lib/server/auth/session';
import { makeOrg, testDb } from '../helpers/db';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import { POST } from '../../src/routes/sign-out/+server';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;

function fakeCookies(initial: Record<string, string> = {}) {
	const store = new Map(Object.entries(initial));
	const deleted: { name: string; opts: unknown }[] = [];
	return {
		store,
		deleted,
		get: (name: string) => store.get(name),
		delete: (name: string, opts: unknown) => {
			deleted.push({ name, opts });
			store.delete(name);
		}
	};
}

beforeEach(async () => {
	db = await testDb();
	held.db = db;
});

describe('POST /sign-out', () => {
	test('deletes member and operator sessions, clears both cookies, and redirects 303 to /', async () => {
		const orgId = await makeOrg(db, 'TEST Market Group');
		const [memberA, memberB] = await db
			.insert(schema.member)
			.values([
				{ org_id: orgId, email: 'morgan@example.org', role: 'organizer' },
				{ org_id: orgId, email: 'riley@example.org', role: 'organizer' }
			])
			.returning();

		const memberSess = await createSession(db, memberA.id);
		const otherSess = await createSession(db, memberB.id);
		const opSess = await createOperatorSession(db, 'operator@example.org');

		const cookies = fakeCookies({
			[SESSION_COOKIE]: memberSess.token,
			[OPERATOR_COOKIE]: opSess.token
		});

		let thrown: unknown;
		try {
			await POST({ cookies } as never);
		} catch (e) {
			thrown = e;
		}

		expect(isRedirect(thrown)).toBe(true);
		expect(thrown).toMatchObject({ status: 303, location: '/' });

		expect(await readSession(db, memberSess.token)).toBeNull();
		expect(await readOperatorSession(db, opSess.token)).toBeNull();
		expect(await readSession(db, otherSess.token)).not.toBeNull();

		expect(cookies.store.size).toBe(0);
		expect(cookies.deleted).toEqual([
			{ name: SESSION_COOKIE, opts: { path: '/' } },
			{ name: OPERATOR_COOKIE, opts: { path: '/' } }
		]);
	});

	test('with no cookies set, still clears both cookies and redirects 303 to /', async () => {
		const cookies = fakeCookies();

		let thrown: unknown;
		try {
			await POST({ cookies } as never);
		} catch (e) {
			thrown = e;
		}

		expect(isRedirect(thrown)).toBe(true);
		expect(thrown).toMatchObject({ status: 303, location: '/' });
		expect(cookies.deleted).toEqual([
			{ name: SESSION_COOKIE, opts: { path: '/' } },
			{ name: OPERATOR_COOKIE, opts: { path: '/' } }
		]);
	});
});
