import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, onTestFinished, test } from 'vitest';

/* Migration 0042 against a database built up to 0041, with made-up rows only. */

const MIGRATION = '0042_drop_ask_lapsed_deliverer';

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

/** A fresh database with every migration before 0042 applied. */
async function before0042(): Promise<PGlite> {
	const client = new PGlite();
	onTestFinished(() => client.close());
	for (const e of journal.entries.filter((x) => x.tag < MIGRATION)) await runFile(client, e.tag);
	return client;
}

describe('migration 0042: the ask link, the lapsed state and booking.deliverer go', () => {
	test('it is the last migration in the journal', () => {
		expect(journal.entries.at(-1)?.tag).toBe(MIGRATION);
	});

	test('ask tokens are deleted, lapsed bookings read declined, and the deliverer column is dropped; the rest stays', async () => {
		const db = await before0042();
		const [{ id: org }] = (await db.query<{ id: string }>(`insert into org (name) values ('Made Up Group') returning id`)).rows;
		const booking = (key: string, state: string, deliverer: string | null) =>
			db.query(
				`insert into booking (org_id, source_key, source_row, person_key, shift_key, state, source, plus_one, deliverer)
				 values ($1, $2, 0, 'person:made up', 'shift:made up', $3, 'workbook', false, $4)`,
				[org, key, state, deliverer]
			);
		await booking('b:lapsed', 'lapsed', null);
		await booking('b:booked', 'booked', 'Finley Mock');
		await booking('b:declined', 'declined', null);
		const token = (t: string, kind: string, bookingKey: string | null) =>
			db.query(`insert into token (org_id, token, kind, person_key, booking_key, created_at) values ($1, $2, $3, 'person:made up', $4, now())`, [
				org,
				t,
				kind,
				bookingKey
			]);
		await token('made-up-ask-token', 'ask', 'b:lapsed');
		await token('made-up-person-token', 'person', null);
		await token('made-up-runner-token', 'runner', null);

		await runFile(db, MIGRATION);

		const states = (await db.query<{ source_key: string; state: string }>(`select source_key, state from booking order by source_key`)).rows;
		expect(states).toEqual([
			{ source_key: 'b:booked', state: 'booked' },
			{ source_key: 'b:declined', state: 'declined' },
			{ source_key: 'b:lapsed', state: 'declined' }
		]);
		const kinds = (await db.query<{ kind: string }>(`select kind from token order by kind`)).rows.map((r) => r.kind);
		expect(kinds).toEqual(['person', 'runner']);
		const columns = (
			await db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_name = 'booking'`)
		).rows.map((r) => r.column_name);
		expect(columns).not.toContain('deliverer');
		expect(columns).toContain('state');
	});

	test('it runs on an empty database', async () => {
		const db = await before0042();
		await runFile(db, MIGRATION);
		expect((await db.query(`select * from token`)).rows).toEqual([]);
	});
});
