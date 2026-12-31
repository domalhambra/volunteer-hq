/**
 * How anything opens in the new look: a `<details>` grows downward from the
 * thing pressed and goes back the same way. It never bounces, a press in the
 * middle turns it round from wherever it is, and with less movement asked for
 * it only fades. Without JavaScript the browser opens and closes it by itself.
 *
 *   <details use:settle> <summary>…</summary> <div>…</div> </details>
 */
const OPEN_MS = 260;
const SHUT_MS = 190;
const EASE = 'cubic-bezier(.2,.8,.2,1)';

export function settle(node: HTMLDetailsElement) {
	const summary = node.querySelector(':scope > summary');
	let running: Animation | null = null;
	let opening = node.open;

	function press(e: Event) {
		const target = e.target as Element | null;
		// A link in the heading keeps its own job.
		if (target?.closest('a')) return;
		const body = summary?.nextElementSibling as HTMLElement | null;
		if (!body || typeof body.animate !== 'function') return;
		e.preventDefault();
		const from = running ? body.getBoundingClientRect().height : opening ? body.offsetHeight : 0;
		running?.cancel();
		opening = !opening;
		node.dataset.shutting = opening ? '' : 'yes';
		if (opening) node.open = true;
		const full = body.scrollHeight;
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const to = opening ? full : 0;
		const frames = still
			? [{ opacity: opening ? 0 : 1 }, { opacity: opening ? 1 : 0 }]
			: [
					{ height: `${from}px`, opacity: opening ? 0.2 : 1, overflow: 'clip' },
					{ height: `${to}px`, opacity: opening ? 1 : 0.2, overflow: 'clip' }
				];
		const a = body.animate(frames, { duration: opening ? OPEN_MS : SHUT_MS, easing: EASE });
		running = a;
		a.onfinish = () => {
			if (running !== a) return;
			running = null;
			delete node.dataset.shutting;
			if (!opening) node.open = false;
		};
	}
	summary?.addEventListener('click', press);
	return { destroy: () => summary?.removeEventListener('click', press) };
}
