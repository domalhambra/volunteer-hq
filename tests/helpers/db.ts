import { mkdirSync, rmSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { onTestFinished } from 'vitest';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { Db } from '../../src/lib/server/db/client';
import * as schema from '../../src/lib/server/db/schema';
import { SNAPSHOT_DIR_ENV } from '../setup/dbSnapshot';

type Template = {
	dataDir: Blob | File;
	fsBundle: Blob;
};

const require = createRequire(import.meta.url);
const START_PARAMS = [...PGlite.defaultStartParams, '-c', 'shared_buffers=4MB'];
const SNAPSHOT_FILE = 'snapshot.tar';
const LOCK_DIR = 'build.lock';
const WAIT_MS = 25;
const MAX_WAIT_MS = 60_000;

let templatePromise: Promise<Template> | undefined;

async function buildSnapshot(fsBundle: Blob): Promise<Blob | File> {
	const base = await PGlite.create({ fsBundle, startParams: START_PARAMS });
	try {
		await migrate(drizzle(base, { schema }), { migrationsFolder: 'drizzle' });
		await base.exec('CHECKPOINT');
		return await base.dumpDataDir('none');
	} finally {
		await base.close();
	}
}

async function readSnapshotFile(path: string): Promise<Blob | undefined> {
	try {
		const buf = await readFile(path);
		return new Blob([buf], { type: 'application/x-tar' });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
		throw error;
	}
}

async function loadOrBuildTemplate(): Promise<Template> {
	const fsBundle = new Blob([await readFile(require.resolve('@electric-sql/pglite/pglite.data'))]);
	const dir = process.env[SNAPSHOT_DIR_ENV];
	if (!dir) {
		return { dataDir: await buildSnapshot(fsBundle), fsBundle };
	}

	const snapshotPath = join(dir, SNAPSHOT_FILE);
	const lockPath = join(dir, LOCK_DIR);
	const deadline = Date.now() + MAX_WAIT_MS;

	while (Date.now() < deadline) {
		const existing = await readSnapshotFile(snapshotPath);
		if (existing) return { dataDir: existing, fsBundle };

		let locked = false;
		try {
			mkdirSync(lockPath);
			locked = true;
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code;
			if (code === 'ENOENT') break; // temp dir gone; fall back to local build
			if (code !== 'EEXIST') throw error;
		}

		if (locked) {
			try {
				const again = await readSnapshotFile(snapshotPath);
				if (again) return { dataDir: again, fsBundle };
				const dataDir = await buildSnapshot(fsBundle);
				const tmpPath = join(dir, `${SNAPSHOT_FILE}.${process.pid}.tmp`);
				try {
					await writeFile(tmpPath, Buffer.from(await dataDir.arrayBuffer()));
					await rename(tmpPath, snapshotPath);
				} catch {
					rmSync(tmpPath, { force: true });
				}
				return { dataDir, fsBundle };
			} finally {
				rmSync(lockPath, { recursive: true, force: true });
			}
		}

		await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
	}

	return { dataDir: await buildSnapshot(fsBundle), fsBundle };
}

function getTemplate(): Promise<Template> {
	templatePromise ??= loadOrBuildTemplate().catch((error) => {
		templatePromise = undefined;
		throw error;
	});
	return templatePromise;
}

/** A fresh in-memory Postgres with every migration applied, closed when the test ends. */
export async function testDb(): Promise<Db> {
	let client: PGlite | undefined;
	onTestFinished(() => client?.close());
	const { dataDir, fsBundle } = await getTemplate();
	client = await PGlite.create({
		loadDataDir: dataDir,
		fsBundle,
		startParams: START_PARAMS
	});
	return drizzle(client, { schema }) as unknown as Db;
}

/** Makes a group and returns its id. */
export async function makeOrg(db: Db, name: string): Promise<string> {
	const [row] = await db.insert(schema.org).values({ name }).returning({ id: schema.org.id });
	return row.id;
}
