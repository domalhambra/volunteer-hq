import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import {
	OPERATOR_COOKIE,
	SESSION_COOKIE,
	createOperatorSession,
	createSession,
	readOperatorSession,
	readSession
} from '../../src/lib/server/auth/session';
import { takeFlash } from '../../src/lib/server/app/guard';
import { makeOrg, testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { syncedCompute as compute, syncedWorkbook as synced } from '../helpers/syncedWorkbook';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { eventFor, jar, outcome } from '../helpers/event';

const held = vi.hoisted(() => ({
	db: null as unknown,
	validate: null as null | ((code: string, verifier: string) => Promise<{ idToken: () => string }>),
	writer: null as null | { writeRow?: unknown; appendRow?: unknown; checkRow?: unknown }
}));

vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('../../src/lib/server/auth/google', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../src/lib/server/auth/google')>();
	return {
		...actual,
		googleClient: () => ({
			validateAuthorizationCode: (code: string, verifier: string) => {
				if (!held.validate) throw new Error('google validate mock not set');
				return held.validate(code, verifier);
			}
		})
	};
});
vi.mock('../../src/lib/server/sync/sheets', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../src/lib/server/sync/sheets')>();
	return {
		...actual,
		writeRow: (...args: Parameters<typeof actual.writeRow>) =>
			args[4]?.fetch ? actual.writeRow(...args) : held.writer?.writeRow ? (held.writer.writeRow as typeof actual.writeRow)(...args) : actual.writeRow(...args),
		appendRow: (...args: Parameters<typeof actual.appendRow>) =>
			args[4]?.fetch ? actual.appendRow(...args) : held.writer?.appendRow ? (held.writer.appendRow as typeof actual.appendRow)(...args) : actual.appendRow(...args),
		checkRow: (...args: Parameters<typeof actual.checkRow>) =>
			args[4]?.fetch ? actual.checkRow(...args) : held.writer?.checkRow ? (held.writer.checkRow as typeof actual.checkRow)(...args) : actual.checkRow(...args)
	};
});

import { GET } from '../../src/routes/sign-in/callback/+server';
import { actions as bookActions } from '../../src/routes/(app)/book/+page.server';

type Db = Awaited<ReturnType<typeof testDb>>;

const b64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const fakeIdToken = (claims: Record<string, unknown>) => `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url(claims)}.sig`;

let db: Db;
const savedOperators = process.env.OPERATOR_EMAILS;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	held.validate = null;
	held.writer = null;
	process.env.OPERATOR_EMAILS = 'operator@example.org';
});

afterEach(() => {
	held.validate = null;
	held.writer = null;
	vi.useRealTimers();
	vi.restoreAllMocks();
	if (savedOperators === undefined) delete process.env.OPERATOR_EMAILS;
	else process.env.OPERATOR_EMAILS = savedOperators;
});

function callbackEvent(query: string, cookies: ReturnType<typeof jar>) {
	return { url: new URL(`https://vhq.example.org/sign-in/callback${query}`), cookies } as never;
}

describe('GET /sign-in/callback', () => {
	test('rejects missing or mismatched OAuth state with 400 and clears OAuth cookies', async () => {
		const cookies = jar();
		cookies.set('vhq_oauth_state', 'expected-state');
		cookies.set('vhq_oauth_verifier', 'verifier-1');

		const res = await outcome(() => GET(callbackEvent('?code=abc&state=wrong-state', cookies)));
		expect(res.thrown).toMatchObject({ status: 400 });
		expect(cookies.get('vhq_oauth_state')).toBeUndefined();
		expect(cookies.get('vhq_oauth_verifier')).toBeUndefined();
	});

	test('rejects when Google authorization validation fails with 400 and clears OAuth cookies', async () => {
		const cookies = jar();
		cookies.set('vhq_oauth_state', 'good-state');
		cookies.set('vhq_oauth_verifier', 'verifier-1');
		held.validate = async () => {
			throw new Error('bad code');
		};

		const res = await outcome(() => GET(callbackEvent('?code=bad&state=good-state', cookies)));
		expect(res.thrown).toMatchObject({ status: 400 });
		expect(cookies.get('vhq_oauth_state')).toBeUndefined();
		expect(cookies.get('vhq_oauth_verifier')).toBeUndefined();
	});

	test('clears existing member and operator sessions before redirecting when access is refused', async () => {
		const orgId = await makeOrg(db, 'Made-Up Group');
		const [member] = await db.insert(schema.member).values({ org_id: orgId, email: 'organizer@example.org', role: 'organizer' }).returning();
		const oldMember = await createSession(db, member.id);
		const oldOperator = await createOperatorSession(db, 'operator@example.org');

		const cookies = jar();
		cookies.set(SESSION_COOKIE, oldMember.token);
		cookies.set(OPERATOR_COOKIE, oldOperator.token);
		cookies.set('vhq_oauth_state', 'good-state');
		cookies.set('vhq_oauth_verifier', 'verifier-1');
		held.validate = async () => ({ idToken: () => fakeIdToken({ email: 'stranger@example.org', email_verified: true }) });

		const res = await outcome(() => GET(callbackEvent('?code=ok&state=good-state', cookies)));
		expect(res.thrown).toMatchObject({ status: 303, location: '/sign-in/not-added' });
		expect(cookies.get(SESSION_COOKIE)).toBeUndefined();
		expect(cookies.get(OPERATOR_COOKIE)).toBeUndefined();
		expect(await readSession(db, oldMember.token)).toBeNull();
		expect(await readOperatorSession(db, oldOperator.token)).toBeNull();
	});

	test('clears existing member session before redirecting when Google email is unverified', async () => {
		const orgId = await makeOrg(db, 'Made-Up Group');
		const [member] = await db.insert(schema.member).values({ org_id: orgId, email: 'organizer@example.org', role: 'organizer' }).returning();
		const oldMember = await createSession(db, member.id);

		const cookies = jar();
		cookies.set(SESSION_COOKIE, oldMember.token);
		cookies.set('vhq_oauth_state', 'good-state');
		cookies.set('vhq_oauth_verifier', 'verifier-1');
		held.validate = async () => ({ idToken: () => fakeIdToken({ email: 'organizer@example.org', email_verified: false }) });

		const res = await outcome(() => GET(callbackEvent('?code=ok&state=good-state', cookies)));
		expect(res.thrown).toMatchObject({ status: 303, location: '/sign-in/not-added' });
		expect(cookies.get(SESSION_COOKIE)).toBeUndefined();
		expect(await readSession(db, oldMember.token)).toBeNull();
	});

	test('creates a member session, replaces any prior session, and redirects to /schedule', async () => {
		const orgId = await makeOrg(db, 'Made-Up Group');
		const [member] = await db.insert(schema.member).values({ org_id: orgId, email: 'organizer@example.org', role: 'organizer' }).returning();
		const oldMember = await createSession(db, member.id);

		const cookies = jar();
		cookies.set(SESSION_COOKIE, oldMember.token);
		cookies.set('vhq_oauth_state', 'good-state');
		cookies.set('vhq_oauth_verifier', 'verifier-1');
		held.validate = async () => ({ idToken: () => fakeIdToken({ email: 'ORGANIZER@example.org', email_verified: true }) });

		const res = await outcome(() => GET(callbackEvent('?code=ok&state=good-state', cookies)));
		expect(res.thrown).toMatchObject({ status: 303, location: '/schedule' });
		const fresh = cookies.get(SESSION_COOKIE);
		expect(fresh).toBeTruthy();
		expect(fresh).not.toBe(oldMember.token);
		expect(await readSession(db, oldMember.token)).toBeNull();
		expect((await readSession(db, fresh!))?.member.email).toBe('organizer@example.org');
		expect(cookies.get(OPERATOR_COOKIE)).toBeUndefined();
	});

	test('creates an operator session and redirects to /admin for an operator-only account', async () => {
		const cookies = jar();
		cookies.set('vhq_oauth_state', 'good-state');
		cookies.set('vhq_oauth_verifier', 'verifier-1');
		held.validate = async () => ({ idToken: () => fakeIdToken({ email: 'operator@example.org', email_verified: true }) });

		const res = await outcome(() => GET(callbackEvent('?code=ok&state=good-state', cookies)));
		expect(res.thrown).toMatchObject({ status: 303, location: '/admin' });
		const op = cookies.get(OPERATOR_COOKIE);
		expect(op).toBeTruthy();
		expect(await readOperatorSession(db, op!)).toBe('operator@example.org');
		expect(cookies.get(SESSION_COOKIE)).toBeUndefined();
	});

	test('creates both sessions and redirects to /schedule when the account is both a member and an operator', async () => {
		const orgId = await makeOrg(db, 'Made-Up Group');
		await db.insert(schema.member).values({ org_id: orgId, email: 'operator@example.org', role: 'organizer' });

		const cookies = jar();
		cookies.set('vhq_oauth_state', 'good-state');
		cookies.set('vhq_oauth_verifier', 'verifier-1');
		held.validate = async () => ({ idToken: () => fakeIdToken({ email: 'operator@example.org', email_verified: true }) });

		const res = await outcome(() => GET(callbackEvent('?code=ok&state=good-state', cookies)));
		expect(res.thrown).toMatchObject({ status: 303, location: '/schedule' });
		expect(await readSession(db, cookies.get(SESSION_COOKIE)!)).not.toBeNull();
		expect(await readOperatorSession(db, cookies.get(OPERATOR_COOKIE)!)).toBe('operator@example.org');
	});
});

describe('row 17: /book?/book flash words', () => {
	const DEVON = 'email:devon@example.org';
	const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:16:00-18:00';

	test('drops the manual "You\'re booked" message instruction in synced mode', async () => {
		const wb = synced();
		const orgId = await seededGroup(db, shown(wb, compute));
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const g = sheetsHolding(wb, compute);
		held.writer = g.writer;

		const ev = (await eventFor(db, orgId, {
			path: '/book',
			form: { person: DEVON, shift: PLAZA_FRI }
		})) as unknown as { cookies: ReturnType<typeof jar> };
		const res = await outcome(() => bookActions.book(ev as never));
		expect(res.thrown).toMatchObject({ status: 303 });

		const msg = takeFlash(ev.cookies as never);
		expect(msg).not.toBeNull();
		expect(msg!.words).not.toContain('Write the "You\'re booked" message from Messages.');
	});

	test('keeps the "You\'re booked" message instruction in moved mode for a booking, and drops it for a pencil-in', async () => {
		const wb = synced();
		const orgId = await seededGroup(db, shown(wb, compute));
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));

		const evBook = (await eventFor(db, orgId, {
			path: '/book',
			form: { person: DEVON, shift: PLAZA_FRI }
		})) as unknown as { cookies: ReturnType<typeof jar> };
		const rBook = await outcome(() => bookActions.book(evBook as never));
		expect(rBook.thrown).toMatchObject({ status: 303 });
		expect(takeFlash(evBook.cookies as never)?.words).toContain('Write the "You\'re booked" message from Messages.');

		const CASEY = 'email:casey@example.org';
		const evPencil = (await eventFor(db, orgId, {
			path: '/book',
			form: { person: CASEY, shift: PLAZA_FRI, how: 'pencil' }
		})) as unknown as { cookies: ReturnType<typeof jar> };
		const rPencil = await outcome(() => bookActions.book(evPencil as never));
		expect(rPencil.thrown).toMatchObject({ status: 303 });
		expect(takeFlash(evPencil.cookies as never)?.words).not.toContain('Write the "You\'re booked" message from Messages.');
	});
});
