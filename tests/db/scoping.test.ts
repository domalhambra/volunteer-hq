import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { handoff, org, person, run_suggestion, sheet_ask, sheet_log_open, sheet_plan, sheet_run, sheet_stack, shift_report } from '../../src/lib/server/db/schema';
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

	test('updateReturning changes and answers only the group\'s own rows', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const b = await makeOrg(db, 'B');
		await forOrg(db, a).insert(person, { name: 'One', source_key: 'k1', source_row: 2 });
		await forOrg(db, b).insert(person, { name: 'One', source_key: 'k1', source_row: 2 });
		const changed = await forOrg(db, a).updateReturning(person, { name: 'Two' }, eq(person.source_key, 'k1'));
		expect(changed.map((r) => r.name)).toEqual(['Two']);
		expect((await forOrg(db, b).select(person))[0].name).toBe('One');
		expect(await forOrg(db, b).updateReturning(person, { name: 'Three' }, eq(person.source_key, 'nope'))).toEqual([]);
		await expect(forOrg(db, a).updateReturning(person, { org_id: b } as never)).rejects.toThrow();
	});

	test('newest answers only the asked number of the group\'s own rows, highest first', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const b = await makeOrg(db, 'B');
		for (const [i, name] of ['One', 'Two', 'Three'].entries()) {
			await forOrg(db, a).insert(person, { name, source_key: `k${i}`, source_row: i + 2 });
		}
		await forOrg(db, b).insert(person, { name: 'Other', source_key: 'k9', source_row: 99 });
		const names = async (limit: number) => (await forOrg(db, a).newest(person, person.source_row, limit)).map((r) => r.name);
		expect(await names(2)).toEqual(['Three', 'Two']);
		expect(await names(9)).toEqual(['Three', 'Two', 'One']);
		const filtered = await forOrg(db, a).newest(person, person.source_row, 1, eq(person.name, 'One'));
		expect(filtered.map((r) => r.name)).toEqual(['One']);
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

	const plan = (booking: string) => ({
		booking_key: booking,
		person_key: 'email:a@example.org',
		shift_key: 's1',
		has: 'have' as const,
		answered_at: new Date(),
		answered_by: 'organizer@example.org'
	});
	const report = (booking: string) => ({
		booking_key: booking,
		person_key: 'email:a@example.org',
		shift_key: 's1',
		went: 'yes' as const,
		answered_by: 'organizer@example.org'
	});

	test('sheet_plan, shift_report, sheet_stack, sheet_log_open and run_suggestion carry org_id', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const b = await makeOrg(db, 'B');
		const [run] = await forOrg(db, a).insert(sheet_run, { kind: 'pickup', person_key: 'p', date: '2025-12-03' });
		await forOrg(db, a).insert(sheet_plan, plan('b1'));
		await forOrg(db, a).insert(shift_report, report('b1'));
		await forOrg(db, a).insert(sheet_stack, { person_key: 'p', opened_at: new Date() });
		await forOrg(db, a).insert(sheet_log_open, { sheet_id: 'x1', row: 4 });
		await forOrg(db, a).insert(run_suggestion, { run_id: run.id, by: 'p', created_at: new Date() });
		await forOrg(db, a).insert(sheet_ask, {
			person_key: 'p',
			count: 5,
			how: 'dropoff',
			deliver_to: '12 Oak St',
			delivery_instructions: 'Side porch',
			plan_text: 'Farmers market',
			return_how: 'pickup',
			return_where: 'My address: 12 Oak St',
			back_by: '2026-12-19',
			anything_else: 'Afternoon works',
			asked_at: new Date()
		});
		for (const t of [sheet_plan, shift_report, sheet_stack, sheet_log_open, run_suggestion, sheet_ask]) {
			expect(await forOrg(db, a).select(t)).toHaveLength(1);
			expect(await forOrg(db, b).select(t)).toEqual([]);
		}
	});

	test('one sheet_plan and one shift_report per booking in a group', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const b = await makeOrg(db, 'B');
		await forOrg(db, a).insert(sheet_plan, plan('b1'));
		await expect(forOrg(db, a).insert(sheet_plan, plan('b1'))).rejects.toThrow();
		await forOrg(db, b).insert(sheet_plan, plan('b1'));
		await forOrg(db, a).insert(shift_report, report('b1'));
		await expect(forOrg(db, a).insert(shift_report, report('b1'))).rejects.toThrow();
		await forOrg(db, b).insert(shift_report, report('b1'));
	});

	test('two stacks in a group cannot hold one Sheet log ID; null is fine twice', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const b = await makeOrg(db, 'B');
		const stack = (id: string | null) => ({ person_key: 'p', sheet_log_id: id, opened_at: new Date() });
		await forOrg(db, a).insert(sheet_stack, stack('L1'));
		await expect(forOrg(db, a).insert(sheet_stack, stack('L1'))).rejects.toThrow();
		await forOrg(db, b).insert(sheet_stack, stack('L1'));
		await forOrg(db, a).insert(sheet_stack, stack(null));
		await forOrg(db, a).insert(sheet_stack, stack(null));
		expect(await forOrg(db, a).select(sheet_stack)).toHaveLength(3);
	});

	test('a run with no runner, and a handoff that names one, both store and read back', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await forOrg(db, a).insert(sheet_run, { kind: 'delivery', person_key: 'p', date: '2025-12-03' });
		expect((await forOrg(db, a).select(sheet_run)).map((r) => r.runner)).toEqual([null]);
		await forOrg(db, a).insert(handoff, { source_key: 'h1', source_row: 2, person_key: 'p', date: '2025-12-03', runner_key: 'email:r@example.org' });
		expect((await forOrg(db, a).select(handoff)).map((h) => h.runner_key)).toEqual(['email:r@example.org']);
	});
});
