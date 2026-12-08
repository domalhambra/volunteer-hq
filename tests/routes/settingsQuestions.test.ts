import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor } from '../helpers/event';
import { moveOver } from '../../src/lib/server/app/settings';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as settings from '../../src/routes/(app)/settings/+page.server';
import * as petition from '../../src/routes/(app)/petition/+page.server';
import settingsPage from '../../src/routes/(app)/settings/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

type Preview = {
	today: string;
	now: string;
	shift: { date: string; day: string; time: string; where: string; names: string[]; open: number } | null;
	privateShift: { day: string; where: string } | null;
	callee: string | null;
	signatures: number;
};

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
});

afterEach(() => {
	vi.useRealTimers();
});

const loadAs = async (opts: Parameters<typeof eventFor>[2] = {}, operator = false) => {
	const ev = (await eventFor(db, orgId, { path: '/settings', ...opts })) as { locals: { operator: string | null } };
	if (operator) ev.locals.operator = 'operator@example.org';
	return settings.load(ev as never) as Promise<Record<string, unknown> & { preview: Preview }>;
};
const draw = async (data: unknown) => render(settingsPage as never, { props: { data, form: null } as never }).body;
const words = (body: string) => body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const setOrg = (v: Partial<typeof schema.org.$inferInsert>) => db.update(schema.org).set(v).where(eq(schema.org.id, orgId));

describe('the Settings load gives the previews the group\'s own data', () => {
	test('the next shift with short names only, the first name to call, today and now', async () => {
		const { preview } = await loadAs();
		expect(preview.today).toBe('2025-12-02');
		expect(preview.now).toBe('2025-12-02T15:00:00.000Z');
		expect(preview.shift).toMatchObject({ date: '2025-12-04', day: 'Thursday, December 4', time: '9 am to noon', where: 'Example Market' });
		expect(preview.shift!.names).toContain('Avery E.');
		// Short names only: no full surname reaches the viewer preview.
		expect(preview.shift!.names.join(' ')).not.toContain('Example');
		expect(preview.callee).toBe('Avery');
	});

	test('the next private event is its own field, never the shift a viewer sees', async () => {
		expect((await loadAs()).preview.privateShift).toBeNull();
		const [festival] = await db.select().from(schema.event).where(eq(schema.event.event, 'Sample Festival'));
		expect(festival.private).toBe(true);
		await db.insert(schema.shift).values({ org_id: orgId, source_key: 'shift:made-up-private', source_row: 990, event_key: festival.source_key, date: festival.date, start_time: '12:00', end_time: '18:00', spots: 2 });
		const { preview } = await loadAs();
		expect(preview.shift?.where).not.toBe('Sample Festival');
		expect(preview.privateShift?.where).toBe('Sample Festival');
	});

	test('the signature count is the one the Petition page shows', async () => {
		await setOrg({ petition_on: true });
		const { preview } = await loadAs();
		const page = (await petition.load((await eventFor(db, orgId, { path: '/petition' })) as never)) as { headline: number };
		expect(preview.signatures).toBe(page.headline);
		await setOrg({ petition_on: false });
		expect(typeof (await loadAs()).preview.signatures).toBe('number');
	});

	test('runners load with the petition off, so question 8 still shows them', async () => {
		await db.insert(schema.person).values({ org_id: orgId, source_key: 'p-runner', source_row: 990, name: 'Rory Sample', can_run_sheets: true });
		const data = (await loadAs()) as unknown as { runners: { name: string }[] };
		expect(data.runners.map((r) => r.name)).toEqual(['Rory Sample']);
	});

	test('with no shifts ahead the preview says so instead of making one up', async () => {
		vi.setSystemTime(new Date('2027-01-01T15:00:00Z'));
		const data = await loadAs();
		expect(data.preview.shift).toBeNull();
		expect(data.preview.callee).toBeNull();
		expect(await draw(data)).toContain('No shifts in the next four weeks to show.');
	});
});

describe('the Settings page as eight questions', () => {
	test('eight numbered questions, a jump bar to each, and a preview beside each', async () => {
		const body = await draw(await loadAs());
		const ids = ['q-pages', 'q-signin', 'q-workbook', 'q-links', 'q-reach', 'q-zone', 'q-goal', 'q-sheets'];
		for (const [i, id] of ids.entries()) {
			expect(body).toContain(`href="#${id}"`);
			expect(body).toMatch(new RegExp(`id="${id}"[\\s\\S]*?<h2[^>]*>${i + 1}\\. `));
		}
		expect(body.match(/What this changes<\/span>/g)).toHaveLength(8);
	});

	test('question 1: a switch for each hideable page; Schedule and Settings locked on', async () => {
		await setOrg({ petition_on: true, hidden_pages: ['places'] });
		const body = await draw(await loadAs());
		for (const page of ['pipeline', 'people', 'places', 'messages', 'petition', 'updates'])
			expect(body).toMatch(new RegExp(`action="\\?/pages"><input type="hidden" name="page" value="${page}"`));
		expect(body).toMatch(/name="page" value="places"\/> <input type="hidden" name="on" value="1"/);
		expect(body).toMatch(/name="page" value="people"\/> <input type="hidden" name="on" value="0"/);
		expect(body.match(/aria-pressed="true" disabled=""/g)).toHaveLength(2);
		expect(body).not.toMatch(/name="page" value="(schedule|settings)"/);
		expect(words(body)).toContain('7 of 8 pages shown');
		expect(words(body)).toContain('Places is hidden');
	});

	test('the previews draw the group\'s data: the viewer\'s next shift, and the call script with your name', async () => {
		const [me] = await db.insert(schema.member).values({ org_id: orgId, email: 'me@example.org', name: 'Jordan Example', role: 'organizer' }).returning();
		await db.insert(schema.member).values({ org_id: orgId, email: 'viewer@example.org', name: 'Sam Viewer', role: 'viewer' });
		const body = words(await draw(await loadAs({ memberId: me.id })));
		expect(body).toContain('Previewing as Sam Viewer (Viewer)');
		expect(body).toContain('Thursday, December 4 · Example Market');
		expect(body).toContain('Avery E.');
	});

	test('the reach preview reads the saved contact, as the turned-off page does', async () => {
		await setOrg({ contact_name: 'Jordan Example', contact_phone: '(202) 555-0100', contact_email: 'organizer@example.org' });
		const body = words(await draw(await loadAs()));
		expect(body).toContain('Ask Jordan for a new link');
		expect(body).toContain('Call Jordan');
		expect(body).toContain('Email: organizer@example.org');
	});

	test('every form action is reachable in the state that offers it, with its field names', async () => {
		const actionsIn = (body: string) => new Set([...body.matchAll(/action="\?\/(\w+)"/g)].map((m) => m[1]));
		await db.insert(schema.member).values({ org_id: orgId, email: 'viewer@example.org', role: 'viewer' });
		await db.insert(schema.member).values({ org_id: orgId, email: 'two@example.org', role: 'organizer' });
		await db.insert(schema.member).values({ org_id: orgId, email: 'three@example.org', role: 'organizer' });
		const seen = new Set<string>();
		const mirror = await draw(await loadAs({}, true));
		for (const a of actionsIn(mirror)) seen.add(a);
		await setOrg({ mode: 'synced' });
		const synced = await draw(await loadAs({}, true));
		for (const a of actionsIn(synced)) seen.add(a);
		expect(synced).toMatch(/action="\?\/setupform"[\s\S]*?name="url"/);
		await setOrg({ mode: 'mirror' });
		await moveOver(db, orgId, new Date());
		const moved = await draw(await loadAs());
		for (const a of actionsIn(moved)) seen.add(a);
		expect([...seen].sort()).toEqual(['add', 'goal', 'moveback', 'pages', 'petition', 'private', 'reach', 'remove', 'rename', 'setupform', 'sheets', 'sync', 'syncoff', 'zone'].sort());
		for (const name of ['email', 'role', 'signatures', 'by', 'weekly', 'overdue', 'spot_name', 'spot_taker', 'print_own', 'zone']) expect(moved).toContain(`name="${name}"`);
		expect(moved).toMatch(/action="\?\/reach"[\s\S]*?name="name"[\s\S]*?name="phone"[\s\S]*?name="email"/);
	});

	test('a group with no workbook is offered both ways to start, and no move over', async () => {
		await setOrg({ workbook_id: null });
		const body = await draw(await loadAs());
		expect(body).toContain('href="/home/connect"');
		expect(body).toContain('href="/settings/move"');
		expect(words(body)).toContain('No workbook connected');
		expect(body).not.toContain('Get ready to move over');
	});
});
