/**
 * One focus outline that glides to wherever the keyboard is and stays locked
 * onto it while the page moves (carried over from ui-feel.js).
 */
import { Spring, moves } from './spring';

const GAP = 3;
const WIDTH = 2;
const SKIP = 'h1, h2, h3, [contenteditable], .focus-ring';

type RingBox = { x: number; y: number; w: number; h: number; r: number };
type RingKey = keyof RingBox;
const KEYS: readonly RingKey[] = ['x', 'y', 'w', 'h', 'r'];

let activeWake: ((ms?: number) => void) | null = null;

/** Keeps the focus outline tracking while a card opens, closes, or a row moves. */
export function wakeFocusRing(ms = 400) {
	activeWake?.(ms);
}

function placeOf(n: HTMLElement): RingBox {
	const b = n.getBoundingClientRect();
	const g = GAP + WIDTH;
	const h = b.height + 2 * g;
	const rad = parseFloat(getComputedStyle(n).borderTopLeftRadius) || 0;
	return {
		x: b.left - g,
		y: b.top - g,
		w: b.width + 2 * g,
		h,
		r: Math.min(rad + g, h / 2)
	};
}

export function mountFocusRing(root: HTMLElement): () => void {
	if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};

	const ring = document.createElement('div');
	ring.className = 'focus-ring';
	ring.hidden = true;
	ring.setAttribute('aria-hidden', 'true');
	root.append(ring);
	root.classList.add('has-ring');

	let on: HTMLElement | null = null;
	let raf = 0;
	let quietAt = 0;
	let seen: RingBox | null = null;
	let last = 0;
	let hideTimer: ReturnType<typeof setTimeout> | undefined;

	const off: Record<RingKey, Spring> = {
		x: new Spring(0, () => {}, 0.24, 0.3, 4),
		y: new Spring(0, () => {}, 0.24, 0.3, 4),
		w: new Spring(0, () => {}, 0.24, 0.3, 4),
		h: new Spring(0, () => {}, 0.24, 0.3, 4),
		r: new Spring(0, () => {}, 0.24, 0.3, 4)
	};

	function hide() {
		on = null;
		seen = null;
		ring.hidden = true;
		if (raf) {
			cancelAnimationFrame(raf);
			raf = 0;
		}
	}

	function frame(t: number) {
		raf = 0;
		if (!on || !on.isConnected || document.activeElement !== on || !root.contains(on)) {
			hide();
			return;
		}
		const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
		last = t;
		const at = placeOf(on);
		let still = true;
		const now = {} as RingBox;
		for (const k of KEYS) {
			if (off[k].step(dt)) {
				off[k].x = 0;
				off[k].v = 0;
			} else {
				still = false;
			}
			now[k] = at[k] + off[k].x;
		}
		seen = now;
		ring.style.transform = `translate(${now.x}px, ${now.y}px)`;
		ring.style.width = `${now.w}px`;
		ring.style.height = `${now.h}px`;
		ring.style.borderRadius = `${now.r}px`;
		if (!still || t < quietAt) raf = requestAnimationFrame(frame);
	}

	function wake(ms = 120) {
		if (!on) return;
		quietAt = Math.max(quietAt, performance.now() + ms);
		if (raf) return;
		last = performance.now();
		raf = requestAnimationFrame(frame);
	}

	function show(n: HTMLElement) {
		clearTimeout(hideTimer);
		const from = on && seen ? seen : null;
		on = n;
		const at = placeOf(n);
		const canMove = Boolean(from && moves());
		for (const k of KEYS) {
			const moved = canMove && from ? from[k] - at[k] : 0;
			off[k].x = Math.abs(moved) < 0.5 ? 0 : moved;
			if (!canMove) off[k].v = 0;
		}
		ring.hidden = false;
		wake(700);
	}

	function onFocusIn(e: FocusEvent) {
		const n = e.target as HTMLElement | null;
		if (n && root.contains(n) && n.matches(':focus-visible') && !n.matches(SKIP)) {
			show(n);
		} else {
			hide();
		}
	}

	function onFocusOut(e: FocusEvent) {
		if (e.relatedTarget && root.contains(e.relatedTarget as Node)) return;
		clearTimeout(hideTimer);
		hideTimer = setTimeout(() => {
			if (!document.activeElement || document.activeElement === document.body || !root.contains(document.activeElement)) {
				hide();
			}
		}, 60);
	}

	const onScroll = () => wake(160);
	const onResize = () => wake(160);
	const onInput = () => wake(300);
	const onClick = () => wake(700);

	activeWake = wake;
	document.addEventListener('focusin', onFocusIn);
	document.addEventListener('focusout', onFocusOut);
	window.addEventListener('scroll', onScroll, { capture: true, passive: true });
	window.addEventListener('resize', onResize);
	document.addEventListener('input', onInput, true);
	document.addEventListener('click', onClick, true);

	return () => {
		if (activeWake === wake) activeWake = null;
		clearTimeout(hideTimer);
		hide();
		document.removeEventListener('focusin', onFocusIn);
		document.removeEventListener('focusout', onFocusOut);
		window.removeEventListener('scroll', onScroll, true);
		window.removeEventListener('resize', onResize);
		document.removeEventListener('input', onInput, true);
		document.removeEventListener('click', onClick, true);
		root.classList.remove('has-ring');
		ring.remove();
	};
}
