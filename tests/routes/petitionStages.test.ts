import { beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as stages from '../../src/routes/(app)/petition/stages/+page.server';
import type { StackCard } from '../../src/lib/server/app/stages';
import stagesPage from '../../src/routes/(app)/petition/stages/+page.svelte';
import * as sheets from '../../src/routes/(app)/petition/sheets/+page.server';
import sheetsPage from '../../src/routes/(app)/petition/sheets/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-04T14:00:00Z'));
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
	return () => vi.useRealTimers();
});

describe('every stack, by stage', () => {
	test("a column per Sheet log stage in the workbook's words; read-only before the move", async () => {
		const data = await stages.load(await eventFor(db, orgId, { path: '/petition/stages' }));
		const body = text(render(stagesPage as never, { props: { data, form: null } as never }).body);
		for (const s of ['Cancelled', 'Need sheets', 'Drop-off/pickup scheduled', 'Shift cancelled, sheets out', 'In use', 'Due for pickup', 'Collection scheduled', 'Collected', 'Counted', 'Verified']) expect(body).toContain(s);
		expect(body).toContain('This page shows it; it changes nothing.');
		expect(body).not.toContain('Plan a pickup');
		expect(body).toContain('Deliveries and pickups, the next 7 days');
	});

	test('an own-sheets stack with no Delivered on and blank Sheets lands in In use / Due for pickup, not Need sheets or Cancelled (audit row 33)', async () => {
		await db.insert(schema.sheet_request).values({
			org_id: orgId,
			source_key: 'sheetlog:SOWN00000001',
			source_row: 20,
			sheet_id: 'SOWN00000001',
			person_key: 'email:avery@example.org',
			volunteer: 'Avery Example',
			sheets_needed: null,
			signatures_on_hand: 7,
			notes: 'Own sheets'
		});
		await db
			.update(schema.booking)
			.set({ stack_sheet_id: 'SOWN00000001', with_circulator: 7, attendance: 'showed' })
			.where(and(eq(schema.booking.person_key, 'email:avery@example.org'), eq(schema.booking.shift_key, 'shift:place:example market:2025-12-04:09:00-12:00')));
		const data = await stages.load(await eventFor(db, orgId, { path: '/petition/stages' }));
		if (!data) throw new Error('missing stages data');
		const card = data.columns.flatMap((col: { cards: StackCard[] }) => col.cards).find((c: StackCard) => c.key === 'SOWN00000001');
		expect(card).toMatchObject({ stage: 'In use', due: '2025-12-05', signatures: 7 });

		// On the next day (2025-12-05), the same own-sheets stack moves to Due for pickup.
		vi.setSystemTime(new Date('2025-12-05T14:00:00Z'));
		const nextDay = await stages.load(await eventFor(db, orgId, { path: '/petition/stages' }));
		if (!nextDay) throw new Error('missing next-day stages data');
		expect(nextDay.columns.flatMap((col: { cards: StackCard[] }) => col.cards).find((c: StackCard) => c.key === 'SOWN00000001')).toMatchObject({
			stage: 'Due for pickup',
			due: '2025-12-05',
			overdue: false
		});
	});
});

describe('signatures still with shift volunteers', () => {
	test('listed on Who has sheets, after shifts, by way back', async () => {
		await db
			.update(schema.booking)
			.set({ with_circulator: 12 })
			.where(and(eq(schema.booking.person_key, 'email:avery@example.org'), eq(schema.booking.shift_key, 'shift:place:example market:2025-12-04:09:00-12:00')));
		const data = await sheets.load(await eventFor(db, orgId, { path: '/petition/sheets' }));
		const body = text(render(sheetsPage as never, { props: { data, form: null } as never }).body);
		expect(body).toContain('After shifts: signatures to collect · 1');
		expect(body).toContain('12 signatures from 1 shift are still with shift volunteers.');
		expect(body).toMatch(/Avery Example .*Example Market.* Avery has 12 signatures\. No way back yet\./);
		expect(body).toContain('Type who collects them in Who collects on the Sheet log.');
	});
});
