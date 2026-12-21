/**
 * Creates one temporary folder per Vitest run so isolated test-file workers can
 * share a single migrated PGlite snapshot (`tests/helpers/db.ts`), then removes
 * it when the run ends. Does no database work itself, so files that never call
 * `testDb()` pay nothing.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const SNAPSHOT_DIR_ENV = 'VHQ_TEST_DB_SNAPSHOT_DIR';

export default function setup(): () => void {
	const dir = mkdtempSync(join(tmpdir(), 'vhq-test-db-'));
	process.env[SNAPSHOT_DIR_ENV] = dir;
	const cleanup = () => rmSync(dir, { recursive: true, force: true });
	process.once('exit', cleanup);
	return () => {
		process.off('exit', cleanup);
		cleanup();
	};
}
