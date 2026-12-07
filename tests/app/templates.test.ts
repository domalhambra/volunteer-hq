import { beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { offers } from '../../src/lib/server/app/outbox';
import { groupTemplates } from '../../src/lib/server/app/templates';
import { applyRead } from '../../src/lib/server/mirror/store';
import { forOrg } from '../../src/lib/server/db/scope';
import { readWorkbook } from '../../src/lib/workbook/read';
import { TABS, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import { makeWorkbook } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

const ORIGIN = 'https://app.example.org';
const FRI = 45996;
const SECOND_READ = new Date('2025-12-01T18:00:00Z');
const NOW = new Date('2025-12-02T15:00:00Z');

/** The made-up workbook plus one Tentative Shifts row for Devon on Friday. */
function grown(): Workbook {
	const base = makeWorkbook();
	const headerRow = Object.values(TABS).find((t) => t.name === 'Shifts')?.headerRow ?? 1;
	const headers = base.Shifts[headerRow - 1];
	const record: Record<string, Cell> = { Date: FRI, Time: '11am–2pm', Location: 'Test Plaza', Spots: '2 of 3', Volunteer: 'Devon Testwell', Status: 'Tentative', Confirmed: false };
	return { ...base, Shifts: [...base.Shifts.map((r) => r.slice()), headers.map((h) => record[String(h)] ?? null)] };
}

const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const bookedOne = async () => (await offers(db, await group(), NOW, ORIGIN)).find((o) => o.message.kind === 'booked')!.message;
const row = (tone: string, subject: string) =>
	forOrg(db, orgId).insert(schema.email_template, {
		source_key: 'booked',
		source_row: 10,
		sheet_id: null,
		subject,
		body: 'Hi {first name}. A made-up first line.\n\n{shift}\n\nYour page: {your link}',
		tone,
		check: tone === 'red' ? 'unknown' : 'ok'
	});

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
	const r = readWorkbook(grown());
	if (!r.ok) throw new Error('the made-up workbook did not read');
	await applyRead(db, orgId, r, SECOND_READ);
});

describe("the group's Email templates", () => {
	test("with no rows, You're booked is the app's own words", async () => {
		const m = await bookedOne();
		expect(m.body.startsWith("Hi Devon. You're booked. Thank you.")).toBe(true);
	});

	test("You're booked on Messages uses the group's changed template", async () => {
		await row('green', 'Made-up subject for {place}');
		const m = await bookedOne();
		expect(m.subject).toBe('Made-up subject for Test Plaza');
		expect(m.body.split('\n')[0]).toBe('Hi Devon. A made-up first line.');
		expect(m.body).toContain(`Your page: ${ORIGIN}/v/`);
		// A text keeps the app's own words.
		expect(m.text!.startsWith("Hi Devon. You're booked. Thank you.")).toBe(true);
	});

	test('a red row is never used', async () => {
		await row('red', 'Made-up subject for {place}');
		expect(await groupTemplates(db, orgId)).toEqual({});
		const m = await bookedOne();
		expect(m.subject).toBe("You're booked: Test Plaza, Dec 5");
		expect(m.body.startsWith("Hi Devon. You're booked. Thank you.")).toBe(true);
	});

	test("another group's rows are not read", async () => {
		await row('green', 'Made-up subject for {place}');
		const other = await seededGroup(db, makeWorkbook(), 'Another Made-up Group');
		expect(await groupTemplates(db, other)).toEqual({});
		expect(Object.keys(await groupTemplates(db, orgId))).toEqual(['booked']);
	});
});
