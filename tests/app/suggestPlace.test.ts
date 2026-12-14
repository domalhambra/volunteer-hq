import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { suggestPlace } from '../../src/lib/server/app/suggestPlace';
import { runRead } from '../../src/lib/server/mirror/run';
import { parseDate } from '../../src/lib/workbook/cells';
import { PLACES_HEADERS, withPlaces } from '../fixtures/workbook';
import { makeOrg, testDb } from '../helpers/db';
import { sheetsHolding as fakeSheets } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';

const token = async () => 'test-token';
const NOW = new Date('2026-12-14T15:00:00Z');

async function setupSynced() {
	const db = await testDb();
	const wb = withPlaces(syncedWorkbook(), [...PLACES_HEADERS, 'Start time', 'End time']);
	const g = fakeSheets(wb, syncedCompute);
	const orgId = await makeOrg(db, 'Made-up Group');
	await db.update(schema.org).set({ workbook_id: 'wb-suggest', mode: 'synced' }).where(eq(schema.org.id, orgId));
	await runRead(db, orgId, NOW, g.fetch, { token });
	const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	const [avery] = await forOrg(db, orgId).select(schema.person, eq(schema.person.email, 'avery@example.org'));
	return { db, orgId, group, person: avery, g };
}

describe('suggestPlace server module', () => {
	test('queues and drains a regular spot to Places with Status Suggested', async () => {
		const { db, orgId, group, person, g } = await setupSynced();
		const res = await suggestPlace(
			db,
			group,
			person,
			{
				name: 'Maple Bookstore',
				kind: 'location',
				address: '210 Maple Ave NW',
				ward: 'Ward 2',
				days: ['Mon', 'Thu', 'Sat'],
				goDate: '2026-12-19',
				from: '10:00 AM',
				to: '1:00 PM',
				note: 'Outside the main entrance'
			},
			NOW,
			g.writer
		);
		expect(res).toEqual({
			ok: true,
			saved: true,
			duplicate: false,
			writtenName: 'Maple Bookstore',
			cells: {
				Name: 'Maple Bookstore',
				Type: 'Location',
				Status: 'Suggested',
				Area: 'Ward 2',
				Address: '210 Maple Ave NW',
				'Days (locations)': 'Mon, Thu, Sat',
				'Start time': '10:00 AM',
				'End time': '1:00 PM',
				Notes: 'Suggested by Avery on Mon, Dec 14 for Sat, Dec 19, 10:00 AM\u20131:00 PM. Note: Outside the main entrance'
			}
		});

		const headers = g.wb.Places[0];
		const lastRow = g.wb.Places.at(-1)!;
		expect(lastRow[headers.indexOf('Name')]).toBe('Maple Bookstore');
		expect(lastRow[headers.indexOf('Type')]).toBe('Location');
		expect(lastRow[headers.indexOf('Status')]).toBe('Suggested');
		expect(lastRow[headers.indexOf('Send volunteers')]).toBeUndefined();
		expect(lastRow[headers.indexOf('Priority')]).toBeUndefined();
		expect(lastRow[headers.indexOf('Hours')]).toBeUndefined();

		// Reading the workbook keeps Suggested places off booking.
		await runRead(db, orgId, new Date('2026-12-14T15:05:00Z'), g.fetch, { token });
		const [place] = await forOrg(db, orgId).select(schema.place, eq(schema.place.name, 'Maple Bookstore'));
		expect(place.send_volunteers).toBe(false);
	});

	test('queues and drains a one-time event and adds (suggested) when the name clashes', async () => {
		const { db, group, person, g } = await setupSynced();
		const res = await suggestPlace(
			db,
			group,
			person,
			{
				name: '  example market  ',
				kind: 'event',
				address: '500 Plaza Dr',
				ward: 'Not sure',
				eventDate: '2026-12-20',
				goDate: '2026-12-20',
				from: '12:00 PM',
				to: '3:30 PM'
			},
			NOW,
			g.writer
		);
		expect(res).toMatchObject({
			ok: true,
			saved: true,
			duplicate: false,
			writtenName: 'example market (suggested)',
			cells: {
				Name: 'example market (suggested)',
				Type: 'Event',
				Status: 'Suggested',
				Address: '500 Plaza Dr',
				'Date (events)': '2026-12-20',
				'Start time': '12:00 PM',
				'End time': '3:30 PM',
				Notes: 'Suggested by Avery on Mon, Dec 14 for Sun, Dec 20, 12:00 PM\u20133:30 PM.'
			}
		});
		const headers = g.wb.Places[0];
		const lastRow = g.wb.Places.at(-1)!;
		expect(lastRow[headers.indexOf('Area')]).toBeUndefined();
		const dateCell = lastRow[headers.indexOf('Date (events)')];
		expect(typeof dateCell).toBe('number');
		expect(parseDate(dateCell)).toEqual({ ok: true, iso: '2026-12-20' });
	});

	test('double submit adds only one row, while a different suggestion adds a second row', async () => {
		const { db, orgId, group, person, g } = await setupSynced();
		const beforeRows = g.wb.Places.length;
		const payload = {
			name: 'Harbor Plaza',
			kind: 'location',
			ward: 'Ward 5',
			days: ['Fri'],
			goDate: '2026-12-18',
			from: '2:00 PM',
			to: '5:00 PM'
		};
		const first = await suggestPlace(db, group, person, payload, NOW, g.writer);
		const second = await suggestPlace(db, group, person, payload, NOW, g.writer);
		expect(first).toMatchObject({ ok: true, saved: true, duplicate: false });
		expect(second).toMatchObject({ ok: true, saved: true, duplicate: true });
		expect(g.wb.Places).toHaveLength(beforeRows + 1);
		const writes = await forOrg(db, orgId).select(schema.sheet_write, eq(schema.sheet_write.tab, 'Places'));
		expect(writes).toHaveLength(1);

		const distinct = await suggestPlace(db, group, person, { ...payload, name: 'South Pier' }, NOW, g.writer);
		expect(distinct).toMatchObject({ ok: true, saved: true, duplicate: false });
		expect(g.wb.Places).toHaveLength(beforeRows + 2);
	});

	test('writes nothing when the group has no workbook (moved or mirror)', async () => {
		const { db, orgId, group, person, g } = await setupSynced();
		const movedGroup = { ...group, mode: 'moved' as const, workbook_id: null };
		const before = g.wb.Places.length;
		const res = await suggestPlace(
			db,
			movedGroup,
			person,
			{ name: 'Nowhere Cafe', kind: 'location', goDate: '2026-12-19' },
			NOW,
			g.writer
		);
		expect(res).toEqual({ ok: true, saved: false, reason: 'no-workbook' });
		expect(g.wb.Places).toHaveLength(before);
		const writes = await forOrg(db, orgId).select(schema.sheet_write, eq(schema.sheet_write.tab, 'Places'));
		expect(writes).toHaveLength(0);
	});
});
