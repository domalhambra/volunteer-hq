<script lang="ts">
	/**
	 * Server-rendered plain SVG graph of verified signatures against an even
	 * pace, with a single readout line above the graph that updates as the
	 * pointer or keyboard moves (no tooltip), a subtle band marking the last
	 * seven days, and an accessible table of the same numbers below.
	 */
	import { onMount } from 'svelte';
	import type { GoalInfo, HistoryPoint, HistorySeries, PaceInfo, SignatureTotals } from './types';
	import { daysBetween } from '../../schedule/dates';
	import { settle } from '../settle';

	let {
		goal,
		totals,
		pace,
		history
	}: {
		goal: GoalInfo;
		totals: SignatureTotals;
		pace: PaceInfo;
		history: HistorySeries;
	} = $props();

	const H = 246;
	const L = 48;
	const T = 22;
	const B = H - 28;

	let stageEl = $state<HTMLDivElement | null>(null);
	let svgEl = $state<SVGSVGElement | null>(null);
	let viewWidth = $state(640);
	let cursorIdx = $state<number | null>(null);
	let srAnnouncement = $state('');

	const num = (n: number) => Math.round(n).toLocaleString('en-US');
	const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;

	const points = $derived(history.points);
	const lastPoint = $derived(points.length > 0 ? points[points.length - 1] : null);
	const activePoint = $derived(
		cursorIdx !== null && points[cursorIdx] ? points[cursorIdx] : lastPoint
	);

	const R = $derived(viewWidth - 10);
	const narrow = $derived(viewWidth < 520);

	const startIso = $derived(history.paceStartDate ?? history.startDate ?? '');
	const endIso = $derived(history.endDate ?? lastPoint?.date ?? startIso);
	const spanDays = $derived(startIso && endIso ? Math.max(1, daysBetween(startIso, endIso)) : 1);

	const maxY = $derived(
		Math.max(goal.signatures ?? 0, totals.verified ?? 0, ...(points.map((p) => p.verified)), 10)
	);
	const tickStep = $derived.by(() => {
		if (maxY <= 50) return 10;
		if (maxY <= 250) return 50;
		if (maxY <= 500) return 100;
		if (maxY <= 2500) return 500;
		return Math.ceil(maxY / 5 / 500) * 500;
	});
	const topY = $derived(Math.max(goal.signatures ?? 0, Math.ceil(maxY / tickStep) * tickStep));
	const yTicks = $derived.by(() => {
		const out: number[] = [];
		for (let v = 0; v <= topY; v += tickStep) out.push(v);
		return out;
	});

	function xAt(iso: string): number {
		if (!startIso) return L;
		const offset = Math.max(0, Math.min(spanDays, daysBetween(startIso, iso)));
		return L + ((R - L) * offset) / spanDays;
	}

	function yAt(val: number): number {
		return B - ((B - T) * val) / Math.max(1, topY);
	}

	const pathD = $derived(
		points.map((pt, i) => `${i === 0 ? 'M' : 'L'}${xAt(pt.date).toFixed(2)} ${yAt(pt.verified).toFixed(2)}`).join(' ')
	);

	const todayX = $derived(lastPoint ? xAt(lastPoint.date) : L);
	const dotY = $derived(lastPoint ? yAt(lastPoint.verified) : B);
	const goalY = $derived(goal.signatures !== null ? yAt(goal.signatures) : null);
	const paceY = $derived(pace.evenPace !== null ? yAt(pace.evenPace) : null);

	const recentBand = $derived.by(() => {
		if (!history.recentStartDate || !lastPoint) return null;
		const x1 = xAt(history.recentStartDate);
		const x2 = todayX;
		const width = Math.max(0, x2 - x1);
		if (width < 2) return null;
		const recentPoints = points.filter((p) => p.recent);
		const minBandY = recentPoints.length ? Math.min(...recentPoints.map((p) => yAt(p.verified))) : B;
		const labelY = minBandY < T + 34 ? B - 8 : T + 14;
		return { x: x1, width, showLabel: width >= 64, labelY };
	});

	const xAxisTicks = $derived.by(() => {
		if (!startIso || !lastPoint) return [];
		const list: { x: number; anchor: 'start' | 'middle' | 'end'; label: string }[] = [];
		if (history.paceStartShort) {
			list.push({ x: xAt(startIso), anchor: 'start', label: history.paceStartShort });
		}
		const showTodayTick =
			lastPoint.date !== startIso &&
			lastPoint.date !== endIso &&
			todayX - L > 64 &&
			R - todayX > 64;
		if (showTodayTick) {
			list.push({ x: todayX, anchor: 'middle', label: lastPoint.shortLabel });
		}
		if (endIso !== startIso && history.endShort) {
			list.push({ x: xAt(endIso), anchor: 'end', label: history.endShort });
		}
		return list;
	});

	const hasEvenPaceLine = $derived(
		goal.signatures !== null && goal.deadline !== null && Boolean(startIso) && endIso > startIso
	);

	const paceLabelPos = $derived.by(() => {
		if (!hasEvenPaceLine || goal.signatures === null) return null;
		const frac = 0.62;
		const px = L + (R - L) * frac;
		const py = yAt(Math.round(goal.signatures * frac));
		return { x: px - 10, y: py - 4 };
	});

	const gapRight = $derived(todayX < R - 185);
	const gapText = $derived(narrow ? pace.statusShort : pace.statusWords);
	const gapLabelY = $derived(Math.min(B - 24, dotY + 2) - 6);

	const toGoLabelY = $derived.by(() => {
		if (goal.signatures === null || totals.verified === null || pace.toGo === null) return B / 2;
		return yAt(totals.verified + pace.toGo * (narrow ? 0.3 : 0.38));
	});

	const showToGoBracket = $derived(
		goal.signatures !== null &&
			pace.toGo !== null &&
			pace.toGo > 0 &&
			goalY !== null &&
			endIso > (lastPoint?.date ?? '')
	);

	const showGoalLineExtra = $derived(
		goal.signatures !== null && !yTicks.includes(goal.signatures)
	);

	const goalHeadingText = $derived.by(() => {
		if (goal.signatures === null) return null;
		return goal.deadlineWords
			? `Goal: ${num(goal.signatures)} by ${goal.deadlineWords}`
			: `Goal: ${num(goal.signatures)} verified signatures`;
	});

	const svgLabel = $derived.by(() => {
		if (!lastPoint || points.length === 0) return 'Verified signatures by day.';
		const first = points[0];
		let text = `Verified signatures moved from ${num(first.verified)} on ${history.startWords ?? first.label} to ${num(lastPoint.verified)} on ${lastPoint.label}.`;
		if (goal.signatures !== null && goal.deadlineWords && pace.evenPace !== null) {
			text += ` An even pace to ${num(goal.signatures)} by ${goal.deadlineWords} would be at ${num(pace.evenPace)}.`;
		}
		if (pace.statusWords) {
			text += ` ${pace.statusWords}.`;
		}
		if (pace.toGo !== null && pace.toGo > 0 && pace.perShift > 0) {
			text += ` ${num(pace.toGo)} to go, about ${plural(pace.shiftsNeeded, 'more volunteer shift', 'more volunteer shifts')}.`;
		}
		text += ' Use left and right arrow keys to read each day.';
		return text;
	});

	function showIndex(idx: number, announce: boolean) {
		if (points.length === 0) return;
		const clamped = Math.max(0, Math.min(points.length - 1, idx));
		cursorIdx = clamped;
		if (announce) {
			const pt = points[clamped];
			const pacePart = pt.evenPace !== null ? `, even pace ${num(pt.evenPace)}` : '';
			const recentPart = pt.recent ? ', in the last seven days' : '';
			srAnnouncement = `${pt.label}: ${num(pt.verified)} verified${pacePart}${recentPart}`;
		}
	}

	function hideCursor() {
		cursorIdx = null;
	}

	function onPointerMove(e: PointerEvent) {
		if (!svgEl || points.length === 0) return;
		const rect = svgEl.getBoundingClientRect();
		if (rect.width <= 0) return;
		const svgX = ((e.clientX - rect.left) / rect.width) * viewWidth;
		let best = 0;
		let bestDist = Infinity;
		for (let i = 0; i < points.length; i++) {
			const dist = Math.abs(xAt(points[i].date) - svgX);
			if (dist < bestDist) {
				bestDist = dist;
				best = i;
			}
		}
		showIndex(best, false);
	}

	function onPointerLeave() {
		if (typeof document !== 'undefined' && document.activeElement !== svgEl) {
			hideCursor();
		}
	}

	function onKeyDown(e: KeyboardEvent) {
		if (points.length === 0) return;
		const cur = cursorIdx ?? points.length - 1;
		if (e.key === 'ArrowLeft') {
			e.preventDefault();
			showIndex(cur - 1, true);
		} else if (e.key === 'ArrowRight') {
			e.preventDefault();
			showIndex(cur + 1, true);
		} else if (e.key === 'Home') {
			e.preventDefault();
			showIndex(0, true);
		} else if (e.key === 'End') {
			e.preventDefault();
			showIndex(points.length - 1, true);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			hideCursor();
		}
	}

	onMount(() => {
		if (!stageEl) return;
		const measure = () => {
			if (!stageEl) return;
			const w = Math.round(stageEl.clientWidth);
			if (w > 0) viewWidth = Math.max(300, Math.min(900, w));
		};
		measure();
		if (typeof ResizeObserver !== 'function') return;
		const ro = new ResizeObserver(() => requestAnimationFrame(measure));
		ro.observe(stageEl);
		return () => ro.disconnect();
	});

	const hasAnyEvenPace = $derived(points.some((p) => p.evenPace !== null));
</script>

<section class="camp-chart" aria-label="Verified Signatures by Day">
	{#if points.length > 0 && activePoint && lastPoint}
		<p class="camp-readout" aria-hidden="true">
			<b>{activePoint.label}</b>
			<span>{num(activePoint.verified)} verified</span>
			{#if activePoint.evenPace !== null}
				<span>Even pace {num(activePoint.evenPace)}</span>
			{/if}
			{#if activePoint.recent}
				<span class="readout-recent">Last 7 days</span>
			{/if}
		</p>

		<div class="camp-chart-stage" bind:this={stageEl}>
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
			<svg
				bind:this={svgEl}
				viewBox="0 0 {viewWidth} {H}"
				role="img"
				tabindex="0"
				aria-label={svgLabel}
				onpointermove={onPointerMove}
				onpointerleave={onPointerLeave}
				onfocus={() => showIndex(cursorIdx ?? points.length - 1, true)}
				onblur={hideCursor}
				onkeydown={onKeyDown}
			>
				{#if recentBand}
					<rect
						class="recent-band"
						x={recentBand.x}
						y={T}
						width={recentBand.width}
						height={B - T}
					/>
					{#if recentBand.showLabel}
						<text class="recent-label" x={recentBand.x + recentBand.width / 2} y={recentBand.labelY} text-anchor="middle">
							Last 7 days
						</text>
					{/if}
				{/if}

				{#each yTicks as v (v)}
					<line
						class={v === goal.signatures ? 'grid-goal' : 'grid-line'}
						x1={L}
						x2={R}
						y1={yAt(v)}
						y2={yAt(v)}
					/>
					<text class="axis-text" x={L - 8} y={yAt(v) + 4} text-anchor="end">{num(v)}</text>
				{/each}

				{#if showGoalLineExtra && goalY !== null}
					<line class="grid-goal" x1={L} x2={R} y1={goalY} y2={goalY} />
				{/if}

				{#each xAxisTicks as tick (tick.label + tick.anchor)}
					<text class="axis-text" x={tick.x} y={H - 6} text-anchor={tick.anchor}>{tick.label}</text>
				{/each}

				{#if hasEvenPaceLine && goalY !== null}
					<line
						class="pace-line"
						x1={xAt(startIso)}
						y1={yAt(0)}
						x2={xAt(endIso)}
						y2={goalY}
					/>
				{/if}

				{#if points.length > 1}
					<path class="verified-path" d={pathD} />
				{/if}

				<circle class="today-dot" cx={todayX} cy={dotY} r="6" />

				{#if (pace.behindBy > 0 || pace.aheadBy > 0) && paceY !== null}
					<line class="bracket-line" x1={todayX} x2={todayX} y1={paceY} y2={dotY} />
					<line class="bracket-line" x1={todayX - 6} x2={todayX + 6} y1={paceY} y2={paceY} />
				{/if}

				{#if gapText && hasEvenPaceLine}
					<text
						class="chart-val"
						x={gapRight ? todayX + 14 : todayX - 14}
						y={gapLabelY}
						text-anchor={gapRight ? 'start' : 'end'}
					>
						{gapText}
					</text>
				{/if}

				{#if showToGoBracket && goalY !== null && pace.toGo !== null}
					<line class="leader-line" x1={todayX} x2={R - 4} y1={dotY} y2={dotY} />
					<line class="bracket-line" x1={R - 4} x2={R - 4} y1={goalY + 6} y2={dotY} />
					<line class="bracket-line" x1={R - 10} x2={R} y1={dotY} y2={dotY} />
					<line class="bracket-line" x1={R - 10} x2={R} y1={goalY + 6} y2={goalY + 6} />
					<text class="chart-val" x={R - 16} y={toGoLabelY} text-anchor="end">
						{num(pace.toGo)} to go
					</text>
					{#if pace.perShift > 0}
						<text class="axis-text" x={R - 16} y={toGoLabelY + 17} text-anchor="end">
							about {plural(pace.shiftsNeeded, 'volunteer shift', 'volunteer shifts')}
						</text>
					{/if}
				{/if}

				{#if paceLabelPos}
					<text class="axis-text" x={paceLabelPos.x} y={paceLabelPos.y} text-anchor="end">Even pace</text>
				{/if}

				{#if goalHeadingText && goalY !== null}
					<text class="axis-text" x={L + 4} y={goalY - 7}>{goalHeadingText}</text>
				{/if}

				{#if cursorIdx !== null && activePoint}
					<line
						class="cursor-line"
						x1={xAt(activePoint.date)}
						x2={xAt(activePoint.date)}
						y1={T}
						y2={B}
					/>
					<circle
						class="cursor-dot"
						cx={xAt(activePoint.date)}
						cy={yAt(activePoint.verified)}
						r="5"
					/>
				{/if}
			</svg>
		</div>

		<p class="sr" role="status" aria-live="polite">{srAnnouncement}</p>

		{#if history.startWords}
			<p class="history-note quiet">
				History starts on {history.startWords}.{#if history.undatedNote}{' '}{history.undatedNote}{/if}
			</p>
		{/if}

		<details class="camp-details" use:settle>
			<summary class="next-link">Show the Numbers</summary>
			<div class="table-wrap">
				<table class="camp-table">
					<thead>
						<tr>
							<th scope="col">Day</th>
							<th scope="col" class="r">Verified So Far</th>
							{#if hasAnyEvenPace}
								<th scope="col" class="r">Even Pace</th>
							{/if}
						</tr>
					</thead>
					<tbody>
						{#each points as pt (pt.date)}
							<tr class:is-recent={pt.recent}>
								<th scope="row">
									{pt.label}
									{#if pt.recent}<span class="row-recent quiet">Last 7 days</span>{/if}
								</th>
								<td class="r">{num(pt.verified)}</td>
								{#if hasAnyEvenPace}
									<td class="r">{pt.evenPace !== null ? num(pt.evenPace) : 'Not set'}</td>
								{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</details>
	{:else}
		<div class="chart-empty">
			<p class="chart-empty-lead">
				{#if totals.verified === null}
					Nobody has entered a signature checker’s result yet.
				{:else}
					Verified signatures have no dates on record yet, so no daily graph can be drawn.
				{/if}
			</p>
			{#if history.undatedNote}
				<p class="quiet">{history.undatedNote}</p>
			{/if}
		</div>
	{/if}
</section>

<style>
	.camp-chart {
		min-width: 0;
	}
	.camp-readout {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-4);
		margin-bottom: var(--space-2);
		font-size: var(--fs-label);
		font-variant-numeric: tabular-nums;
		color: var(--text-muted);
	}
	.camp-readout b {
		min-width: 7rem;
		font-weight: 600;
		color: var(--text);
	}
	.camp-readout span {
		min-width: 5.5rem;
	}
	.readout-recent {
		color: var(--next-action-deep);
		font-weight: 600;
	}
	.camp-chart-stage {
		position: relative;
		width: 100%;
	}
	.camp-chart-stage svg {
		display: block;
		width: 100%;
		height: auto;
		overflow: visible;
	}
	.camp-chart-stage svg:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 4px;
		border-radius: var(--radius-key);
	}
	.recent-band {
		fill: var(--section-150);
		fill-opacity: 0.65;
	}
	.recent-label {
		font-family: var(--font);
		font-size: var(--fs-label);
		fill: var(--text-muted);
	}
	.grid-line {
		stroke: var(--next-row);
		stroke-width: 1;
	}
	.grid-goal {
		stroke: var(--border);
		stroke-width: 1;
	}
	.pace-line {
		stroke: var(--text-muted);
		stroke-width: 1.5;
		stroke-dasharray: 5 5;
	}
	.verified-path {
		fill: none;
		stroke: var(--next-action-deep);
		stroke-width: 3;
		stroke-linejoin: round;
		stroke-linecap: round;
	}
	.today-dot {
		fill: var(--next-action-deep);
		stroke: var(--section-100);
		stroke-width: 2;
	}
	.bracket-line {
		stroke: var(--text);
		stroke-width: 2;
	}
	.leader-line {
		stroke: var(--border);
		stroke-width: 1;
		stroke-dasharray: 2 5;
	}
	.cursor-line {
		stroke: var(--text-muted);
		stroke-width: 1;
	}
	.cursor-dot {
		fill: var(--text);
		stroke: var(--section-100);
		stroke-width: 2;
	}
	.axis-text {
		font-family: var(--font);
		font-size: var(--fs-label);
		fill: var(--text-muted);
	}
	.chart-val {
		font-family: var(--font);
		font-size: var(--fs-body);
		font-weight: 600;
		fill: var(--text);
	}
	.history-note {
		margin-top: var(--space-1);
		font-size: var(--fs-label);
	}
	.camp-details {
		margin-top: var(--space-2);
	}
	.camp-details summary {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		padding: 0;
		font-weight: 600;
		list-style: none;
		background: transparent;
		background-image: none;
		border: 0;
		border-radius: 0;
		box-shadow: none;
		color: var(--text);
	}
	.camp-details summary::-webkit-details-marker {
		display: none;
	}
	.camp-details summary::after {
		content: none;
		display: none;
	}
	.camp-details summary:hover,
	.camp-details summary:active,
	.camp-details[open] > summary {
		background: transparent;
		background-image: none;
		box-shadow: none;
	}
	.table-wrap {
		overflow-x: auto;
		padding-top: var(--space-2);
	}
	.camp-table {
		border-collapse: collapse;
		font-size: var(--fs-label);
		font-variant-numeric: tabular-nums;
	}
	.camp-table th,
	.camp-table td {
		padding: var(--space-1) var(--space-4) var(--space-1) 0;
		text-align: start;
		border-bottom: 1px solid var(--next-row);
	}
	.camp-table thead th {
		color: var(--text-muted);
		font-weight: 600;
	}
	.camp-table tbody th {
		font-weight: 400;
	}
	.camp-table tbody tr.is-recent {
		background: color-mix(in srgb, var(--section-150) 55%, transparent);
	}
	.camp-table .r {
		text-align: end;
		padding-inline-end: var(--space-3);
	}
	.row-recent {
		display: inline-block;
		white-space: nowrap;
		margin-inline-start: var(--space-2);
		font-size: var(--fs-label);
	}
	@media (max-width: 520px) {
		.row-recent {
			display: block;
			margin-inline-start: 0;
		}
	}
	.chart-empty {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
	}
	.chart-empty-lead {
		font-weight: 600;
		color: var(--text);
	}
</style>
