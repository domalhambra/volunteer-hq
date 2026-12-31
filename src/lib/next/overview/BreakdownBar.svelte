<script lang="ts">
	/**
	 * Parts-of-one-whole horizontal bar (carried over from the mockup's
	 * `ui-bar.js` and `bars.css`). Renders as a clean wrapped list without
	 * JavaScript; on the client, measures each piece and places labels in
	 * 1 row, 2 rows with vertical ticks, or a vertical list on phones.
	 */
	import { onMount } from 'svelte';
	import type { BarPiece } from './types';
	import {
		BAR_LABEL_GAP,
		BAR_PHONE_W,
		BAR_ROW_GAP,
		BAR_TOP_TICK,
		MAX_BAR_PIECES,
		placeBarLabels
	} from './barLayout';
	import Figure from '../motion/Figure.svelte';

	let {
		id,
		headingTotal,
		headingSuffix,
		emptyText,
		pieces
	}: {
		id: string;
		headingTotal: number;
		headingSuffix: string;
		emptyText: string;
		pieces: readonly BarPiece[];
	} = $props();

	let boxEl = $state<HTMLDivElement | null>(null);
	let trackEl = $state<HTMLDivElement | null>(null);
	let labelsEl = $state<HTMLUListElement | null>(null);
	let hotId = $state<string | null>(null);

	const visiblePieces = $derived(
		pieces.slice(0, MAX_BAR_PIECES).filter((p) => p.n > 0)
	);
	const total = $derived(visiblePieces.reduce((sum, p) => sum + p.n, 0));

	function placeLabels() {
		if (!trackEl || !labelsEl) return;
		const room = trackEl.clientWidth;
		if (!room) return;
		const left0 = trackEl.getBoundingClientRect().left;
		const isPhone = typeof window !== 'undefined' && window.innerWidth <= BAR_PHONE_W;

		labelsEl.classList.remove('is-placed', 'is-list');
		labelsEl.style.removeProperty('--seg-rows-h');
		const lis = [...labelsEl.children].filter((c): c is HTMLLIElement => c instanceof HTMLLIElement);
		for (const li of lis) {
			li.classList.remove('is-row-0', 'is-row-1');
			li.style.left = '';
			li.style.top = '';
			li.style.removeProperty('--at');
			li.style.removeProperty('--tick-h');
		}

		if (isPhone) {
			labelsEl.classList.add('is-list');
			return;
		}

		const items: { li: HTMLLIElement; w: number; mid: number; half: number }[] = [];
		let rowH = 0;
		for (const li of lis) {
			const key = li.dataset.segPiece;
			if (!key) continue;
			const piece = trackEl.querySelector<HTMLElement>(`[data-seg-piece="${CSS.escape(key)}"]`);
			if (!piece) continue;
			const pr = piece.getBoundingClientRect();
			const lr = li.getBoundingClientRect();
			rowH = Math.max(rowH, Math.ceil(lr.height));
			items.push({
				li,
				w: Math.ceil(lr.width),
				mid: pr.left - left0 + pr.width / 2,
				half: pr.width / 2
			});
		}

		const plan = placeBarLabels(items, room, { gap: BAR_LABEL_GAP, isPhone: false });
		if (plan.mode !== 'placed') {
			labelsEl.classList.add('is-list');
			return;
		}

		const row1Top = BAR_TOP_TICK + rowH + BAR_ROW_GAP;
		const totalH = plan.rows === 2 ? row1Top + rowH : BAR_TOP_TICK + rowH;
		labelsEl.classList.add('is-placed');
		labelsEl.style.setProperty('--seg-rows-h', `${totalH}px`);
		for (const pos of plan.placed) {
			const li = items[pos.index].li;
			const top = pos.row === 0 ? BAR_TOP_TICK : row1Top;
			li.classList.add(pos.row === 0 ? 'is-row-0' : 'is-row-1');
			li.style.left = `${pos.x}px`;
			li.style.top = `${top}px`;
			li.style.setProperty('--at', `${pos.tickAt === null ? 0 : pos.tickAt}px`);
			li.style.setProperty('--tick-h', `${pos.tickAt === null ? 0 : top}px`);
		}
	}

	onMount(() => {
		if (!boxEl) return;
		const raf = requestAnimationFrame(placeLabels);
		if (typeof ResizeObserver !== 'function') return () => cancelAnimationFrame(raf);
		const ro = new ResizeObserver(() => requestAnimationFrame(placeLabels));
		ro.observe(boxEl);
		return () => {
			cancelAnimationFrame(raf);
			ro.disconnect();
		};
	});

	$effect(() => {
		// Re-run label placement whenever pieces change.
		void visiblePieces;
		if (boxEl) requestAnimationFrame(placeLabels);
	});

	function onEnter(pieceId: string, e: PointerEvent) {
		if (e.pointerType !== 'touch') hotId = pieceId;
	}

	function onLeave() {
		const focused = boxEl?.querySelector<HTMLElement>('.seg-label-text:focus-visible');
		hotId = focused?.dataset.segPiece ?? null;
	}
</script>

<section class="camp-break" aria-labelledby="{id}-head">
	<h2 id="{id}-head"><Figure value={headingTotal} /> {headingSuffix}</h2>
	<div class="seg-box" class:has-hot={hotId !== null} data-seg-id={id} bind:this={boxEl}>
		{#if total <= 0}
			<p class="seg-empty quiet">{emptyText}</p>
		{:else}
			<div class="seg-track" bind:this={trackEl} aria-hidden="true">
				{#each visiblePieces as pc (pc.id)}
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<span
						class="seg-piece seg-tone-{pc.tone}"
						class:is-hot={hotId === pc.id}
						data-seg-piece={pc.id}
						style="flex-grow: {pc.n}"
						onpointerenter={(e) => onEnter(pc.id, e)}
						onpointerleave={onLeave}
					></span>
				{/each}
			</div>
			<ul class="seg-labels" bind:this={labelsEl}>
				{#each visiblePieces as pc (pc.id)}
					<li
						class="seg-label-item"
						class:is-hot={hotId === pc.id}
						data-seg-piece={pc.id}
						onpointerenter={(e) => onEnter(pc.id, e)}
						onpointerleave={onLeave}
					>
						<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
						<span
							class="seg-label-text"
							tabindex="0"
							data-seg-piece={pc.id}
							onfocus={() => (hotId = pc.id)}
							onblur={() => (hotId = null)}
						>
							<span class="seg-swatch seg-tone-{pc.tone}" aria-hidden="true"></span>
							<span class="seg-label-words">
								<span class="seg-num"><Figure value={pc.n} /></span> {pc.label}
							</span>
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</section>

<style>
	.camp-break {
		min-width: 0;
	}
	.camp-break h2 {
		margin: 0;
		font-size: var(--fs-h2);
		line-height: 1.2;
		padding-bottom: var(--space-2);
		border-bottom: 1px solid var(--border);
		font-variant-numeric: tabular-nums;
	}
	.seg-box {
		display: grid;
		gap: 0;
		margin-top: var(--space-4);
		font-variant-numeric: tabular-nums;
	}
	.seg-empty {
		font-size: var(--fs-label);
	}
	.seg-track {
		display: flex;
		gap: calc(var(--space-1) / 2);
		height: 20px;
		background: var(--section-100);
		border-radius: var(--radius-key);
	}
	.seg-piece {
		display: block;
		flex: 0 1 0;
		min-width: 6px;
		height: 100%;
		border-radius: 3px;
		transition: opacity 0.14s ease-out;
	}
	.seg-piece.is-hot {
		outline: 2px solid var(--text);
		outline-offset: 1px;
	}
	.seg-labels {
		position: relative;
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		margin-top: var(--space-2);
		font-size: var(--fs-label);
	}
	.seg-labels:global(.is-placed) {
		display: block;
		margin-top: 0;
		height: var(--seg-rows-h, 46px);
	}
	.seg-labels:global(.is-list) {
		display: grid;
		gap: var(--space-2);
		margin-top: var(--space-3);
	}
	.seg-label-item {
		position: relative;
		display: flex;
		align-items: center;
		transition: opacity 0.14s ease-out;
	}
	.seg-labels:global(.is-placed) .seg-label-item {
		position: absolute;
		white-space: nowrap;
	}
	.seg-labels:global(.is-placed) .seg-label-item:global(.is-row-0) {
		z-index: 2;
	}
	.seg-labels:global(.is-placed) .seg-label-item:global(.is-row-1) {
		z-index: 1;
	}
	.seg-labels:global(.is-placed) .seg-label-item.is-hot {
		z-index: 3;
	}
	.seg-labels:global(.is-placed) .seg-label-item::before {
		content: '';
		position: absolute;
		top: calc(-1 * var(--tick-h, 10px));
		left: var(--at, 50%);
		width: 2px;
		height: var(--tick-h, 10px);
		transform: translateX(-1px);
		background: var(--border);
		pointer-events: none;
	}
	.seg-labels:global(.is-placed) .seg-label-item.is-hot::before {
		background: var(--text);
	}
	.seg-label-text {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1) var(--space-2);
		font-size: var(--fs-label);
		line-height: 1.3;
		color: var(--text);
		background: var(--section-100);
		border-radius: var(--radius-key);
	}
	.seg-num {
		font-weight: 600;
	}
	.seg-label-item.is-hot .seg-label-text {
		box-shadow: inset 0 0 0 1px var(--text);
	}
	.seg-swatch {
		width: 12px;
		height: 12px;
		border-radius: 2px;
		flex: none;
	}
	.seg-box.has-hot .seg-piece:not(.is-hot),
	.seg-box.has-hot .seg-label-item:not(.is-hot) {
		opacity: 0.35;
	}

	/* Four teal steps from tokens.css + neutral muted step, distinct lightness across 2px gaps */
	.seg-tone-s4 {
		background: var(--next-action-deep);
	}
	.seg-tone-s3 {
		background: var(--next-action);
	}
	.seg-tone-s2 {
		background: color-mix(in srgb, var(--next-action) 65%, var(--surface-raised));
	}
	.seg-tone-s1 {
		background: color-mix(in srgb, var(--next-action) 42%, var(--surface-raised));
	}
	.seg-tone-muted {
		background: var(--next-row);
		box-shadow: inset 0 0 0 1px var(--border);
	}

	@media (max-width: 620px) {
		.seg-labels:global(.is-list) .seg-label-text {
			padding: var(--space-1) 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.seg-piece,
		.seg-label-item {
			transition: none;
		}
	}
</style>
