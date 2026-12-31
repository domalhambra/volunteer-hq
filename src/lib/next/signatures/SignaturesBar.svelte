<script lang="ts">
	/**
	 * The single proportional bar of where every reported signature is now,
	 * with the three totals above it aligned to the bar edges, Enter Result
	 * beside Verified, interactive labels with vertical ticks, quiet sentences
	 * explaining why each total differs from the next, and delayed slide +
	 * digit-roll motion when a save changes the counts.
	 */
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import type { Choices } from '../saves';
	import type { BarPieceKey, SignatureBarPiece } from './types';
	import {
		BAR_LABEL_GAP,
		BAR_PHONE_W,
		BAR_ROW_GAP,
		BAR_TOP_TICK,
		MAX_BAR_PIECES,
		placeBarLabels
	} from '../overview/barLayout';
	import { moves, settlePanel } from '../motion';
	import Figure from '../motion/Figure.svelte';
	import CheckResultForm from '../forms/CheckResultForm.svelte';

	const GAP_PX = 2;
	/** Wait for a finished task row to collapse first, then slide the bar and roll the digits. */
	const LINE_CLOSE_MS = 260;
	const SLIDE_MS = 320;

	let {
		pieces,
		totals,
		unchecked,
		canChange,
		choices,
		extraWords,
		reportedToCountedWhy,
		countedToVerifiedWhy,
		openPiece,
		onSelectPiece
	}: {
		pieces: readonly SignatureBarPiece[];
		totals: { reported: number; counted: number; verified: number | null };
		unchecked: number;
		canChange: boolean;
		choices: Choices;
		extraWords: string | null;
		reportedToCountedWhy: string;
		countedToVerifiedWhy: string;
		openPiece: BarPieceKey | null;
		onSelectPiece: (key: BarPieceKey | null) => void;
	} = $props();

	type Snapshot = {
		counts: Record<BarPieceKey, number>;
		totals: { reported: number; counted: number; verified: number | null };
	};

	const snapshotOf = (
		pcs: readonly SignatureBarPiece[],
		tots: { reported: number; counted: number; verified: number | null }
	): Snapshot => {
		const counts = {
			verified: 0,
			notValid: 0,
			toCheck: 0,
			missing: 0,
			toCount: 0,
			toPickUp: 0
		};
		for (const p of pcs) counts[p.key] = Math.max(0, p.n);
		return { counts, totals: { ...tots } };
	};

	const snapshotsDiffer = (a: Snapshot, b: Snapshot): boolean =>
		a.totals.reported !== b.totals.reported ||
		a.totals.counted !== b.totals.counted ||
		a.totals.verified !== b.totals.verified ||
		(Object.keys(a.counts) as BarPieceKey[]).some((k) => a.counts[k] !== b.counts[k]);

	let shown = $state<Snapshot>(untrack(() => snapshotOf(pieces, totals)));
	let sliding = $state(false);
	let enteringKeys = $state<Set<BarPieceKey>>(new Set());
	let exitingKeys = $state<Set<BarPieceKey>>(new Set());
	let hotKey = $state<BarPieceKey | null>(null);
	let hydrated = $state(false);

	let boxEl = $state<HTMLDivElement | null>(null);
	let trackEl = $state<HTMLDivElement | null>(null);
	let labelsEl = $state<HTMLUListElement | null>(null);
	let totalsEl = $state<HTMLDivElement | null>(null);
	let enterBtnEl = $state<HTMLElement | null>(null);
	let enterCardEl = $state<HTMLDivElement | null>(null);
	let enterOpen = $state(false);
	let stopEnterSettle: (() => void) | null = null;

	let delayTimer: ReturnType<typeof setTimeout> | undefined;
	let settleTimer: ReturnType<typeof setTimeout> | undefined;

	const barTotal = $derived(
		pieces.reduce((sum, p) => sum + (shown.counts[p.key] ?? 0), 0)
	);

	// Track pieces rendered on the track (keeps exiting pieces briefly while sliding to 0).
	const trackPieces = $derived(
		pieces.slice(0, MAX_BAR_PIECES).filter((p) => (shown.counts[p.key] ?? 0) > 0 || exitingKeys.has(p.key))
	);
	const labelPieces = $derived(
		pieces.slice(0, MAX_BAR_PIECES).filter((p) => (shown.counts[p.key] ?? 0) > 0)
	);

	function pieceFlexGrow(key: BarPieceKey): string {
		const val = shown.counts[key] ?? 0;
		if (barTotal <= 0) return '0';
		return ((val / barTotal) * 1000).toFixed(4);
	}

	function totalWidth(key: 'verified' | 'counted' | 'reported'): string {
		if (barTotal <= 0) return '0%';
		const totalVal =
			key === 'verified'
				? (shown.totals.verified ?? 0)
				: key === 'counted'
					? shown.totals.counted
					: shown.totals.reported;
		const visible = pieces.filter((p) => (shown.counts[p.key] ?? 0) > 0);
		const cutoff = key === 'verified' ? 1 : key === 'counted' ? 3 : pieces.length;
		const visibleBefore = pieces.slice(0, cutoff).filter((p) => (shown.counts[p.key] ?? 0) > 0).length;
		const allGaps = GAP_PX * Math.max(0, visible.length - 1);
		const gapsBefore = GAP_PX * Math.max(0, visibleBefore - 1);
		const frac = Math.min(1, Math.max(0, totalVal / barTotal));
		return `calc((100% - ${allGaps}px) * ${frac.toFixed(6)} + ${gapsBefore}px)`;
	}

	function textRect(node: Node): DOMRect {
		const range = document.createRange();
		range.selectNodeContents(node);
		return range.getBoundingClientRect();
	}

	function updateTotalsLayout() {
		if (!totalsEl || !totalsEl.isConnected) return;
		if (barTotal <= 0 || window.innerWidth <= BAR_PHONE_W) {
			totalsEl.classList.add('is-row');
			return;
		}
		totalsEl.classList.remove('is-row');
		const boxRect = totalsEl.getBoundingClientRect();
		if (boxRect.width <= 0) return;

		const items = [...totalsEl.querySelectorAll<HTMLElement>('.sigs-total')];
		const rects: { left: number; right: number }[] = [];
		let overlaps = false;

		for (const p of items) {
			const b = p.querySelector('b');
			const s = p.querySelector('span.total-word');
			if (!b || !s) continue;
			const br = textRect(b);
			const sr = textRect(s);
			const pr = p.getBoundingClientRect();
			const left = Math.min(br.left, sr.left);
			const right = Math.max(br.right, sr.right, pr.right);
			if (left < boxRect.left - 1 || right > boxRect.right + 1) {
				overlaps = true;
				break;
			}
			rects.push({ left, right });
		}

		if (!overlaps) {
			for (let i = 0; i < rects.length; i++) {
				for (let j = i + 1; j < rects.length; j++) {
					if (rects[i].left < rects[j].right + 6 && rects[j].left < rects[i].right + 6) {
						overlaps = true;
						break;
					}
				}
				if (overlaps) break;
			}
		}

		totalsEl.classList.toggle('is-row', overlaps);
	}

	function placeLabels() {
		if (!trackEl || !labelsEl) return;
		const room = trackEl.clientWidth;
		if (!room) return;
		const left0 = trackEl.getBoundingClientRect().left;
		const isPhone = typeof window !== 'undefined' && window.innerWidth <= BAR_PHONE_W;

		labelsEl.classList.remove('is-placed', 'is-list');
		labelsEl.style.removeProperty('--bar-rows-h');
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
			const key = li.dataset.barPiece;
			if (!key) continue;
			const piece = trackEl.querySelector<HTMLElement>(`[data-bar-piece="${CSS.escape(key)}"]`);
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
		labelsEl.style.setProperty('--bar-rows-h', `${totalH}px`);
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

	function measureAll() {
		updateTotalsLayout();
		placeLabels();
	}

	// React to server count updates: hold previous values while a finished line closes,
	// then slide the bar pieces + aligned totals and roll digits in Figure.svelte.
	$effect(() => {
		const next = snapshotOf(pieces, totals);
		untrack(() => {
			if (!snapshotsDiffer(shown, next)) return;
			clearTimeout(delayTimer);
			clearTimeout(settleTimer);

			const prevTotal = pieces.reduce((s, p) => s + (shown.counts[p.key] ?? 0), 0);
			const nextTotal = pieces.reduce((s, p) => s + (next.counts[p.key] ?? 0), 0);

			if (!hydrated || !moves() || prevTotal <= 0 || nextTotal <= 0) {
				sliding = false;
				enteringKeys = new Set();
				exitingKeys = new Set();
				shown = next;
				requestAnimationFrame(measureAll);
				return;
			}

			const exiting = new Set<BarPieceKey>();
			const entering = new Set<BarPieceKey>();
			for (const p of pieces) {
				const fromN = shown.counts[p.key] ?? 0;
				const toN = next.counts[p.key] ?? 0;
				if (fromN > 0 && toN === 0) exiting.add(p.key);
				if (fromN === 0 && toN > 0) entering.add(p.key);
			}

			delayTimer = setTimeout(() => {
				exitingKeys = exiting;
				enteringKeys = entering;
				sliding = true;
				shown = next;
				settleTimer = setTimeout(() => {
					sliding = false;
					exitingKeys = new Set();
					enteringKeys = new Set();
					requestAnimationFrame(measureAll);
				}, SLIDE_MS + 40);
			}, LINE_CLOSE_MS);
		});
	});

	onMount(() => {
		hydrated = true;
		const raf = requestAnimationFrame(measureAll);
		if (typeof ResizeObserver !== 'function') return () => cancelAnimationFrame(raf);
		const ro = new ResizeObserver(() => requestAnimationFrame(measureAll));
		if (boxEl) ro.observe(boxEl);
		if (totalsEl) ro.observe(totalsEl);
		return () => {
			cancelAnimationFrame(raf);
			ro.disconnect();
		};
	});

	onDestroy(() => {
		clearTimeout(delayTimer);
		clearTimeout(settleTimer);
		stopEnterSettle?.();
		stopEnterSettle = null;
	});

	async function toggleEnterResult(e?: MouseEvent) {
		e?.preventDefault();
		if (enterOpen) {
			stopEnterSettle?.();
			stopEnterSettle = null;
			enterOpen = false;
			await tick();
			enterBtnEl?.focus({ preventScroll: true });
			return;
		}
		enterOpen = true;
		await tick();
		stopEnterSettle?.();
		stopEnterSettle = enterCardEl ? settlePanel(enterCardEl, enterBtnEl) : null;
		const firstInput = enterCardEl?.querySelector<HTMLElement>('input');
		firstInput?.focus({ preventScroll: true });
	}

	function onKeyDown(e: KeyboardEvent) {
		if (e.key === 'Escape' && enterOpen) {
			e.preventDefault();
			toggleEnterResult();
		}
	}

	function pieceHref(key: BarPieceKey): string {
		return openPiece === key ? '/next/signatures' : `/next/signatures?piece=${key}#sigs-behind`;
	}

	function handlePiecePress(e: MouseEvent, key: BarPieceKey) {
		e.preventDefault();
		onSelectPiece(openPiece === key ? null : key);
	}

	function onEnter(key: BarPieceKey, e: PointerEvent) {
		if (e.pointerType !== 'touch') hotKey = key;
	}

	function onLeave() {
		const focused = boxEl?.querySelector<HTMLElement>('.bar-label-btn:focus-visible');
		hotKey = (focused?.dataset.barPiece as BarPieceKey | undefined) ?? null;
	}

	const groupLabel = $derived(
		shown.totals.reported > 0
			? `Where the ${shown.totals.reported.toLocaleString('en-US')} reported ${shown.totals.reported === 1 ? 'signature is' : 'signatures are'} now`
			: 'Where the signatures are now'
	);

	const showEnterButton = $derived(canChange && unchecked > 0);
</script>

<svelte:window onkeydown={onKeyDown} />

<section class="sigs-where" aria-label={groupLabel}>
	<div
		class="sigs-totals"
		class:has-enter={showEnterButton}
		class:is-sliding={sliding}
		bind:this={totalsEl}
	>
		<p class="sigs-total is-first" data-k="verified" style:width={totalWidth('verified')}>
			<b>
				{#if shown.totals.verified !== null}
					<Figure value={shown.totals.verified} />
				{:else}
					<span class="total-none">None yet</span>
				{/if}
			</b>
			<span class="total-word">verified</span>
		</p>

		{#if showEnterButton}
			<div class="sigs-enter" style:width={totalWidth('verified')}>
				<a
					href="#sigs-checks"
					class="key next-key enter-btn"
					aria-expanded={enterOpen ? 'true' : 'false'}
					aria-controls={enterOpen ? 'sigs-enter-card' : undefined}
					bind:this={enterBtnEl}
					onclick={toggleEnterResult}
				>
					<span>{enterOpen ? 'Close' : 'Enter Result'}</span>
					<span class="chev" class:is-open={enterOpen} aria-hidden="true"></span>
				</a>
			</div>
		{/if}

		<p class="sigs-total" data-k="counted" style:width={totalWidth('counted')}>
			<b><Figure value={shown.totals.counted} /></b>
			<span class="total-word">counted</span>
		</p>

		<p class="sigs-total" data-k="reported" style:width={totalWidth('reported')}>
			<b><Figure value={shown.totals.reported} /></b>
			<span class="total-word">reported</span>
		</p>
	</div>

	{#if showEnterButton && enterOpen}
		<div id="sigs-enter-card" class="enter-card" bind:this={enterCardEl}>
			<CheckResultForm
				form={{ kind: 'checkResult', waiting: unchecked }}
				{choices}
				onsaved={() => {
					enterOpen = false;
				}}
			/>
		</div>
	{/if}

	<div class="bar-box" class:has-hot={hotKey !== null} data-bar-id="sigs-where" bind:this={boxEl}>
		{#if barTotal <= 0}
			<p class="quiet bar-empty">No signatures reported yet.</p>
		{:else}
			<div class="bar-track" class:is-sliding={sliding} bind:this={trackEl}>
				{#each trackPieces as pc (pc.key)}
					{@const n = shown.counts[pc.key] ?? 0}
					{@const isZero = n <= 0 && exitingKeys.has(pc.key)}
					<button
						type="button"
						class="bar-piece bar-tone-{pc.tone} is-pressable"
						class:is-pressed={openPiece === pc.key}
						class:is-hot={hotKey === pc.key}
						class:is-zero={isZero}
						class:is-entering={enteringKeys.has(pc.key)}
						data-bar-piece={pc.key}
						tabindex="-1"
						aria-hidden="true"
						title="{n.toLocaleString('en-US')} {pc.name}: {pc.why}"
						style:flex-grow={pieceFlexGrow(pc.key)}
						onclick={(e) => handlePiecePress(e, pc.key)}
						onpointerenter={(e) => onEnter(pc.key, e)}
						onpointerleave={onLeave}
					></button>
				{/each}
			</div>

			<ul class="bar-labels" bind:this={labelsEl}>
				{#each labelPieces as pc (pc.key)}
					{@const n = shown.counts[pc.key] ?? 0}
					<li
						class="bar-label-item"
						class:is-hot={hotKey === pc.key}
						data-bar-piece={pc.key}
						onpointerenter={(e) => onEnter(pc.key, e)}
						onpointerleave={onLeave}
					>
						<a
							class="bar-label-btn"
							href={pieceHref(pc.key)}
							data-bar-piece={pc.key}
							aria-expanded={openPiece === pc.key ? 'true' : 'false'}
							aria-controls={openPiece === pc.key ? 'sigs-behind' : undefined}
							title={pc.why}
							onclick={(e) => handlePiecePress(e, pc.key)}
							onfocus={() => (hotKey = pc.key)}
							onblur={() => (hotKey = null)}
						>
							<span class="bar-swatch bar-tone-{pc.tone}" aria-hidden="true"></span>
							<span class="bar-label-words">
								<span class="bar-num"><Figure value={n} /></span> {pc.name}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	{#if barTotal > 0}
		<p class="sigs-hint">Press a part of the bar to see where the number comes from.</p>
	{/if}

	{#if extraWords}
		<p class="sigs-extra">{extraWords}</p>
	{/if}

	<div class="sigs-diffs">
		<p>{reportedToCountedWhy}</p>
		<p>{countedToVerifiedWhy}</p>
	</div>
</section>

<style>
	.sigs-where {
		position: relative;
		margin-top: var(--space-4);
		font-variant-numeric: tabular-nums;
	}
	.sigs-totals {
		position: relative;
		min-height: calc(var(--fs-stat) + var(--space-6));
	}
	.sigs-total {
		position: absolute;
		left: 0;
		bottom: 0;
		text-align: end;
		padding-inline-end: var(--space-2);
		padding-bottom: var(--space-2);
		border-inline-end: 1px solid var(--border);
		line-height: 1.15;
		white-space: nowrap;
	}
	.sigs-totals.is-sliding .sigs-total,
	.sigs-totals.is-sliding .sigs-enter {
		transition: width 0.32s ease-out;
	}
	.sigs-total b {
		display: block;
		font-size: var(--fs-h2);
		font-weight: 600;
		line-height: 1.05;
		color: var(--text-strong);
	}
	.sigs-total .total-word {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.sigs-total .total-none {
		font-size: var(--fs-h2);
		color: var(--text-muted);
	}
	.sigs-total.is-first {
		display: flex;
		gap: var(--space-2);
		align-items: baseline;
		justify-content: flex-end;
	}
	.sigs-total.is-first b {
		font-size: var(--fs-stat);
		line-height: 0.95;
	}
	.sigs-totals.has-enter:not(:global(.is-row)) .sigs-total.is-first {
		padding-inline-end: 10.5em;
	}
	.sigs-enter {
		position: absolute;
		z-index: 2;
		left: 0;
		bottom: 0;
		display: flex;
		justify-content: flex-end;
		padding-inline-end: var(--space-2);
		padding-bottom: var(--space-2);
		pointer-events: none;
	}
	.sigs-enter .enter-btn {
		pointer-events: auto;
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		white-space: nowrap;
		text-decoration: none;
	}
	.chev {
		display: inline-block;
		flex: none;
		border: 4px solid transparent;
		border-top: 5px solid currentColor;
		border-bottom: 0;
	}
	.chev.is-open {
		transform: rotate(180deg);
	}
	.enter-card {
		width: min(38em, 100%);
		margin-top: var(--space-1);
		margin-bottom: var(--space-4);
		padding: var(--space-4);
		background: var(--surface);
		border: 2px solid var(--text-strong);
		border-radius: var(--radius);
		text-align: start;
	}

	.sigs-totals:global(.is-row) {
		min-height: 0;
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: flex-end;
		gap: var(--space-2) var(--space-4);
		margin-bottom: var(--space-3);
	}
	.sigs-totals:global(.is-row) .sigs-total {
		position: static;
		width: auto !important;
		text-align: start;
		border: 0;
		padding: 0;
	}
	.sigs-totals:global(.is-row) .sigs-total.is-first {
		display: block;
	}
	.sigs-totals:global(.is-row) .sigs-enter {
		position: static;
		order: 1;
		width: 100% !important;
		justify-content: flex-start;
		padding: 0;
	}

	/* Unified proportional bar */
	.bar-box {
		display: grid;
		gap: 0;
		font-variant-numeric: tabular-nums;
	}
	.bar-empty {
		font-size: var(--fs-label);
	}
	.bar-track {
		display: flex;
		gap: calc(var(--space-1) / 2);
		height: 28px;
		background: var(--section-100);
		border-radius: var(--radius-key);
	}
	.bar-piece {
		appearance: none;
		display: block;
		flex: 0 1 0;
		min-width: 6px;
		min-height: 0;
		height: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 3px;
		cursor: pointer;
		transition: opacity 0.14s ease-out;
	}
	.bar-piece.is-zero {
		flex-grow: 0;
		min-width: 0;
		opacity: 0;
		pointer-events: none;
	}
	.bar-track.is-sliding .bar-piece {
		transition:
			flex-grow 0.32s ease-out,
			min-width 0.32s ease-out,
			opacity 0.32s ease-out;
	}
	.bar-piece.is-pressed,
	.bar-piece.is-hot {
		outline: 2px solid var(--text-strong);
		outline-offset: 1px;
	}

	.bar-labels {
		position: relative;
		list-style: none;
		margin-top: var(--space-2);
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		font-size: var(--fs-label);
	}
	.bar-labels:global(.is-placed) {
		display: block;
		margin-top: 0;
		height: var(--bar-rows-h, 46px);
	}
	.bar-labels:global(.is-list) {
		display: grid;
		gap: var(--space-2);
		margin-top: var(--space-3);
	}
	.bar-label-item {
		position: relative;
		display: flex;
		align-items: center;
		transition: opacity 0.14s ease-out;
	}
	.bar-labels:global(.is-placed) .bar-label-item {
		position: absolute;
		white-space: nowrap;
	}
	.bar-labels:global(.is-placed) .bar-label-item:global(.is-row-0) {
		z-index: 2;
	}
	.bar-labels:global(.is-placed) .bar-label-item:global(.is-row-1) {
		z-index: 1;
	}
	.bar-labels:global(.is-placed) .bar-label-item.is-hot {
		z-index: 3;
	}
	.bar-labels:global(.is-placed) .bar-label-item::before {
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
	.bar-labels:global(.is-placed) .bar-label-item.is-hot::before {
		background: var(--text-strong);
	}

	.bar-label-btn {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
		font-weight: 400;
		line-height: 1.25;
		background: var(--surface);
		color: var(--text);
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		text-decoration: none !important;
	}
	.bar-label-btn .bar-num {
		font-weight: 600;
	}
	.bar-label-btn[aria-expanded='true'],
	.bar-label-item.is-hot .bar-label-btn {
		border-color: var(--text-strong);
		box-shadow: inset 0 0 0 1px var(--text-strong);
	}
	.bar-label-btn[aria-expanded='true'] {
		font-weight: 600;
	}

	.bar-swatch {
		width: 12px;
		height: 12px;
		border-radius: 2px;
		flex: none;
	}
	.bar-box.has-hot .bar-piece:not(.is-hot),
	.bar-box.has-hot .bar-label-item:not(.is-hot) {
		opacity: 0.35;
	}

	/* Six distinct tones from tokens.css with clear lightness steps across gaps */
	.bar-tone-s4 {
		background: var(--next-action-deep);
	}
	.bar-tone-gone {
		background: color-mix(in srgb, var(--border) 72%, var(--section-300));
	}
	.bar-tone-s3 {
		background: var(--next-action);
	}
	.bar-tone-muted {
		background: var(--next-row);
		box-shadow: inset 0 0 0 1px var(--border);
	}
	.bar-tone-s2 {
		background: color-mix(in srgb, var(--next-action) 65%, var(--surface-raised));
	}
	.bar-tone-s1 {
		background: color-mix(in srgb, var(--next-action) 42%, var(--surface-raised));
	}

	.sigs-hint {
		margin-top: var(--space-3);
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.sigs-extra {
		margin-top: var(--space-1);
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-strong);
	}
	.sigs-diffs {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		margin-top: var(--space-2);
		font-size: var(--fs-label);
		color: var(--text-muted);
	}

	@media (max-width: 620px) {
		.sigs-totals {
			min-height: 0;
			display: flex;
			flex-wrap: wrap;
			justify-content: space-between;
			align-items: flex-end;
			gap: var(--space-2) var(--space-4);
			margin-bottom: var(--space-3);
		}
		.sigs-total {
			position: static;
			width: auto !important;
			text-align: start;
			border: 0;
			padding: 0;
		}
		.sigs-total.is-first {
			display: block;
		}
		.sigs-enter {
			position: static;
			order: 1;
			width: 100% !important;
			justify-content: flex-start;
			padding: 0;
		}
		.bar-labels:global(.is-list) .bar-label-btn {
			width: 100%;
			min-height: var(--control-h);
			padding: var(--space-2) var(--space-3);
			justify-content: flex-start;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.bar-piece,
		.bar-label-item,
		.bar-track.is-sliding .bar-piece,
		.sigs-totals.is-sliding .sigs-total,
		.sigs-totals.is-sliding .sigs-enter {
			transition: none;
		}
	}
</style>
