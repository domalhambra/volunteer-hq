/**
 * Rows that arrive and leave (carried over from ui-settle.js and ui-today.js):
 * - `cascade`: rows opened or arriving together come in one after the other.
 * - `collapseRow` / `collapseOut`: a finished line closes smoothly and rows below move up.
 * - `watchNewRows`: marks newly arrived rows in words ("New") and cascades them in.
 */
import type { TransitionConfig } from 'svelte/transition';
import { ROOM, SHUT, Spring, clamp, moves } from './spring';
import { wakeFocusRing } from './focusRing';

/** Critically damped decay from 1 at u=0 to 0 at u=1, matching response `SHUT.down`. */
export function springDecay(u: number, response: number = SHUT.down, durationSec = 0.36): number {
	if (u <= 0) return 1;
	if (u >= 1) return 0;
	const w = (2 * Math.PI) / response;
	const raw = (t: number) => (1 + w * t) * Math.exp(-w * t);
	const end = raw(durationSec);
	return clamp((raw(u * durationSec) - end) / (1 - end));
}

/** Rows that join a list come into view one after the other, from the top down. */
export function cascade(rows: readonly HTMLElement[]): () => void {
	if (!moves() || rows.length === 0 || typeof window === 'undefined') return () => {};
	const limit = window.innerHeight * 1.2;
	// Pass 1: all reads
	const list: { n: HTMLElement; y: number }[] = [];
	for (const n of rows) {
		const top = n.getBoundingClientRect().top;
		if (top < limit) list.push({ n, y: top });
	}
	if (list.length === 0) return () => {};

	const y0 = list[0].y;
	const far = list[list.length - 1].y - y0 + 60;
	const clear = () => {
		for (const r of list) {
			r.n.style.opacity = '';
			r.n.style.transform = '';
		}
	};
	const sp = new Spring(
		0,
		(x) => {
			for (const r of list) {
				const t = clamp((x * (far + ROOM) - (r.y - y0)) / ROOM);
				r.n.style.opacity = t < 1 ? String(t) : '';
				r.n.style.transform = t < 1 ? `translateY(${((1 - t) * -10).toFixed(2)}px)` : '';
			}
		},
		0.5,
		0.002,
		0.02
	);
	sp.jump(0);
	sp.go(1, 0, clear);
	return () => {
		sp.stop();
		clear();
	};
}

/** Smoothly collapses a single row or strip so everything below moves up with it. */
export function collapseRow(node: HTMLElement): Promise<void> {
	if (typeof window === 'undefined' || !node.isConnected) return Promise.resolve();
	wakeFocusRing(420);

	if (!moves()) {
		return new Promise((resolve) => {
			if (typeof node.animate === 'function') {
				const a = node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
				a.onfinish = () => resolve();
				a.oncancel = () => resolve();
			} else {
				node.style.opacity = '0';
				setTimeout(resolve, 180);
			}
		});
	}

	const full = node.getBoundingClientRect().height;
	if (full <= 0) return Promise.resolve();

	const cs = getComputedStyle(node);
	const padTop = parseFloat(cs.paddingTop) || 0;
	const padBottom = parseFloat(cs.paddingBottom) || 0;
	const marTop = parseFloat(cs.marginTop) || 0;
	const marBottom = parseFloat(cs.marginBottom) || 0;

	node.style.boxSizing = 'border-box';
	node.style.overflow = 'hidden';
	node.style.pointerEvents = 'none';

	return new Promise((resolve) => {
		const sp = new Spring(
			full,
			(h) => {
				const cur = Math.max(0, h);
				const ratio = full > 0 ? cur / full : 0;
				node.style.height = `${cur.toFixed(2)}px`;
				node.style.paddingTop = `${(padTop * ratio).toFixed(2)}px`;
				node.style.paddingBottom = `${(padBottom * ratio).toFixed(2)}px`;
				node.style.marginTop = `${(marTop * ratio).toFixed(2)}px`;
				node.style.marginBottom = `${(marBottom * ratio).toFixed(2)}px`;
				node.style.opacity = String(cur > 0 ? Math.min(1, cur / 60 + 0.1) : 0);
			},
			SHUT.down,
			0.5,
			5
		);
		sp.jump(full);
		sp.go(0, 0, () => {
			resolve();
		});
	});
}

/**
 * Svelte `out:` transition for keyed list rows that leave after finishing.
 * Closes the row along the same critically damped spring curve while everything
 * below moves up with it; reduced motion fades only.
 */
export function collapseOut(node: HTMLElement): TransitionConfig {
	wakeFocusRing(420);
	if (!moves()) {
		return {
			duration: 180,
			css: (t) => `opacity: ${t}; pointer-events: none;`
		};
	}
	const full = node.getBoundingClientRect().height;
	const cs = getComputedStyle(node);
	const padTop = parseFloat(cs.paddingTop) || 0;
	const padBottom = parseFloat(cs.paddingBottom) || 0;
	const marTop = parseFloat(cs.marginTop) || 0;
	const marBottom = parseFloat(cs.marginBottom) || 0;
	const duration = 360;

	return {
		duration,
		css: (t) => {
			const k = springDecay(1 - t, SHUT.down, duration / 1000);
			const h = full * k;
			const op = h > 0 ? Math.min(1, h / 60 + 0.1) : 0;
			return [
				'box-sizing: border-box',
				'overflow: hidden',
				'pointer-events: none',
				`height: ${h.toFixed(2)}px`,
				`padding-top: ${(padTop * k).toFixed(2)}px`,
				`padding-bottom: ${(padBottom * k).toFixed(2)}px`,
				`margin-top: ${(marTop * k).toFixed(2)}px`,
				`margin-bottom: ${(marBottom * k).toFixed(2)}px`,
				`opacity: ${op.toFixed(3)}`
			].join('; ');
		}
	};
}

const scopeSeenIds = new WeakMap<Element, Set<string>>();

function getScopeSeenIds(scope: Element): Set<string> {
	let set = scopeSeenIds.get(scope);
	if (!set) {
		set = new Set<string>();
		scopeSeenIds.set(scope, set);
	}
	for (const el of scope.querySelectorAll<HTMLElement>('[data-row-id]')) {
		if (el.dataset.rowId) set.add(el.dataset.rowId);
	}
	return set;
}

/**
 * Marks newly arriving list rows in words ("New") and cascades them in.
 * Initial server-rendered rows are never marked; rows that merely move up from
 * behind "Show N More" within the same section/group share their `data-row-id`
 * and are not marked either. Only truly new rows get the word mark and cascade.
 */
export function watchNewRows(list: HTMLElement, label = 'New') {
	if (typeof MutationObserver === 'undefined') return { destroy: () => {} };

	const scope = list.closest('section, .job-lines, .sigs-group, .pipe-step-card') ?? list;
	const seenIds = getScopeSeenIds(scope);
	const seen = new WeakSet<Element>();
	for (const child of list.children) {
		seen.add(child);
		if (child instanceof HTMLElement && child.dataset.rowId) {
			seenIds.add(child.dataset.rowId);
		}
	}

	const mo = new MutationObserver((records) => {
		const added: HTMLElement[] = [];
		for (const r of records) {
			for (const n of r.addedNodes) {
				if (!(n instanceof HTMLElement) || n.parentElement !== list) continue;
				if (seen.has(n)) continue;
				seen.add(n);
				const rowId = n.dataset.rowId;
				if (rowId) {
					if (seenIds.has(rowId)) continue;
					seenIds.add(rowId);
				}
				added.push(n);
			}
		}
		if (added.length === 0) return;
		for (const row of added) {
			if (row.querySelector('.new-tag')) continue;
			const host =
				row.querySelector<HTMLElement>('.job-title, .who-line, .task-title, .person-link, .col-name, .step-other-name') ??
				row;
			const tag = document.createElement('span');
			tag.className = 'new-tag';
			tag.textContent = label;
			host.append(tag);
		}
		cascade(added);
	});
	mo.observe(list, { childList: true });

	return {
		destroy: () => mo.disconnect()
	};
}
