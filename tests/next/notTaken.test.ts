import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { testDb } from '../helpers/db';
import * as schema from '../../src/lib/server/db/schema';
import { neverTaken, notTaken } from '../../src/lib/server/next/notTaken';

const T = (m: number) => new Date(Date.UTC(2027, 0, 1, 17, m));

async function withWrites(rows: { tab: string; at: Date; held?: string; gaveUp?: boolean }[]) {
	const db = await testDb();
	const [org] = await db.insert(schema.org).values({ name: 'Made-up Group', time_zone: 'America/New_York', mode: 'synced', slug: 'made-up' }).returning();
	await db.insert(schema.sheet_write).values(
		rows.map((r, i) => ({
			org_id: org.id,
			tab: r.tab,
			sheet_id: `ROW${i}`,
			kind: 'update' as const,
			cells: { Phone: '(202) 555-0777' },
			record_key: `email:p${i}@example.org`,
			created_at: r.at,
			last_error: r.held ?? null,
			held_at: r.held ? r.at : null,
			given_up_at: r.gaveUp ? r.at : null,
			written_at: !r.held && !r.gaveUp ? r.at : null
		}))
	);
	return { db, orgId: org.id };
}

describe('a change the spreadsheet turned down', () => {
	it('is never called saved, and is told once for a person', async () => {
		const { db, orgId } = await withWrites([{ tab: 'People', at: T(5), held: 'edited' }]);
		expect(await neverTaken(db, orgId)).toBe(1);
		const why = await notTaken(db, orgId, T(5));
		expect(why).toMatch(/^Not saved in the spreadsheet\. Someone changed the same cell on the People tab/);
		expect(why).not.toMatch(/\b(it|them|they|this|here)\b/i);
		expect(why).not.toContain('555');
		expect(await neverTaken(db, orgId)).toBe(0);
	});

	it('stays listed for a booking, whose volunteer may need a call', async () => {
		const { db, orgId } = await withWrites([{ tab: 'Shifts', at: T(5), held: 'changed' }]);
		expect(await notTaken(db, orgId, T(5))).toContain('may have been sorted');
		expect(await neverTaken(db, orgId)).toBe(1);
	});

	it('says nothing when the spreadsheet took the save, or when an older save was turned down', async () => {
		const { db, orgId } = await withWrites([{ tab: 'People', at: T(1), held: 'edited' }, { tab: 'People', at: T(5) }]);
		expect(await notTaken(db, orgId, T(4))).toBeNull();
		const [old] = await db.select().from(schema.sheet_write).where(eq(schema.sheet_write.created_at, T(1)));
		expect(old.dismissed_at).toBeNull();
	});

	it('counts a write the app gave up on, and every new page shows the count', async () => {
		const { db, orgId } = await withWrites([{ tab: 'Places', at: T(1), gaveUp: true }]);
		expect(await neverTaken(db, orgId)).toBe(1);
		const page = readFileSync('src/routes/(next)/+layout.svelte', 'utf8');
		expect(page).toContain('did not go into the spreadsheet.');
		expect(page).toContain('/home/problems');
	});
});
