import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { org, person } from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { makeOrg, testDb } from '../helpers/db';

describe('group scoping', () => {
	test("one group cannot read, change or delete another group's rows", async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const b = await makeOrg(db, 'B');
		await forOrg(db, a).insert(person, { name: 'Made Up', source_key: 'k1', source_row: 2 });
		expect(await forOrg(db, b).select(person)).toEqual([]);
		await forOrg(db, b).update(person, { name: 'Changed' });
		await forOrg(db, b).delete(person);
		const rows = await forOrg(db, a).select(person);
		expect(rows).toHaveLength(1);
		expect(rows[0].name).toBe('Made Up');
	});

	test('update and delete with a filter stay inside the group', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const b = await makeOrg(db, 'B');
		await forOrg(db, a).insert(person, { name: 'One', source_key: 'k1', source_row: 2 });
		await forOrg(db, b).insert(person, { name: 'One', source_key: 'k1', source_row: 2 });
		await forOrg(db, a).update(person, { name: 'Two' }, eq(person.source_key, 'k1'));
		expect((await forOrg(db, b).select(person))[0].name).toBe('One');
		await forOrg(db, a).delete(person, eq(person.source_key, 'k1'));
		expect(await forOrg(db, a).select(person)).toEqual([]);
		expect(await forOrg(db, b).select(person)).toHaveLength(1);
	});

	test('the same source_key twice in one group is refused', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const scoped = forOrg(db, a);
		await scoped.insert(person, { name: 'One', source_key: 'k1', source_row: 2 });
		await expect(
			scoped.insert(person, { name: 'Two', source_key: 'k1', source_row: 3 })
		).rejects.toThrow();
	});

	test('the same source_key in two groups is allowed', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const b = await makeOrg(db, 'B');
		await forOrg(db, a).insert(person, { name: 'One', source_key: 'k1', source_row: 2 });
		await forOrg(db, b).insert(person, { name: 'One', source_key: 'k1', source_row: 2 });
		expect(await forOrg(db, b).select(person)).toHaveLength(1);
	});

	test('a table with no org_id column is refused', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		// The types already refuse this; the cast proves the runtime refusal too.
		const noOrgId = org as never;
		await expect(forOrg(db, a).select(noOrgId)).rejects.toThrow(/org_id/);
		await expect(forOrg(db, a).update(noOrgId, {})).rejects.toThrow(/org_id/);
		await expect(forOrg(db, a).delete(noOrgId)).rejects.toThrow(/org_id/);
	});

	test('an update that carries org_id or id is refused and the row stays put', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const b = await makeOrg(db, 'B');
		await forOrg(db, a).insert(person, { name: 'One', source_key: 'k1', source_row: 2 });
		const widened: Record<string, unknown> = { org_id: b };
		await expect(forOrg(db, a).update(person, widened)).rejects.toThrow(/org_id/);
		await expect(forOrg(db, a).update(person, { id: a } as Record<string, unknown>)).rejects.toThrow(
			/id/
		);
		expect(await forOrg(db, a).select(person)).toHaveLength(1);
		expect(await forOrg(db, b).select(person)).toEqual([]);
	});
});
