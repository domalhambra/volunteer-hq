import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor } from '../helpers/event';
import { makeWorkbook, withWelcomeStamps } from '../fixtures/workbook';
import { parsePeople } from '../../src/lib/workbook/tabs/people';
import { EMAIL_STATUS_HEADER, TABS, WELCOME_HEADER } from '../../src/lib/workbook/shape';
import { checkTemplate, defaultTemplates, EMAILS } from '../../src/lib/schedule/templates';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/'), state: {} } }));

import { offers } from '../../src/lib/server/app/outbox';
import * as person from '../../src/routes/(app)/people/[key]/+page.server';
import PersonPage from '../../src/routes/(app)/people/[key]/+page.svelte';

// Made-up people and stamps only.
const STAMPS = { 'Avery Example': 'Sent 2026-12-08', 'Blake Sample': 'Drafted 2026-12-08', 'Casey Placeholder': 'Not sent: no email' };
const AVERY = 'email:avery@example.org';
const DEVON = 'email:devon@example.org';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

const cols = (grid: unknown[][]) => Object.fromEntries((grid[0] as string[]).map((h, i) => [h, i]));
const text = (html: string) => html.replace(/<!--[^>]*-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db, withWelcomeStamps(makeWorkbook(), STAMPS));
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe("People's Welcome email sent column", () => {
	test('is an optional header under both names', () => {
		expect(TABS.people.optional).toContain(WELCOME_HEADER);
		expect(TABS.people.optional).toContain(EMAIL_STATUS_HEADER);
		expect(WELCOME_HEADER).toBe('Welcome email sent');
		expect(EMAIL_STATUS_HEADER).toBe('Email Status');
	});

	test('the reader picks up either Welcome email sent or Email Status, as typed; null when blank or missing', () => {
		const base = makeWorkbook()['People'];
		expect(parsePeople(base, cols(base)).rows.every((p) => p.welcomeSent === null)).toBe(true);
		const grid = withWelcomeStamps(makeWorkbook(), STAMPS)['People'];
		const read = Object.fromEntries(parsePeople(grid, cols(grid)).rows.map((p) => [p.name, p.welcomeSent]));
		expect(read).toMatchObject({ ...STAMPS, 'Devon Testwell': null });

		const chips = { 'Avery Example': '4 Booked, Welcome', 'Blake Sample': 'Already onboarded' };
		const statusGrid = withWelcomeStamps(makeWorkbook(), chips, EMAIL_STATUS_HEADER)['People'];
		const readStatus = Object.fromEntries(parsePeople(statusGrid, cols(statusGrid)).rows.map((p) => [p.name, p.welcomeSent]));
		expect(readStatus).toMatchObject({ ...chips, 'Casey Placeholder': null });
	});

	test('a read stores it on the person', async () => {
		const rows = await db.select().from(schema.person).where(eq(schema.person.org_id, orgId));
		const by = Object.fromEntries(rows.map((p) => [p.name, p.welcome_sent]));
		expect(by['Avery Example']).toBe('Sent 2026-12-08');
		expect(by['Blake Sample']).toBe('Drafted 2026-12-08');
		expect(by['Casey Placeholder']).toBe('Not sent: no email');
		expect(by['Devon Testwell']).toBeNull();
	});

	test('Messages offers neither the Welcome email nor the own page email, stamped or not', async () => {
		const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const kinds = (await offers(db as never, group, new Date(), 'https://vhq.example.org')).map((o) => o.message.kind as string);
		expect(kinds).not.toContain('welcome');
		expect(kinds).not.toContain('link');
	});

	test('the person page shows the stamp when filled, and no line when blank', async () => {
		const draw = async (key: string) => {
			const data = (await person.load(await eventFor(db, orgId, { path: `/people/${encodeURIComponent(key)}`, params: { key } }) as never)) as Record<string, unknown>;
			return text(render(PersonPage as never, { props: { data, form: null } as never }).body);
		};
		expect(await draw(AVERY)).toContain('Welcome email sent Sent 2026-12-08');
		expect(await draw(DEVON)).not.toContain('Welcome email sent');
	});

	test('a group migrated to Email Status stores chips and shows them on the person page', async () => {
		const chips = { 'Avery Example': '4 Booked, Welcome' };
		const migratedOrg = await seededGroup(db, withWelcomeStamps(makeWorkbook(), chips, EMAIL_STATUS_HEADER));
		const rows = await db.select().from(schema.person).where(eq(schema.person.org_id, migratedOrg));
		expect(rows.find((p) => p.name === 'Avery Example')?.welcome_sent).toBe('4 Booked, Welcome');
		const data = (await person.load(await eventFor(db, migratedOrg, { path: `/people/${encodeURIComponent(AVERY)}`, params: { key: AVERY } }) as never)) as Record<string, unknown>;
		expect(text(render(PersonPage as never, { props: { data, form: null } as never }).body)).toContain('Welcome email sent 4 Booked, Welcome');
	});
});

describe('the Welcome email template', () => {
	test('is listed like every other email', () => {
		expect(EMAILS.welcome).toEqual({ name: 'Welcome email', may: ['first name', 'your link'], must: ['your link'], bcc: false });
	});

	test('without {your link} it is a problem', () => {
		expect(checkTemplate('welcome', { subject: 'Welcome', body: 'Hi {first name}.' })).toMatchObject({ tone: 'red', kind: 'needs', fillIn: 'your link' });
		expect(checkTemplate('welcome', { subject: 'Welcome', body: 'Hi {first name}. {form link}' })).toMatchObject({ tone: 'red', kind: 'unfit' });
	});

	test("the app's draft holds Lea's pieces as [bracketed] lines", () => {
		const d = defaultTemplates('Made-up Group').welcome;
		expect(d.body).toContain('{your link}');
		expect(checkTemplate('welcome', d)).toMatchObject({ tone: 'amber', kind: 'held', held: 4 });
		expect(d.body).not.toContain('\u2014');
	});
});
