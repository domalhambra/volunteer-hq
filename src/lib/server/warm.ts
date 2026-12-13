/** How long the ping waits for the site before giving up. */
const TIMEOUT_MS = 5_000;

export type PingResult = 'pinged' | 'no-url' | 'failed';

/**
 * Asks the site's `/warm` route for a 204, so the next person's click finds a
 * warm function instance. `env.URL` is the site address Netlify sets at run
 * time. Logs one line, `keep-warm: ` and the status or error name, never the
 * address. Gives up after 5 seconds and never throws, so a down or slow site
 * ends the scheduled run cleanly.
 */
export async function pingWarm(
	env: Record<string, string | undefined>,
	fetchFn: typeof fetch = fetch
): Promise<PingResult> {
	const site = env.URL?.trim().replace(/\/+$/, '');
	if (!site) {
		console.log('keep-warm: no URL');
		return 'no-url';
	}
	const controller = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	// Rejects when the timer fires, even if the fetch ignores its signal.
	const timedOut = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			const error = new Error('timed out');
			error.name = 'TimeoutError';
			controller.abort(error);
			reject(error);
		}, TIMEOUT_MS);
	});
	try {
		const res = await Promise.race([fetchFn(`${site}/warm`, { method: 'GET', signal: controller.signal }), timedOut]);
		await res.body?.cancel().catch(() => {});
		if (res.ok) {
			console.log(`keep-warm: ${res.status}`);
			return 'pinged';
		}
		console.error(`keep-warm: ${res.status}`);
		return 'failed';
	} catch (error) {
		const name = (error as { name?: unknown } | null)?.name;
		console.error(`keep-warm: ${typeof name === 'string' && name ? name : 'unknown'}`);
		return 'failed';
	} finally {
		clearTimeout(timer);
	}
}
