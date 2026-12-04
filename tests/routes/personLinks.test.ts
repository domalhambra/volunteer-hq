import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook } from '../fixtures/workbook';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
import { actions as personActions, load as personLoad } from '../../src/routes/(app)/people/[key]/+page.server';
import { load as linkMessageLoad } from '../../src/routes/(app)/messages/link/+page.server';

type Db = Awaited<ReturnType<typeof testDb>>;
const AVERY = 'email:avery@example.org';
let db: Db;
let orgId: string;

async function org() {
	return (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
}

async function event(role: 'organizer' | 'viewer', path: string) {
	return {
		locals: { member: { id: 'm1', org_id: orgId, email: 'a@example.org', role, sees_private: true }, org: await org(), operator: null },
		params: { key: AVERY },
		url: new URL(`http://localhost${path}`),
		cookies: { get: () => undefined, set: () => {}, delete: () => {} },
		request: new Request(`http://localhost${path}`, { method: 'POST', body: new FormData() })
	} as never;
}

const linkOf = async () =>
	(await forOrg(db, orgId).select(schema.token, and(eq(schema.token.person_key, AVERY), eq(schema.token.kind, 'person'))))[0];

beforeEach(async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db, makeWorkbook());
});
afterEach(() => vi.restoreAllMocks());

describe("a person's own link in a synced group", () => {
	test('an organizer makes the link, sees it on the person page, and writes the message with it', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		await expect(Promise.resolve().then(async () => personActions.link(await event('organizer', `/people/${AVERY}`)))).rejects.toMatchObject({ status: 303 });
		const made = await linkOf();
		expect(made).toBeDefined();
		const page = (await personLoad(await event('organizer', `/people/${AVERY}`))) as { link: string | null; links: boolean };
		expect(page.links).toBe(true);
		expect(page.link).toBe(`http://localhost/v/${made.token}`);
		const message = (await linkMessageLoad(await event('organizer', `/messages/link?person=${encodeURIComponent(AVERY)}`))) as { message: { body: string } };
		expect(message.message.body).toContain(`/v/${made.token}`);
		// A new link turns the old one off.
		await expect(Promise.resolve().then(async () => personActions.newlink(await event('organizer', `/people/${AVERY}`)))).rejects.toMatchObject({ status: 303 });
		const all = await forOrg(db, orgId).select(schema.token, eq(schema.token.person_key, AVERY));
		expect(all.filter((t) => !t.revoked_at).map((t) => t.token)).not.toContain(made.token);
	});

	test('a viewer cannot make a link, and a mirror group has none', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		await expect(Promise.resolve().then(async () => personActions.link(await event('viewer', `/people/${AVERY}`)))).rejects.toMatchObject({ status: 403 });
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		await expect(Promise.resolve().then(async () => personActions.link(await event('organizer', `/people/${AVERY}`)))).rejects.toMatchObject({ status: 403 });
		const page = (await personLoad(await event('organizer', `/people/${AVERY}`))) as { link: string | null; links: boolean };
		expect(page).toMatchObject({ link: null, links: false });
		expect(await linkOf()).toBeUndefined();
	});
});
