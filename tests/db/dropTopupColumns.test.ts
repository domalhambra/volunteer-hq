import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, onTestFinished, test } from 'vitest';

/* Migration 0051 against a database built up to 0050, with made-up rows only. */

const MIGRATION = '0051_drop_topup_columns';
const RETIRED = ['assigned_at', 'assigned_by', 'booking_key', 'giver', 'giver_day', 'giver_kind', 'run_id'];

type Journal = { entries: { idx: number; tag: string }[] };
const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')) as Journal;
const statements = (tag: string) =>
	readFileSync(`drizzle/${tag}.sql`, 'utf8')
		.split('--> statement-breakpoint')
		.map((s) => s.trim())
		.filter(Boolean);

async function runFile(client: PGlite, tag: string) {
	for (const s of statements(tag)) await client.exec(s);
}

async function columns(db: PGlite): Promise<string[]> {
	const { rows } = await db.query<{ column_name: string }>(
		`select column_name from information_schema.columns where table_name = 'sheet_ask' order by column_name`
	);
	return rows.map((r) => r.column_name);
}

describe('migration 0051: the retired top-up columns leave sheet_ask', () => {
	test('it is in the journal', () => {
		expect(journal.entries.some((e) => e.tag === MIGRATION)).toBe(true);
	});

	test('the seven columns are dropped and an own-time request row stays whole', async () => {
		const db = new PGlite();
		onTestFinished(() => db.close());
		for (const e of journal.entries.filter((x) => x.tag < MIGRATION)) await runFile(db, e.tag);
		expect(await columns(db)).toEqual(expect.arrayContaining(RETIRED));

		const [{ id: org }] = (await db.query<{ id: string }>(`insert into org (name) values ('Made Up Group') returning id`)).rows;
		await db.query(
			`insert into sheet_ask (org_id, person_key, count, how, deliver_to, return_how, back_by, asked_at)
			 values ($1, 'person:made up', 8, 'dropoff', '1 Example Street', 'pickup', '2026-12-19', now())`,
			[org]
		);

		await runFile(db, MIGRATION);

		const after = await columns(db);
		for (const c of RETIRED) expect(after).not.toContain(c);
		expect(after).toEqual(expect.arrayContaining(['deliver_to', 'return_how', 'back_by', 'stack_id', 'closed_at']));
		const { rows } = await db.query<{ count: number; deliver_to: string; back_by: string }>(
			`select count, deliver_to, back_by::text as back_by from sheet_ask`
		);
		expect(rows).toEqual([{ count: 8, deliver_to: '1 Example Street', back_by: '2026-12-19' }]);
	});
});
