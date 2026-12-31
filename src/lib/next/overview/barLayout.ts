/**
 * Pure label-placement algorithm for stacked horizontal breakdown bars
 * (carried over from the mockup's `ui-bar.js`). Places labels in 1 row,
 * 2 rows, or a vertical list when narrow or crowded, keeping every vertical
 * tick line anchored over its own bar piece.
 */

export const MAX_BAR_PIECES = 6;
export const BAR_LABEL_GAP = 6;
export const BAR_ROW_GAP = 8;
export const BAR_TOP_TICK = 10;
export const BAR_PHONE_W = 620;

export type MeasuredLabel = {
	w: number;
	mid: number;
	half?: number;
};

export type PackedLabel = {
	x: number;
	tickAt: number;
};

export type PlacedLabel = {
	index: number;
	row: 0 | 1;
	x: number;
	tickAt: number | null;
};

export type BarLayoutPlan =
	| { mode: 'list'; rows: 0; placed: [] }
	| { mode: 'placed'; rows: 1 | 2; placed: PlacedLabel[] };

/** Packs one row of measured labels under their piece midpoints within [0, room]. */
export function packOneRow(items: readonly MeasuredLabel[], room: number, gap: number = BAR_LABEL_GAP): PackedLabel[] | null {
	if (items.length === 0) return [];
	const minTotal = items.reduce((sum, item) => sum + item.w, 0) + gap * (items.length - 1);
	if (minTotal > room) return null;
	const xs = new Array<number>(items.length);
	let from = 0;
	for (let i = 0; i < items.length; i++) {
		xs[i] = Math.max(from, items[i].mid - items[i].w / 2);
		from = xs[i] + items[i].w + gap;
	}
	let to = room;
	for (let i = items.length - 1; i >= 0; i--) {
		xs[i] = Math.min(xs[i], to - items[i].w);
		to = xs[i] - gap;
	}
	return items.map((item, i) => ({
		x: xs[i],
		tickAt: Math.max(5, Math.min(item.w - 5, item.mid - xs[i]))
	}));
}

/** Chooses 1-row, 2-row, or stacked list placement for labels under a bar of width `room`. */
export function placeBarLabels(
	items: readonly MeasuredLabel[],
	room: number,
	opts?: { gap?: number; isPhone?: boolean }
): BarLayoutPlan {
	const gap = opts?.gap ?? BAR_LABEL_GAP;
	if (opts?.isPhone || room <= 0 || items.length === 0) {
		return { mode: 'list', rows: 0, placed: [] };
	}

	const astray = (item: MeasuredLabel, p: PackedLabel) =>
		item.half !== undefined && Math.abs(p.x + p.tickAt - item.mid) > Math.max(2, item.half - 1);
	const line = (item: MeasuredLabel, p: PackedLabel) => (astray(item, p) ? null : p.tickAt);

	const one = packOneRow(items, room, gap);
	const oneFits = Boolean(one && !one.some((p, i) => astray(items[i], p)));
	if (one && (oneFits || items.length < 2 || items.length > MAX_BAR_PIECES)) {
		return {
			mode: 'placed',
			rows: 1,
			placed: one.map((p, i) => ({ index: i, row: 0, x: p.x, tickAt: line(items[i], p) }))
		};
	}

	const n = items.length;
	if (n < 2 || n > MAX_BAR_PIECES) {
		return { mode: 'list', rows: 0, placed: [] };
	}

	let best: {
		score: number;
		r0Idx: number[];
		r1Idx: number[];
		p0: PackedLabel[];
		p1: PackedLabel[];
	} | null = null;

	const limit = (1 << n) - 1;
	for (let mask = 1; mask < limit; mask++) {
		const r0Idx: number[] = [];
		const r1Idx: number[] = [];
		for (let i = 0; i < n; i++) {
			if ((mask & (1 << i)) === 0) r0Idx.push(i);
			else r1Idx.push(i);
		}
		const p0 = packOneRow(
			r0Idx.map((i) => items[i]),
			room,
			gap
		);
		if (!p0) continue;
		const p1 = packOneRow(
			r1Idx.map((i) => items[i]),
			room,
			gap
		);
		if (!p1) continue;

		// Keep as few labels as possible on row 2, closest to their bar piece, and avoid crossing row 1 labels.
		let score = r1Idx.length * 4 + (r0Idx[0] === 0 ? 0 : 1);
		for (let k = 0; k < r0Idx.length; k++) {
			const it = items[r0Idx[k]];
			score += Math.abs(p0[k].x + it.w / 2 - it.mid);
			if (astray(it, p0[k])) score += 1000;
		}
		for (let k = 0; k < r1Idx.length; k++) {
			const it = items[r1Idx[k]];
			score += Math.abs(p1[k].x + it.w / 2 - it.mid);
			if (astray(it, p1[k])) score += 1000;
			const tickX = p1[k].x + p1[k].tickAt;
			for (let j = 0; j < r0Idx.length; j++) {
				const r0It = items[r0Idx[j]];
				if (tickX >= p0[j].x - 2 && tickX <= p0[j].x + r0It.w + 2) score += 40;
			}
		}
		if (!best || score < best.score) {
			best = { score, r0Idx, r1Idx, p0, p1 };
		}
	}

	if (!best) return { mode: 'list', rows: 0, placed: [] };

	const placed = new Array<PlacedLabel>(n);
	best.r0Idx.forEach((idx, k) => {
		placed[idx] = { index: idx, row: 0, x: best!.p0[k].x, tickAt: line(items[idx], best!.p0[k]) };
	});
	best.r1Idx.forEach((idx, k) => {
		placed[idx] = { index: idx, row: 1, x: best!.p1[k].x, tickAt: line(items[idx], best!.p1[k]) };
	});
	return { mode: 'placed', rows: 2, placed };
}
