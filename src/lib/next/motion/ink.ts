/**
 * The line under a word that can be pressed (carried over from ui-ink.js).
 * Drawn as if by a round pen keeping equal distance from every descender
 * (g, j, p, q, y). Words the canvas cannot set in the same width keep the
 * browser's own underline.
 *
 * Uses IntersectionObserver so only on-screen elements are measured and painted,
 * keeping 96+ row lists (People) effectively free.
 */

const SCALE = 4;
const SVG_NS = 'http://www.w3.org/2000/svg';

/** Every pressable underlined word inside `.new-look`. */
export const INK_SELECTOR = [
	'a:not(.key)',
	'.next-link',
	'summary.part-head .part-title',
	'summary.job-summary .job-title',
	'summary.more-btn > .when-closed',
	'summary.more-btn > .when-open',
	'summary.more-toggle > .when-closed',
	'summary.more-toggle > .when-open'
].join(', ');

/**
 * Pure geometry: given per-column distance to nearest ink from the line's
 * centerline, returns the horizontal pen stretches `[start, end]` clear of ink.
 */
export function penStretches(
	ink: readonly number[],
	step: number,
	width: number,
	thick: number,
	room: number
): [number, number][] {
	const reach = room + thick / 2;
	const blocked: [number, number][] = [];
	for (let i = 0; i < ink.length; i += 1) {
		const far = ink[i];
		if (far >= reach) continue;
		const x = (i + 0.5) * step;
		const half = Math.sqrt(reach * reach - far * far);
		const last = blocked[blocked.length - 1];
		if (last && x - half <= last[1]) last[1] = Math.max(last[1], x + half);
		else blocked.push([x - half, x + half]);
	}
	const end = width - thick / 2;
	const out: [number, number][] = [];
	let at = thick / 2;
	for (const [a, b] of [...blocked, [Infinity, Infinity] as [number, number]]) {
		const till = Math.min(a, end);
		// A tiny crumb between two descenders looks like dirt
		if (till - at >= 2 * thick) out.push([at, till]);
		at = Math.max(at, b);
	}
	return out;
}

type DrawnLine = {
	runs: [number, number][];
	w: number;
	h: number;
	y: number;
	thick: number;
	mid: number;
};

export type InkMeasure = {
	line: DrawnLine;
	url: () => string;
	x: number;
	y: number;
	w: number;
	h: number;
	left: number;
	top: number;
	width: number;
};

const known = new Map<string, DrawnLine | null>();
let canvas: HTMLCanvasElement | null = null;
let pen: CanvasRenderingContext2D | null = null;

function getPen(): CanvasRenderingContext2D | null {
	if (typeof document === 'undefined') return null;
	if (!canvas) {
		canvas = document.createElement('canvas');
		pen = canvas.getContext('2d', { willReadFrequently: true });
	}
	return pen;
}

function setPen(ctx: CanvasRenderingContext2D, cs: CSSStyleDeclaration) {
	ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
	if ('letterSpacing' in ctx) {
		(ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
			cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
	}
}

function drawLine(text: string, cs: CSSStyleDeclaration, width: number, heavy: boolean): DrawnLine | null {
	const ctx = getPen();
	if (!ctx || !canvas || width <= 0) return null;
	setPen(ctx, cs);
	const m = ctx.measureText(text);
	if (Math.abs(m.width - width) > Math.max(1, width * 0.012)) return null;
	const size = parseFloat(cs.fontSize);
	if (!Number.isFinite(size) || size <= 0) return null;
	const thick = heavy ? Math.max(2, size * 0.085) : Math.max(1, Math.round(size * 0.07 * 2) / 2);
	const room = Math.max(1.4, thick * 1.1);
	const deep = Math.ceil(size * 0.4);
	const read = (mid: number) => {
		const reach = room + thick / 2;
		const top = mid - reach;
		const w = Math.max(1, Math.ceil(width * SCALE));
		const h = Math.max(1, Math.ceil(2 * reach * SCALE));
		canvas!.width = w;
		canvas!.height = h;
		setPen(ctx, cs);
		ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
		ctx.fillText(text, 0, -top);
		const px = ctx.getImageData(0, 0, w, h).data;
		const ink = new Array<number>(w).fill(Infinity);
		for (let y = 0; y < h; y += 1) {
			const far = Math.max(0, Math.abs((y + 0.5) / SCALE - reach) - 0.5 / SCALE);
			for (let x = 0; x < w; x += 1) {
				if (px[(y * w + x) * 4 + 3] > 127 && far < ink[x]) ink[x] = far;
			}
		}
		return penStretches(ink, 1 / SCALE, width, thick, room);
	};
	let mid = Math.max(room + thick / 2 + 0.6, size * 0.17);
	let runs = read(mid);
	// Hardly anything left, as under "jpg": the line goes below the letters
	if (runs.reduce((n, [a, b]) => n + b - a, 0) < width / 4) {
		const descent = m.actualBoundingBoxDescent || size * 0.25;
		mid = Math.min(deep, descent + room + thick / 2);
		runs = [[thick / 2, width - thick / 2]];
	}
	const h = thick + 1;
	const ascent = m.fontBoundingBoxAscent || m.actualBoundingBoxAscent || size * 0.8;
	return { runs, w: width, h, y: ascent + mid - h / 2, thick, mid };
}

function picture(rows: { line: DrawnLine; x: number; y: number }[], w: number, h: number): string {
	const d = rows
		.map(({ line, x, y }) =>
			line.runs
				.map(([a, b]) => `M${(x + a).toFixed(2)} ${(y + line.h / 2).toFixed(2)}H${(x + b).toFixed(2)}`)
				.join('')
		)
		.join('');
	const svg = `<svg xmlns='${SVG_NS}' width='${w.toFixed(2)}' height='${h.toFixed(2)}'><path d='${d}' stroke='black' stroke-width='${rows[0].line.thick}' stroke-linecap='round'/></svg>`;
	return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function rowsOf(t: Text): { text: string; rect: DOMRect }[] {
	const range = document.createRange();
	range.selectNodeContents(t);
	const whole = range.getClientRects();
	if (whole.length === 1) return [{ text: t.data.trim(), rect: whole[0] }];
	const rows: { top: number; start: number; end: number }[] = [];
	for (const word of t.data.matchAll(/\S+/g)) {
		const idx = word.index ?? 0;
		range.setStart(t, idx);
		range.setEnd(t, idx + word[0].length);
		const at = range.getClientRects();
		if (at.length !== 1) return [];
		const last = rows[rows.length - 1];
		if (last && Math.abs(last.top - at[0].top) < 2) last.end = idx + word[0].length;
		else rows.push({ top: at[0].top, start: idx, end: idx + word[0].length });
	}
	return rows.map((r) => {
		range.setStart(t, r.start);
		range.setEnd(t, r.end);
		return { text: t.data.slice(r.start, r.end), rect: range.getBoundingClientRect() };
	});
}

function textOf(n: Element): Text | null {
	for (const c of n.childNodes) {
		if (c.nodeType === 3 && (c as Text).data.trim()) return c as Text;
	}
	return null;
}

/** Measures where the descender-clear line belongs for a word element. */
export function inkOf(n: HTMLElement): InkMeasure | null {
	const t = textOf(n);
	if (!t || !n.offsetWidth) return null;
	const rows = rowsOf(t);
	if (rows.length === 0) return null;
	const cs = getComputedStyle(n);
	const box = cs.display === 'inline' ? n.getClientRects()[0] : n.getBoundingClientRect();
	if (!box) return null;
	const k = cs.display === 'inline' ? 1 : box.width / n.offsetWidth || 1;
	const heavy = Boolean(n.closest('.page-name.is-on') && n.matches('.page-word'));
	const drawn: { line: DrawnLine; x: number; y: number }[] = [];
	for (const { text, rect } of rows) {
		const width = rect.width / k;
		const key = `${cs.fontStyle}|${cs.fontWeight}|${cs.fontSize}|${cs.fontFamily}|${cs.letterSpacing}|${heavy ? 1 : 0}|${width.toFixed(1)}|${text}`;
		if (!known.has(key)) known.set(key, drawLine(text, cs, width, heavy));
		const line = known.get(key);
		if (!line) return null;
		drawn.push({
			line,
			x: (rect.left - box.left) / k - n.clientLeft,
			y: (rect.top - box.top) / k - n.clientTop + line.y
		});
	}
	const x = Math.min(...drawn.map((r) => r.x));
	const y = drawn[0].y;
	const w = Math.max(...drawn.map((r) => r.x + r.line.w)) - x;
	const h = drawn[drawn.length - 1].y + drawn[0].line.h - y;
	const first = rows[0].rect;
	return {
		line: drawn[0].line,
		url: () => picture(drawn.map((r) => ({ line: r.line, x: r.x - x, y: r.y - y })), w, h),
		x,
		y,
		w,
		h,
		left: first.left,
		top: first.top + drawn[0].line.y * k,
		width: first.width
	};
}

/**
 * Applies ink underlines inside `root`, measuring and updating ONLY elements
 * currently near or inside the viewport via IntersectionObserver.
 * Strict read-then-write batching prevents layout thrashing.
 */
export function mountInk(root: HTMLElement): () => void {
	if (typeof window === 'undefined' || !getPen()) return () => {};

	const observed = new WeakSet<HTMLElement>();
	const visible = new Set<HTMLElement>();
	const queued = new Set<HTMLElement>();
	const appliedSig = new WeakMap<HTMLElement, string>();
	let flushRaf = 0;

	function applyBatch(nodes: HTMLElement[]) {
		const live = nodes.filter((n) => n.isConnected);
		if (live.length === 0) return;
		// Pass 1: all reads
		const reads: [HTMLElement, InkMeasure | null, string][] = [];
		for (const n of live) {
			const at = inkOf(n);
			const sig = at
				? `${at.x.toFixed(2)},${at.y.toFixed(2)},${at.w.toFixed(2)},${at.h.toFixed(2)},${at.line.thick},${at.line.runs.length}`
				: 'none';
			if (appliedSig.get(n) === sig) continue;
			reads.push([n, at, sig]);
		}
		// Pass 2: all writes
		for (const [n, at, sig] of reads) {
			appliedSig.set(n, sig);
			n.classList.toggle('has-ink', Boolean(at));
			if (!at) continue;
			n.style.setProperty('--ink', at.url());
			n.style.setProperty('--ink-x', `${at.x.toFixed(2)}px`);
			n.style.setProperty('--ink-y', `${at.y.toFixed(2)}px`);
			n.style.setProperty('--ink-w', `${at.w.toFixed(2)}px`);
			n.style.setProperty('--ink-h', `${at.h.toFixed(2)}px`);
		}
	}

	function scheduleFlush() {
		if (flushRaf) return;
		flushRaf = requestAnimationFrame(() => {
			flushRaf = 0;
			const list = [...queued];
			queued.clear();
			applyBatch(list);
		});
	}

	function enqueue(n: HTMLElement) {
		queued.add(n);
		scheduleFlush();
	}

	const hasIO = typeof IntersectionObserver === 'function';
	const io = hasIO
		? new IntersectionObserver(
				(entries) => {
					for (const entry of entries) {
						const el = entry.target as HTMLElement;
						if (entry.isIntersecting) {
							visible.add(el);
							enqueue(el);
						} else {
							visible.delete(el);
						}
					}
				},
				{ rootMargin: '160px 0px' }
			)
		: null;

	function track(el: Element) {
		if (!(el instanceof HTMLElement)) return;
		if (observed.has(el)) {
			if (visible.has(el) || !io) enqueue(el);
			return;
		}
		observed.add(el);
		if (io) {
			io.observe(el);
		} else {
			visible.add(el);
			enqueue(el);
		}
	}

	function scan(container: Element) {
		if (container.matches(INK_SELECTOR)) track(container);
		for (const el of container.querySelectorAll(INK_SELECTOR)) track(el);
	}

	const mo = new MutationObserver((records) => {
		for (const r of records) {
			if (r.type === 'characterData') {
				const own = r.target.parentElement?.closest(INK_SELECTOR);
				if (own instanceof HTMLElement) {
					appliedSig.delete(own);
					if (visible.has(own) || !io) enqueue(own);
				}
				continue;
			}
			if (r.type === 'attributes') {
				if (r.target instanceof HTMLElement && r.target.matches(INK_SELECTOR)) {
					appliedSig.delete(r.target);
					if (visible.has(r.target) || !io) enqueue(r.target);
				}
				continue;
			}
			const own = r.target instanceof Element ? r.target.closest(INK_SELECTOR) : null;
			if (own instanceof HTMLElement) {
				appliedSig.delete(own);
				if (visible.has(own) || !io) enqueue(own);
			}
			for (const added of r.addedNodes) {
				if (added instanceof Element) scan(added);
			}
			for (const removed of r.removedNodes) {
				if (removed instanceof HTMLElement) visible.delete(removed);
			}
		}
	});
	mo.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-current', 'class'] });

	function reinkVisible() {
		for (const el of visible) {
			if (!el.isConnected) {
				visible.delete(el);
				continue;
			}
			appliedSig.delete(el);
			queued.add(el);
		}
		scheduleFlush();
	}

	let resizeRaf = 0;
	const onResize = () => {
		cancelAnimationFrame(resizeRaf);
		resizeRaf = requestAnimationFrame(reinkVisible);
	};
	window.addEventListener('resize', onResize);

	let alive = true;
	if (document.fonts) {
		document.fonts.ready.then(() => {
			if (!alive) return;
			known.clear();
			reinkVisible();
		});
	}

	scan(root);

	return () => {
		alive = false;
		mo.disconnect();
		io?.disconnect();
		window.removeEventListener('resize', onResize);
		cancelAnimationFrame(flushRaf);
		cancelAnimationFrame(resizeRaf);
		visible.clear();
		queued.clear();
	};
}
