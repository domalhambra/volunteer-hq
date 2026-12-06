import { eq, sql } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { backfillLine, backfillPickupLinks } from '../../scripts/backfillPickupLinks.mjs';
import { makeOrg, testDb } from '../helpers/db';

// Made-up rows only.
describe('the pickup link backfill (Dom, 2026-12-06)', () => {
	test('links the one clean fit, leaves the ambiguous and the none, never touches a linked row, and runs again as a no-op', async () => {
		const db = await testDb();
		const orgId = await makeOrg(db, 'Made-up Group');
		const query = (text: string) => db.execute(sql.raw(text)) as unknown as Promise<{ rows: Record<string, unknown>[] }>;
		let row = 0;
		const shift = (key: string, date: string) => db.insert(schema.shift).values({ org_id: orgId, source_key: key, source_row: ++row, place_key: 'pl', date, start_time: '10:00', end_time: '12:00', spots: 2 });
		const booking = (key: string, person: string, shiftKey: string) => db.insert(schema.booking).values({ org_id: orgId, source_key: key, source_row: ++row, person_key: person, shift_key: shiftKey, state: 'booked' });
		const pickup = async (person: string, date: string, link: Partial<typeof schema.sheet_run.$inferInsert> = {}) =>
			(await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'pickup', person_key: person, runner: 'Alex Sample', date, ...link }).returning())[0];

		// Clean: Rowan held one shift, had sheets dropped off before it, and one pickup after.
		await shift('s-rowan', '2026-12-03');
		await booking('b-rowan', 'rowan', 's-rowan');
		const [drop] = await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: 'rowan', runner: 'Alex Sample', date: '2026-12-01' }).returning();
		const clean = await pickup('rowan', '2026-12-04');
		// Ambiguous: Blake held Thursday and Saturday, and one pickup after both.
		await shift('s-thu', '2026-12-03');
		await shift('s-sat', '2026-12-05');
		await booking('b-thu', 'blake', 's-thu');
		await booking('b-sat', 'blake', 's-sat');
		const ambiguous = await pickup('blake', '2026-12-06');
		// None: Casey's pickup has no shift on or before it.
		const none = await pickup('casey', '2026-12-06');
		// Already linked: Jordan's pickup names its booking; the backfill leaves it as it is.
		await shift('s-jordan', '2026-12-03');
		await booking('b-jordan', 'jordan', 's-jordan');
		const linked = await pickup('jordan', '2026-12-04', { booking_key: 'b-jordan-elsewhere' });

		const first = await backfillPickupLinks(query);
		expect(first).toEqual({ linked: 1, ambiguous: 1, none: 1 });
		expect(backfillLine(first)).toBe('pickup links: 1 linked, 1 ambiguous, 1 none');
		const get = async (id: string) => (await db.select().from(schema.sheet_run).where(eq(schema.sheet_run.id, id)))[0];
		expect(await get(clean.id)).toMatchObject({ booking_key: 'b-rowan', closes_run: drop.id });
		expect(await get(ambiguous.id)).toMatchObject({ booking_key: null, closes_run: null });
		expect(await get(none.id)).toMatchObject({ booking_key: null, closes_run: null });
		expect(await get(linked.id)).toMatchObject({ booking_key: 'b-jordan-elsewhere', closes_run: null });

		// Again: nothing left to link.
		expect(await backfillPickupLinks(query)).toEqual({ linked: 0, ambiguous: 1, none: 1 });
		expect(await get(clean.id)).toMatchObject({ booking_key: 'b-rowan', closes_run: drop.id });
	});
});
