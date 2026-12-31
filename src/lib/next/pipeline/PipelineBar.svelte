<script lang="ts">
	import { onMount } from 'svelte';
	import type { StepId } from '../types';
	import type { PipelineStep } from './types';
	import Figure from '../motion/Figure.svelte';
	import { LABEL_GAP, PHONE_W, ROW_GAP, TOP_TICK, placeBarLabels, type BarMeasure } from './barLayout';

	let {
		steps,
		resting,
		counts,
		openStep = null,
		onpick
	}: {
		steps: readonly PipelineStep[];
		resting: PipelineStep;
		/** Displayed counts per step (reflects in-flight hold until chips land). */
		counts: Record<StepId, number>;
		openStep?: StepId | null;
		onpick?: (id: StepId) => void;
	} = $props();

	const allSteps = $derived([...steps, resting]);
	const pieces = $derived(
		allSteps
			.map((s) => ({
				id: s.id,
				n: s.n,
				count: counts[s.id] ?? s.count,
				label: s.n > 0 ? `${s.n}. ${s.heading}` : s.heading
			}))
			.filter((p) => p.count > 0)
	);
	const total = $derived(pieces.reduce((sum, p) => sum + p.count, 0));

	let hotId = $state<StepId | null>(null);
	let boxEl = $state<HTMLDivElement | null>(null);
	let trackEl = $state<HTMLDivElement | null>(null);
	let labelsEl = $state<HTMLUListElement | null>(null);

	function handlePress(e: MouseEvent, id: StepId) {
		if (!onpick) return;
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
		e.preventDefault();
		onpick(id);
	}

	function layoutLabels() {
		if (!trackEl || !labelsEl || !trackEl.clientWidth) return;
		const room = trackEl.clientWidth;
		const left0 = trackEl.getBoundingClientRect().left;
		const isPhone = typeof window !== 'undefined' && window.innerWidth <= PHONE_W;

		labelsEl.classList.remove('is-placed', 'is-list');
		labelsEl.style.removeProperty('--pbar-rows-h');

		const lis = [...labelsEl.children] as HTMLLIElement[];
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

		const items: (BarMeasure & { li: HTMLLIElement })[] = [];
		let rowH = 0;
		for (const li of lis) {
			const pieceId = li.dataset.piece;
			if (!pieceId) continue;
			const piece = trackEl.querySelector(`[data-piece="${pieceId}"]`);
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

		const plan = placeBarLabels(items, room, { gap: LABEL_GAP, isPhone: false });
		if (plan.mode !== 'placed') {
			labelsEl.classList.add('is-list');
			return;
		}

		const row1Top = TOP_TICK + rowH + ROW_GAP;
		const totalH = plan.rows === 2 ? row1Top + rowH : TOP_TICK + rowH;
		labelsEl.classList.add('is-placed');
		labelsEl.style.setProperty('--pbar-rows-h', `${totalH}px`);
		for (const pos of plan.placed) {
			const li = items[pos.index].li;
			const top = pos.row === 0 ? TOP_TICK : row1Top;
			li.classList.add(pos.row === 0 ? 'is-row-0' : 'is-row-1');
			li.style.left = `${pos.x}px`;
			li.style.top = `${top}px`;
			li.style.setProperty('--at', `${pos.tickAt === null ? 0 : pos.tickAt}px`);
			li.style.setProperty('--tick-h', `${pos.tickAt === null ? 0 : top}px`);
		}
	}

	onMount(() => {
		const raf = requestAnimationFrame(layoutLabels);
		const ro =
			typeof ResizeObserver === 'function'
				? new ResizeObserver(() => requestAnimationFrame(layoutLabels))
				: null;
		if (ro && boxEl) ro.observe(boxEl);
		return () => {
			cancelAnimationFrame(raf);
			ro?.disconnect();
		};
	});

	$effect(() => {
		// Re-measure whenever counts or piece list changes.
		void pieces.map((p) => `${p.id}:${p.count}`).join(',');
		if (typeof requestAnimationFrame === 'function') {
			requestAnimationFrame(layoutLabels);
		}
	});
</script>

<section class="pbar-section" aria-label="Volunteers by step">
	{#if total === 0}
		<p class="pbar-empty">No volunteers yet.</p>
	{:else}
		<div class="pbar-box" class:has-hot={hotId !== null} bind:this={boxEl}>
			<div class="pbar-track" bind:this={trackEl}>
				{#each pieces as piece (piece.id)}
					<a
						class="pbar-piece is-{piece.id}"
						class:is-hot={hotId === piece.id}
						class:is-pressed={openStep === piece.id}
						data-piece={piece.id}
						style="flex-grow: {piece.count}"
						href="/next/pipeline?open={piece.id}#pipe-step-{piece.id}"
						tabindex="-1"
						aria-hidden="true"
						title="{piece.count} {piece.count === 1 ? 'volunteer' : 'volunteers'} at {piece.label}"
						onpointerenter={(e) => {
							if (e.pointerType !== 'touch') hotId = piece.id;
						}}
						onpointerleave={() => {
							hotId = null;
						}}
						onclick={(e) => handlePress(e, piece.id)}
					></a>
				{/each}
			</div>

			<ul class="pbar-labels" bind:this={labelsEl}>
				{#each pieces as piece (piece.id)}
					<li
						class="pbar-label-item"
						class:is-hot={hotId === piece.id}
						data-piece={piece.id}
						onpointerenter={(e) => {
							if (e.pointerType !== 'touch') hotId = piece.id;
						}}
						onpointerleave={() => {
							hotId = null;
						}}
					>
						<a
							class="pbar-label-btn"
							class:is-pressed={openStep === piece.id}
							href="/next/pipeline?open={piece.id}#pipe-step-{piece.id}"
							aria-current={openStep === piece.id ? 'true' : undefined}
							onfocus={() => {
								hotId = piece.id;
							}}
							onblur={() => {
								hotId = null;
							}}
							onclick={(e) => handlePress(e, piece.id)}
						>
							<span class="pbar-swatch is-{piece.id}" aria-hidden="true"></span>
							<span class="pbar-label-words">
								<span class="pbar-fig"><Figure value={piece.count} /></span>
								<span class="pbar-name">{piece.label}</span>
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</section>

<style>
	.pbar-section {
		margin-top: var(--space-3);
		margin-bottom: var(--space-4);
		font-variant-numeric: tabular-nums;
	}
	.pbar-empty {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.pbar-box {
		display: grid;
		gap: 0;
	}
	.pbar-track {
		display: flex;
		gap: var(--space-1);
		height: 22px;
		background: var(--section-100);
		border-radius: var(--radius-key);
	}
	.pbar-box a.pbar-piece {
		display: block;
		flex: 0 1 0;
		min-width: 6px;
		height: 100%;
		border-radius: 3px;
		text-decoration: none;
		transition: flex-grow 0.32s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.14s ease-out;
	}
	.pbar-box a.pbar-piece.is-hot,
	.pbar-box a.pbar-piece.is-pressed {
		outline: 2px solid var(--text);
		outline-offset: 1px;
	}
	.pbar-labels {
		position: relative;
		list-style: none;
		margin: var(--space-2) 0 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		font-size: var(--fs-label);
	}
	.pbar-labels:global(.is-placed) {
		display: block;
		margin-top: 0;
		height: var(--pbar-rows-h, 46px);
	}
	.pbar-labels:global(.is-list) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-2);
	}
	.pbar-label-item {
		position: relative;
		display: flex;
		align-items: center;
		transition: opacity 0.14s ease-out;
	}
	.pbar-labels:global(.is-placed) .pbar-label-item {
		position: absolute;
		white-space: nowrap;
	}
	.pbar-labels:global(.is-placed) .pbar-label-item:global(.is-row-0) {
		z-index: 2;
	}
	.pbar-labels:global(.is-placed) .pbar-label-item:global(.is-row-1) {
		z-index: 1;
	}
	.pbar-labels:global(.is-placed) .pbar-label-item.is-hot {
		z-index: 3;
	}
	.pbar-labels:global(.is-placed) .pbar-label-item::before {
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
	.pbar-labels:global(.is-placed) .pbar-label-item.is-hot::before {
		background: var(--text);
	}
	.pbar-box a.pbar-label-btn {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-2);
		font-size: var(--fs-label);
		font-weight: 400;
		line-height: 1.25;
		background: var(--surface);
		color: var(--text);
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		text-decoration: none;
	}
	.pbar-box a.pbar-label-btn:hover,
	.pbar-label-item.is-hot a.pbar-label-btn,
	.pbar-box a.pbar-label-btn.is-pressed {
		border-color: var(--text);
		box-shadow: inset 0 0 0 1px var(--text);
		background: var(--surface-raised);
		color: var(--text);
		text-decoration: none;
	}
	.pbar-box a.pbar-label-btn.is-pressed {
		font-weight: 600;
	}
	.pbar-fig {
		font-weight: 600;
	}
	.pbar-swatch {
		width: 12px;
		height: 12px;
		border-radius: 2px;
		flex: none;
	}
	.pbar-box.has-hot .pbar-piece:not(.is-hot),
	.pbar-box.has-hot .pbar-label-item:not(.is-hot) {
		opacity: 0.35;
	}

	/* Distinct neighboring tones across the eight steps + resting, all from tokens.css */
	.is-new {
		background: color-mix(in srgb, var(--next-action) 34%, var(--surface-raised));
	}
	.is-talked {
		background: color-mix(in srgb, var(--next-action) 78%, var(--surface-raised));
	}
	.is-needs_sheets {
		background: color-mix(in srgb, var(--next-action) 52%, var(--surface-raised));
	}
	.is-ready {
		background: var(--next-action-deep);
	}
	.is-waiting_report {
		background: color-mix(in srgb, var(--next-action) 42%, var(--surface-raised));
	}
	.is-sheets_coming {
		background: var(--next-action);
	}
	.is-being_counted {
		background: var(--section-800);
	}
	.is-done_ask_again {
		background: var(--success-fill);
	}
	.is-resting {
		background: var(--section-300);
		box-shadow: inset 0 0 0 1px var(--border);
	}

	@media (max-width: 620px) {
		.pbar-labels:global(.is-list) {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1);
		}
		.pbar-labels:global(.is-list) a.pbar-label-btn {
			min-height: var(--control-min);
			padding: var(--space-1) var(--space-2);
			justify-content: flex-start;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.pbar-piece,
		.pbar-label-item {
			transition: none;
		}
	}
</style>
