import { readFileSync } from 'node:fs';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { booking, message_sent, shift } from '../../src/lib/server/db/schema';
import { makeOrg, testDb } from '../helpers/db';

const FUTURE = '2999-01-01';
const PAST = '2000-01-01';

describe('Messages by step backfill', () => {
	test('the backfill stamps waiting app bookings a week back and leaves the rest null', async () => {
		const db = await testDb();
		const orgId = await makeOrg(db, 'Made Up Group');
		await db.insert(shift).values([
			{ org_id: orgId, source_key: 'shift:future', source_row: 0, place_key: 'place:test plaza', date: FUTURE, start_time: '10:00', end_time: '12:00', spots: 4 },
			{ org_id: orgId, source_key: 'shift:past', source_row: 1, place_key: 'place:test plaza', date: PAST, start_time: '10:00', end_time: '12:00', spots: 4 }
		]);
		const row = (key: string, source: string, state: 'booked' | 'confirmed', shift_key: string, n: number) => ({
			org_id: orgId, source_key: key, sheet_id: key, source_row: n, person_key: 'person:made up', shift_key, state, source, plus_one: false
		});
		await db.insert(booking).values([
			row('b:organizer', 'organizer', 'booked', 'shift:future', 0),
			row('b:signup', 'signup', 'confirmed', 'shift:future', 1),
			// The old page never offered You're booked for a booking on the volunteer's own link.
			row('b:volunteer', 'volunteer', 'booked', 'shift:future', 5),
			row('b:workbook', 'workbook', 'booked', 'shift:future', 2),
			row('b:sent', 'organizer', 'booked', 'shift:future', 3),
			row('b:past', 'organizer', 'booked', 'shift:past', 4)
		]);
		await db.insert(message_sent).values({ org_id: orgId, about: 'booked:b:sent', kind: 'booked', person_key: 'person:made up', at: new Date(), by: 'dana@example.org' });
		await db.update(booking).set({ booked_seen_at: null });

		const file = readFileSync('drizzle/0021_messages_by_step.sql', 'utf8');
		const backfill = file.split('--> statement-breakpoint').pop()!;
		const before = Date.now();
		await db.execute(sql.raw(backfill));
		const after = Date.now();

		const rows = await db.select().from(booking).where(eq(booking.org_id, orgId));
		const stamped = Object.fromEntries(rows.map((r) => [r.source_key, r.booked_seen_at !== null]));
		expect(stamped).toEqual({
			'b:organizer': true,
			'b:signup': true,
			'b:volunteer': false,
			'b:workbook': false,
			'b:sent': false,
			'b:past': false
		});
		// About 7 days before now, so deploy day is not inside any reminder window (which would hold back the reminder).
		const week = 7 * 86_400_000;
		for (const r of rows.filter((x) => x.booked_seen_at)) {
			expect(r.booked_seen_at!.getTime()).toBeGreaterThanOrEqual(before - week - 1000);
			expect(r.booked_seen_at!.getTime()).toBeLessThanOrEqual(after - week + 1000);
		}
	});
});
