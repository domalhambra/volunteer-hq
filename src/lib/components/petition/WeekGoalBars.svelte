<script lang="ts">
	import { shortDateWords } from '../../schedule/dates';
	import { niceTop, num, r1, ratio } from './scale';

	type Week = { monday: string; fromShifts: number; fromTyped: number; total: number };
	type Props = { weeks: Week[]; goal: number | null };
	let { weeks, goal }: Props = $props();

	const X0 = 56;
	const X1 = 472;
	const BASE = 220;
	const TOP = 20;
	const BAR = 32;

	const line = $derived(goal !== null && goal > 0 ? goal : null);
	const axis = $derived(niceTop(Math.max(1, line ?? 0, ...weeks.map((w) => Math.max(0, w.total))), 4));
	const grid = $derived(Array.from({ length: Math.round(axis.top / axis.step) + 1 }, (_, i) => i * axis.step));
	const y = (v: number) => r1(BASE - ratio(Math.max(0, v), axis.top) * (BASE - TOP));
	const slot = $derived((X1 - X0) / Math.max(1, weeks.length));

	// From shifts solid from the base, typed counts pale on top; the last bar is this week.
	const bars = $derived(
		weeks.map((w, i) => {
			const x = r1(X0 + slot * i + (slot - BAR) / 2);
			const solidTop = y(w.fromShifts);
			const typedTop = y(Math.max(0, w.fromShifts) + Math.max(0, w.fromTyped));
			return { w, x, solidTop, solidH: r1(BASE - solidTop), typedTop, typedH: r1(solidTop - typedTop), now: i === weeks.length - 1 };
		})
	);

	const label = $derived(
		`Signatures by week${line !== null ? `, against the weekly goal of ${num(line)}` : ''}. ` +
			weeks.map((w) => `Week of ${shortDateWords(w.monday)}: ${num(w.total)}`).join('. ') +
			'.'
	);
</script>

<ul class="keys">
	<li><svg aria-hidden="true" width="18" height="18"><rect class="shifts" x="1" y="1" width="16" height="16" /></svg>From shifts</li>
	<li><svg aria-hidden="true" width="18" height="18"><rect class="typed edged" x="1" y="1" width="16" height="16" /></svg>From counts typed on Home</li>
	{#if line !== null}<li><svg aria-hidden="true" width="18" height="18"><line class="goal" x1="1" y1="9" x2="17" y2="9" /></svg>Weekly goal</li>{/if}
</ul>
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="frame-scroll" tabindex="0" role="region" aria-label="Chart of signatures by week"><svg class="chart" role="img" viewBox="0 0 560 252" aria-label={label}>
	{#each grid as g (g)}
		<line class={g === 0 ? 'base' : 'grid'} x1={X0} y1={y(g)} x2={X1} y2={y(g)} />
		<text class="t" x="48" y={y(g) + 5} text-anchor="end">{num(g)}</text>
	{/each}
	{#each bars as b (b.w.monday)}
		<g>
			<title>Week of {shortDateWords(b.w.monday)}: {num(b.w.total)} ({num(b.w.fromShifts)} from shifts, {num(b.w.fromTyped)} typed)</title>
			{#if b.solidH > 0}<rect class="shifts" x={b.x} y={b.solidTop} width={BAR} height={b.solidH} />{/if}
			{#if b.typedH > 0}<rect class="typed edged" x={b.x} y={b.typedTop} width={BAR} height={b.typedH} />{/if}
			<text class="v" x={r1(b.x + BAR / 2)} y={r1(Math.min(b.typedTop, b.solidTop) - 4)} text-anchor="middle">{num(b.w.total)}</text>
			<text class="t" class:b={b.now} x={r1(b.x + BAR / 2)} y="242" text-anchor="middle">{b.now ? 'This week' : shortDateWords(b.w.monday)}</text>
		</g>
	{/each}
	{#if line !== null}
		<line class="goal" x1={X0} y1={y(line)} x2={X1} y2={y(line)}><title>Weekly goal: {num(line)}</title></line>
		<text class="v" x="480" y={y(line) - 2}>{num(line)}</text>
		<text class="t" x="480" y={y(line) + 15}>a week</text>
	{/if}
</svg></div>

<style>
	.frame-scroll { overflow-x: auto; }
	.chart { width: 100%; min-width: 560px; height: auto; display: block; max-width: 52rem; }
	.keys { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--gap-row); }
	.keys li { display: inline-flex; align-items: center; gap: var(--space-2); }
	.grid { stroke: var(--section-200); }
	.base { stroke: var(--section-300); }
	.shifts { fill: var(--accent-fill); }
	.typed { fill: var(--azurite-wash); }
	.edged { stroke: var(--accent-fill); stroke-width: 1; }
	.goal { stroke: var(--text-strong); stroke-width: 2; stroke-dasharray: 6 4; }
	.t { font-size: var(--fs-label); fill: var(--text-muted); }
	.t.b { font-weight: 700; fill: var(--text); }
	.v { font-size: var(--fs-label); font-weight: 700; fill: var(--text); }
</style>
