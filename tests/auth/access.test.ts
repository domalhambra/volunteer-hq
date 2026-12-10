import { describe, expect, test, vi } from 'vitest';
import { actions as adminActions, load as adminLoad } from '../../src/routes/admin/+page.server';
import { load as homeLoad } from '../../src/routes/home/+page.server';
import {
	activeOperator,
	googleClient,
	isOperator,
	memberForGoogle,
	MissingSettingError,
	requireMember
} from '../../src/lib/server/auth/google';
import { member } from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { makeOrg, testDb } from '../helpers/db';

type Locals = Record<string, unknown>;
const event = (locals: Locals) => ({ locals }) as never;
const orgRow = { id: 'o1', name: 'Test Group' };
const memberRow = (role: 'organizer' | 'viewer') => ({
	id: 'm1',
	org_id: 'o1',
	email: 'a@example.org',
	role,
	sees_private: false
});

function thrown(fn: () => unknown): { status?: number; location?: string } {
	try {
		fn();
	} catch (e) {
		return e as { status?: number; location?: string };
	}
	throw new Error('did not throw');
}

describe('requireMember', () => {
	test('signed out is redirected to /', () => {
		const e = thrown(() => requireMember(event({ member: null, org: null })));
		expect(e.status).toBe(303);
		expect(e.location).toBe('/');
	});

	test('a viewer gets 403 on an organizer page', () => {
		const locals = { member: memberRow('viewer'), org: orgRow };
		expect(thrown(() => requireMember(event(locals), 'organizer')).status).toBe(403);
	});

	test('an organizer passes, and a viewer passes a plain page', () => {
		const org = { member: memberRow('organizer'), org: orgRow };
		expect(requireMember(event(org), 'organizer').member.role).toBe('organizer');
		const viewer = { member: memberRow('viewer'), org: orgRow };
		expect(requireMember(event(viewer)).org.id).toBe('o1');
	});
});

describe('page loads', () => {
	test('/home redirects when signed out', async () => {
		await expect(
			Promise.resolve().then(() => homeLoad(event({ member: null, org: null, operator: null })))
		).rejects.toMatchObject({ status: 303, location: '/' });
	});

	test('/home returns the group name for a member', async () => {
		const data = await homeLoad(
			event({ member: memberRow('viewer'), org: orgRow, operator: null })
		);
		expect(data).toMatchObject({ orgName: 'Test Group', role: 'viewer' });
	});

	test('/admin is 404 for a non-operator, even a signed-in organizer', async () => {
		await expect(
			Promise.resolve().then(() =>
				adminLoad(
					event({
						member: memberRow('organizer'),
						org: orgRow,
						operator: null
					})
				)
			)
		).rejects.toMatchObject({ status: 404 });
	});
});

describe('/admin actions', () => {
	const form = (fields: Record<string, string>) => {
		const body = new FormData();
		for (const [k, v] of Object.entries(fields)) body.set(k, v);
		return new Request('http://localhost/admin', { method: 'POST', body });
	};
	const fields = { name: 'Made-up Group', time_zone: 'America/New_York', org_id: 'o1', email: 'x@example.org', role: 'viewer' };

	test.each(Object.keys(adminActions))('%s is 404 for a non-operator, signed in or not', async (name) => {
		for (const locals of [
			{ member: memberRow('organizer'), org: orgRow, operator: null },
			{ member: null, org: null, operator: null }
		]) {
			await expect(
				Promise.resolve().then(() =>
					adminActions[name]({ locals, request: form(fields) } as never)
				)
			).rejects.toMatchObject({ status: 404 });
		}
	});
});

describe('googleClient', () => {
	test.each(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'ORIGIN'])(
		'a missing %s throws an error naming it and holding no value',
		(variable) => {
			vi.stubEnv('GOOGLE_CLIENT_ID', 'made-up-client-id');
			vi.stubEnv('GOOGLE_CLIENT_SECRET', 'made-up-secret-value');
			vi.stubEnv('ORIGIN', 'https://made-up.example');
			vi.stubEnv(variable, '');
			try {
				const error = (() => {
					try {
						googleClient();
					} catch (e) {
						return e;
					}
				})();
				expect(error).toBeInstanceOf(MissingSettingError);
				expect((error as MissingSettingError).variable).toBe(variable);
				expect(String(error)).not.toMatch(/made-up/);
			} finally {
				vi.unstubAllEnvs();
			}
		}
	);

	test('with every setting it builds, and Google sends the person back to ORIGIN', () => {
		vi.stubEnv('GOOGLE_CLIENT_ID', 'made-up-client-id');
		vi.stubEnv('GOOGLE_CLIENT_SECRET', 'made-up-secret-value');
		vi.stubEnv('ORIGIN', 'https://made-up.example');
		try {
			const url = googleClient().createAuthorizationURL('made-up-state', 'made-up-verifier', ['openid', 'email']);
			expect(url.searchParams.get('redirect_uri')).toBe('https://made-up.example/sign-in/callback');
			expect(url.searchParams.get('client_id')).toBe('made-up-client-id');
		} finally {
			vi.unstubAllEnvs();
		}
	});
});

describe('isOperator', () => {
	test('compares lowercased against a comma separated list', () => {
		expect(isOperator('Dom@Example.org', ' dom@example.org , other@example.org')).toBe(true);
		expect(isOperator('x@example.org', 'dom@example.org')).toBe(false);
		expect(isOperator('x@example.org', undefined)).toBe(false);
		expect(isOperator('x@example.org', '')).toBe(false);
	});
});

describe('memberForGoogle', () => {
	test('an unverified Google email gets no member', async () => {
		const db = await testDb();
		const orgId = await makeOrg(db, 'G');
		await forOrg(db, orgId).insert(member, {
			email: 'a@example.org',
			role: 'viewer',
			sees_private: false
		});
		expect(
			await memberForGoogle(db, {
				email: 'a@example.org',
				email_verified: false
			})
		).toBeNull();
	});

	test('a verified email matches case-insensitively', async () => {
		const db = await testDb();
		const orgId = await makeOrg(db, 'G');
		await forOrg(db, orgId).insert(member, {
			email: 'a@example.org',
			role: 'viewer',
			sees_private: false
		});
		const found = await memberForGoogle(db, {
			email: 'A@Example.ORG',
			email_verified: true
		});
		expect(found?.org_id).toBe(orgId);
	});

	test('an unknown email gets no member', async () => {
		const db = await testDb();
		expect(
			await memberForGoogle(db, {
				email: 'nobody@example.org',
				email_verified: true
			})
		).toBeNull();
	});

	test('an address in two groups gets the most recently added membership', async () => {
		const db = await testDb();
		const first = await makeOrg(db, 'First');
		const second = await makeOrg(db, 'Second');
		// Explicit times: two inserts in the same instant tie on created_at, and
		// the tiebreak is a random id, so the test failed about one run in eight.
		await forOrg(db, first).insert(member, {
			email: 'a@example.org',
			role: 'viewer',
			sees_private: false,
			created_at: new Date('2026-01-01T00:00:00Z')
		});
		await forOrg(db, second).insert(member, {
			email: 'a@example.org',
			role: 'organizer',
			sees_private: false,
			created_at: new Date('2026-01-02T00:00:00Z')
		});
		const found = await memberForGoogle(db, {
			email: 'a@example.org',
			email_verified: true
		});
		expect(found?.org_id).toBe(second);
	});
});

describe('activeOperator', () => {
	test('a session whose email is no longer listed is not an operator', () => {
		expect(activeOperator('dom@example.org', 'dom@example.org')).toBe('dom@example.org');
		expect(activeOperator('dom@example.org', 'other@example.org')).toBeNull();
		expect(activeOperator('dom@example.org', '')).toBeNull();
		expect(activeOperator(null, 'dom@example.org')).toBeNull();
	});
});
