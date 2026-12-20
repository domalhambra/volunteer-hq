import type { Keep } from './watch';

/** Blobs key holding the ISO timestamp of when the site was last used. */
export const USED_KEY = 'used';

/** How long a site counts as recently used after a page request or minute-check work. */
export const USED_WINDOW_MS = 60 * 60 * 1000;

/**
 * True only when `READ_ONLY_WHEN_USED` is set to `'1'`. Read at call time so
 * tests can stub the environment without reloading modules.
 */
export function readOnlyWhenUsed(): boolean {
	return process.env.READ_ONLY_WHEN_USED === '1';
}

/**
 * Records that the site was just used. Never throws: on a Blobs failure it logs
 * one fixed line and returns.
 */
export async function markUsed(keep: Keep, now: Date = new Date()): Promise<void> {
	try {
		await keep.set(USED_KEY, now.toISOString());
	} catch {
		console.error('used time not saved');
	}
}

/**
 * True when the stored timestamp is within `USED_WINDOW_MS` of `now`. A missing
 * or unparseable value counts as not used. If Blobs itself throws, returns true
 * so a broken store falls back to running the read as usual.
 */
export async function usedRecently(keep: Keep, now: Date = new Date()): Promise<boolean> {
	let raw: string | null;
	try {
		raw = await keep.get(USED_KEY);
	} catch {
		console.error('used time not read');
		return true;
	}
	if (!raw) return false;
	const stamped = Date.parse(raw);
	if (Number.isNaN(stamped)) return false;
	return now.getTime() - stamped <= USED_WINDOW_MS;
}
