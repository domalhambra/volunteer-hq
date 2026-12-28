import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { import_run } from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { latestCountedRun, latestGoodRun, latestGoodRuns } from '../../src/lib/server/mirror/latestRun';
import { makeOrg, testDb } from '../helpers/db';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 12, minute));
const COUNTS = { People: { rowsIn: 1, placed: 1, listed: 0 } } as never;

describe('the newest good read', () => {
	test('is found among older, failed and other groups\' runs, and only the asked number comes back', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const b = await makeOrg(db, 'B');
		const run = (org: string, minute: number, ok: boolean, counts: never | null = null) =>
			forOrg(db, org).insert(import_run, { started_at: at(minute), ok, counts });
		// Not in time order, so the order comes from started_at.
		await run(a, 3, true);
		await run(a, 1, true, COUNTS);
		await run(a, 2, true, COUNTS);
		await run(a, 4, false);
		await run(b, 5, true, COUNTS);

		expect((await latestGoodRuns(db, a, 2)).map((r) => r.started_at)).toEqual([at(3), at(2)]);
		expect((await latestGoodRun(db, a))?.started_at).toEqual(at(3));
		expect((await latestCountedRun(db, a))?.started_at).toEqual(at(2));
	});

	test('is undefined before the first good read', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await forOrg(db, a).insert(import_run, { started_at: at(1), ok: false });
		expect(await latestGoodRun(db, a)).toBeUndefined();
		expect(await latestCountedRun(db, a)).toBeUndefined();
	});

	// A group keeps up to about 2,000 runs. Selecting them all on every read used up Neon's transfer.
	test('no code selects every run to find the newest', () => {
		const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|svelte)$/.test(f));
		const whole = files.filter((f) =>
			/\.select\(\s*schema\.import_run\s*(\)|,\s*eq\(\s*schema\.import_run\.ok,\s*true\s*\)\s*\))/.test(readFileSync(join('src', f), 'utf8'))
		);
		expect(whole).toEqual([]);
	});
});
