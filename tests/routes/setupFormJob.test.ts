import { beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/'), state: {} } }));

import * as people from '../../src/routes/(app)/people/+page.server';
import PeoplePage from '../../src/routes/(app)/people/+page.svelte';

// Made-up people only. Joe Sample has no phone, no email and no Onboarding form on file.
type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const JOE = 'new:joe';

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
	await db.insert(schema.person).values({ org_id: orgId, source_key: JOE, source_row: 900, name: 'Joe Sample', is_new: true });
});

const text = (html: string) => html.replace(/<!--[^>]*-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const draw = async () => {
	const data = (await people.load((await eventFor(db, orgId, { path: '/people?show=all' })) as never)) as Record<string, unknown>;
	return render(PeoplePage as never, { props: { data, form: null } as never }).body;
};
const joeRow = (html: string) => {
	const t = text(html);
	const at = t.indexOf('Joe Sample');
	return t.slice(at, at + 400);
};

describe('a synced person with no Onboarding form on file', () => {
	test('with no form link: the row says to add it, and offers no booking', async () => {
		const row = joeRow(await draw());
		expect(row).toContain('Joe needs the Onboarding form on file before a spot.');
		expect(row).toContain('Add the Onboarding form link');
		expect(row).not.toContain('Place Joe');
	});

	test('with a form link and no phone or email: send it, and say how', async () => {
		await db.update(schema.org).set({ setup_form_url: 'https://forms.example.org/setup' }).where(eq(schema.org.id, orgId));
		const html = await draw();
		const row = joeRow(html);
		expect(row).toContain('Send Joe the Onboarding form');
		expect(row).toContain('No phone or email yet');
		expect(html).toContain('/messages?only=setup%3Anew%3Ajoe');
		expect(row).not.toContain('Place Joe');
	});

	test('once the form is on file: Place Joe is back', async () => {
		await db.update(schema.person).set({ setup_on_file: true }).where(eq(schema.person.source_key, JOE));
		const row = joeRow(await draw());
		expect(row).toContain('Place Joe');
		expect(row).not.toContain('Onboarding form');
	});

	test('a moved group does not gate on the form', async () => {
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		const row = joeRow(await draw());
		expect(row).toContain('Place Joe');
	});
});
