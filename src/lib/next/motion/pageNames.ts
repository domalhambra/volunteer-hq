/**
 * The page names (carried over from ui-feel.js):
 * Across a SvelteKit navigation, the pressed name grows into the heading while
 * the previous one shrinks back and the bar slides under it.
 */
import { inkOf } from './ink';
import { moves } from './spring';

const NAMES_MS = 210;
const ease = (t: number) => 1 - (1 - t) ** 3;

type WordSnapshot = { x: number; y: number; size: number };
type LineRect = { x: number; y: number; w: number };

export type PageNamesSnapshot = {
	on: string;
	at: Map<string, WordSnapshot>;
	line: LineRect | null;
};

let gliding: { line: HTMLElement; stop: () => void } | null = null;

function sizeOf(n: Element): number {
	return parseFloat(getComputedStyle(n).fontSize) || 14.5;
}

function lineOf(word: HTMLElement): LineRect {
	const at = inkOf(word);
	if (at) return { x: at.left, y: at.top, w: at.width };
	const b = word.getBoundingClientRect();
	return { x: b.left, y: b.bottom - 6, w: b.width };
}

/** Captures where every page name and the active bar sit before navigation. */
export function capturePageNames(nav: HTMLElement | null): PageNamesSnapshot | null {
	if (!nav || typeof window === 'undefined') return null;
	const at = new Map<string, WordSnapshot>();
	for (const n of nav.querySelectorAll<HTMLElement>('.page-name')) {
		const w = n.querySelector<HTMLElement>('.page-word');
		if (!w || !n.dataset.page) continue;
		const b = w.getBoundingClientRect();
		if (b.width === 0 && b.height === 0) continue;
		at.set(n.dataset.page, {
			x: b.left,
			y: b.top + b.height / 2,
			size: sizeOf(w) * (b.width / (w.offsetWidth || 1))
		});
	}
	const on = nav.querySelector<HTMLElement>('.page-name.is-on');
	const bar = gliding && gliding.line.isConnected ? gliding.line.getBoundingClientRect() : null;
	const onWord = on?.querySelector<HTMLElement>('.page-word') ?? null;
	return {
		on: on?.dataset.page ?? '',
		at,
		line: bar ? { x: bar.left, y: bar.top, w: bar.width } : onWord ? lineOf(onWord) : null
	};
}

/** Glides every page name from its captured spot to its new place after navigation. */
export function glidePageNames(nav: HTMLElement | null, was: PageNamesSnapshot | null) {
	if (gliding) {
		gliding.stop();
		gliding = null;
	}
	if (!nav || !was || !was.on || !moves()) return;
	if (typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 699px)').matches) return;

	const onItem = nav.querySelector<HTMLElement>('.page-name.is-on');
	const onWord = onItem?.querySelector<HTMLElement>('.page-word') ?? null;
	if (!onItem || !onWord || was.on === onItem.dataset.page) return;

	// Clear any leftover transforms before reading destination geometry
	for (const w of nav.querySelectorAll<HTMLElement>('.page-word')) w.style.transform = '';

	const base = nav.getBoundingClientRect();
	const end = lineOf(onWord);
	const start = was.line || end;
	const words: { w: HTMLElement; dx: number; dy: number; s: number }[] = [];
	for (const n of nav.querySelectorAll<HTMLElement>('.page-name')) {
		const from = n.dataset.page ? was.at.get(n.dataset.page) : undefined;
		if (!from) continue;
		const w = n.querySelector<HTMLElement>('.page-word');
		if (!w) continue;
		const b = w.getBoundingClientRect();
		words.push({
			w,
			dx: from.x - b.left,
			dy: from.y - (b.top + b.height / 2),
			s: from.size / sizeOf(w)
		});
	}

	const line = document.createElement('span');
	line.className = 'page-line';
	line.setAttribute('aria-hidden', 'true');
	nav.append(line);
	nav.classList.add('is-gliding');
	const sub = nav.querySelector<HTMLElement>('.page-sub');

	const step = (t: number) => {
		const back = 1 - t;
		for (const { w, dx, dy, s } of words) {
			w.style.transform =
				back === 0
					? ''
					: `translate(${(dx * back).toFixed(2)}px, ${(dy * back).toFixed(2)}px) scale(${(1 + (s - 1) * back).toFixed(4)})`;
		}
		const x = end.x + (start.x - end.x) * back - base.left;
		const y = end.y + (start.y - end.y) * back - base.top;
		line.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
		line.style.width = `${(end.w + (start.w - end.w) * back).toFixed(2)}px`;
		if (sub) sub.style.opacity = back === 0 ? '' : String(t);
	};

	step(0);
	let raf = 0;
	let fadeTimer: ReturnType<typeof setTimeout> | undefined;
	const t0 = performance.now();

	const cleanup = () => {
		cancelAnimationFrame(raf);
		clearTimeout(fadeTimer);
		for (const { w } of words) w.style.transform = '';
		if (sub) sub.style.opacity = '';
		nav.classList.remove('is-gliding');
		line.remove();
	};

	const tick = (now: number) => {
		const t = Math.min(1, Math.max(0, (now - t0) / NAMES_MS));
		step(t === 1 ? 1 : ease(t));
		if (t < 1) {
			raf = requestAnimationFrame(tick);
			return;
		}
		gliding = null;
		// The descender gaps in the drawn ink line open once the sliding bar arrives
		nav.classList.remove('is-gliding');
		line.classList.add('is-done');
		fadeTimer = setTimeout(() => line.remove(), 160);
	};

	raf = requestAnimationFrame(tick);
	gliding = { line, stop: cleanup };
}
