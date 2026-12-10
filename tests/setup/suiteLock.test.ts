import { mkdirSync, mkdtempSync, utimesSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import config from '../../vite.config';
import { STALE_MS, hasFileFilter, isStale, release, tryTake, vitestArgs } from './suiteLock';

const freshDir = () => mkdtempSync(join(tmpdir(), 'vhq-lock-'));

describe('which runs take the lock', () => {
	it('a plain run is a full suite', () => {
		expect(hasFileFilter(['run'])).toBe(false);
		expect(hasFileFilter([])).toBe(false);
		expect(hasFileFilter(['run', '--reporter', 'dot', '-t', 'wards'])).toBe(false);
	});

	it('a run that names files skips it', () => {
		expect(hasFileFilter(['run', 'tests/schedule/wards.test.ts'])).toBe(true);
		expect(hasFileFilter(['run', '--reporter=dot', 'tests/smoke'])).toBe(true);
		expect(hasFileFilter(['related', 'src/lib/x.ts'])).toBe(true);
	});

	it('reads the arguments after the vitest script', () => {
		expect(vitestArgs(['/bin/node', '/x/node_modules/.bin/vitest', 'run', 'a.test.ts'])).toEqual([
			'run',
			'a.test.ts'
		]);
		expect(vitestArgs(['/bin/node', '/x/node_modules/vitest/vitest.mjs', 'run'])).toEqual(['run']);
	});
});

describe('the lock', () => {
	it('lets one holder in and keeps a second out', () => {
		const lock = join(freshDir(), 'lock');
		expect(tryTake(lock)).toBe(true);
		expect(tryTake(lock)).toBe(false);
		release(lock);
		expect(existsSync(lock)).toBe(false);
	});

	it('clears a lock whose owner process is gone', () => {
		const lock = join(freshDir(), 'lock');
		mkdirSync(lock);
		writeFileSync(join(lock, 'owner'), '999999 2026-12-09T00:00:00Z\n');
		expect(isStale(lock)).toBe(true);
		expect(tryTake(lock)).toBe(true);
		expect(readFileSync(join(lock, 'owner'), 'utf8')).toMatch(new RegExp(`^${process.pid} `));
		release(lock);
	});

	it('waits on a fresh lock made by hand, and clears it after 30 minutes', () => {
		const lock = join(freshDir(), 'lock');
		mkdirSync(lock);
		expect(isStale(lock)).toBe(false);
		const old = (Date.now() - STALE_MS - 60_000) / 1000;
		utimesSync(lock, old, old);
		expect(isStale(lock)).toBe(true);
	});

	it('never removes a lock another process holds', () => {
		const lock = join(freshDir(), 'lock');
		mkdirSync(lock);
		writeFileSync(join(lock, 'owner'), `${process.ppid} now\n`);
		release(lock);
		expect(existsSync(lock)).toBe(true);
	});
});

describe('the test config', () => {
	it('caps a run at 4 workers and sets up the lock', () => {
		const test = (config as { test: { maxWorkers?: number; globalSetup?: string[] } }).test;
		expect(test.maxWorkers).toBe(4);
		expect(test.globalSetup).toContain('tests/setup/suiteLock.ts');
	});
});
