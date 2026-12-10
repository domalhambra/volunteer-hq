/**
 * The machine-wide lock for full test runs. Every session, worker and subagent
 * on the Mac shares one folder as the lock, so only one full suite runs at a
 * time. A run with file filters (`npx vitest run tests/x.test.ts`) skips it.
 *
 * VHQ_SUITE_LOCK=off skips the lock; VHQ_SUITE_LOCK=<path> moves it. When the
 * lock's parent folder does not exist (a cloud session, CI), the lock is skipped.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const DEFAULT_LOCK = join(homedir(), 'Worktrees', 'vhq-suite.lock');
export const STALE_MS = 30 * 60 * 1000;
const POLL_MS = 5_000;

/** Vitest options that take the next argument as their value. */
const VALUE_FLAGS = new Set([
	'-c',
	'--config',
	'-r',
	'--root',
	'--dir',
	'--reporter',
	'--outputFile',
	'-t',
	'--testNamePattern',
	'--project',
	'--pool',
	'--maxWorkers',
	'--environment',
	'--shard',
	'--mode'
]);
const COMMANDS = new Set(['run', 'watch', 'dev', 'bench']);

/** True when the command line names files, so the run is not a full suite. */
export function hasFileFilter(argv: readonly string[]): boolean {
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (VALUE_FLAGS.has(a)) {
			i++;
			continue;
		}
		if (a.startsWith('-')) continue;
		if (COMMANDS.has(a)) continue;
		return true;
	}
	return false;
}

/** The vitest arguments after the script path in process.argv. */
export function vitestArgs(argv: readonly string[]): string[] {
	const i = argv.findIndex((a) => /vitest(\.m?js)?$/.test(a));
	return i === -1 ? [] : argv.slice(i + 1);
}

function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

/** A lock is stale when its owner process is gone, or it is older than STALE_MS. */
export function isStale(lock: string, now = Date.now()): boolean {
	const owner = join(lock, 'owner');
	if (existsSync(owner)) {
		const pid = Number(readFileSync(owner, 'utf8').split(' ')[0]);
		if (Number.isInteger(pid) && pid > 0 && !alive(pid)) return true;
	}
	return now - statSync(lock).mtimeMs > STALE_MS;
}

/** Take the lock once. True when this process now holds it. */
export function tryTake(lock: string, now = Date.now()): boolean {
	try {
		mkdirSync(lock);
	} catch {
		if (!isStale(lock, now)) return false;
		rmSync(lock, { recursive: true, force: true });
		try {
			mkdirSync(lock);
		} catch {
			return false;
		}
	}
	writeFileSync(join(lock, 'owner'), `${process.pid} ${new Date(now).toISOString()}\n`);
	return true;
}

export function release(lock: string): void {
	const owner = join(lock, 'owner');
	if (!existsSync(owner)) return;
	const pid = Number(readFileSync(owner, 'utf8').split(' ')[0]);
	if (pid === process.pid) rmSync(lock, { recursive: true, force: true });
}

/** Vitest global setup: wait for the lock on a full run, and give it back after. */
export default async function setup(): Promise<(() => void) | undefined> {
	const setting = process.env.VHQ_SUITE_LOCK;
	if (setting === 'off') return;
	if (hasFileFilter(vitestArgs(process.argv))) return;
	const lock = setting || DEFAULT_LOCK;
	if (!existsSync(dirname(lock))) return;

	let told = false;
	while (!tryTake(lock)) {
		if (!told) {
			console.log(`Waiting for the full-suite lock (${lock}). Another full run holds it.`);
			told = true;
		}
		await new Promise((r) => setTimeout(r, POLL_MS));
	}
	const onExit = () => release(lock);
	process.once('exit', onExit);
	return () => {
		process.off('exit', onExit);
		release(lock);
	};
}
