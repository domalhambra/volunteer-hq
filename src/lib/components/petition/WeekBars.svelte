<script lang="ts">
	import type { Next7Day } from '../../schedule/petitionWords';
	import { dayWords, weekdayWords } from '../../schedule/dates';
	import { niceTop, num, r1, ratio } from './scale';

	type Props = { days: Next7Day[]; needed: number | null };
	let { days, needed }: Props = $props();

	const X0 = 56;
	const X1 = 472;
	const BASE = 220;
	const TOP = 20;
	const BAR = 28;

	const line = $derived(needed !== null && needed > 0 ? needed : null);
	const axis = $derived(niceTop(Math.max(1, line ?? 0, ...days.map((d) => d.booked + d.ifFill)), 4));
	const grid = $derived(Array.from({ length: Math.round(axis.top / axis.step) + 1 }, (_, i) => i * axis.step));
	const y = (v: number) => r1(BASE - ratio(v, axis.top) * (BASE - TOP));
	const slot = $derived((X1 - X0) / Math.max(1, days.length));

	// Each day: the booked part from the base up, the open-spots part right on top of it, the same width.
	const bars = $derived(
		days.map((d, i) => {
			const x = r1(X0 + slot * i + (slot - BAR) / 2);
			const solidTop = y(d.booked);
			const paleH = r1(ratio(d.ifFill, axis.top) * (BASE - TOP));
			const paleTop = r1(solidTop - paleH);
			return { d, x, solidTop, solidH: r1(BASE - solidTop), paleTop, paleH };
		})
	);

	const label = $derived.by(() => {
		let out = `Signatures expected each day for the next 7 days from booked shifts${line !== null ? `, against the ${num(line)} a day needed` : ''}. `;
		out += days.map((d) => `${weekdayWords(d.date)} ${num(d.booked)}`).join(', ') + '.';
		if (line !== null) {
			const above = days.filter((d) => d.booked >= line).map((d) => weekdayWords(d.date));
			const below = days.filter((d) => d.booked < line).map((d) => weekdayWords(d.date));
			if (above.length) out += ` At or above the line: ${above.join(', ')}.`;
			if (below.length) out += ` Below it: ${below.join(', ')}.`;
		}
		return out;
	});
</script>

<ul class="keys">
	<li><svg aria-hidden="true" width="18" height="18"><rect class="booked" x="1" y="1" width="16" height="16" /></svg>Booked</li>
	<li><svg aria-hidden="true" width="18" height="18"><rect class="fill edged" x="1" y="1" width="16" height="16" /></svg>If the open spots fill</li>
</ul>
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="frame-scroll" tabindex="0" role="region" aria-label="Chart of signatures booked by day, next 7 days"><svg class="chart" role="img" viewBox="0 0 560 252" aria-label={label}>
	{#each grid as g (g)}
		<line class={g === 0 ? 'base' : 'grid'} x1={X0} y1={y(g)} x2={X1} y2={y(g)} />
		<text class="t" x="48" y={y(g) + 5} text-anchor="end">{num(g)}</text>
	{/each}
	{#each bars as b (b.d.date)}
		<g>
			<title>{dayWords(b.d.date)}: about {num(b.d.booked)} from booked shifts, {num(b.d.ifFill)} more if the open spots fill</title>
			{#if b.solidH > 0}<rect class="booked" x={b.x} y={b.solidTop} width={BAR} height={b.solidH} />{/if}
			{#if b.paleH > 0}
				<rect class="fill" x={b.x} y={b.paleTop} width={BAR} height={b.paleH} />
				<path class="fill-edge" d={`M${r1(b.x + 0.5)} ${b.solidTop} V${r1(b.paleTop + 0.5)} H${r1(b.x + BAR - 0.5)} V${b.solidTop}`} />
			{/if}
			<text class="t b" x={r1(b.x + BAR / 2)} y="242" text-anchor="middle">{dayWords(b.d.date)}</text>
		</g>
	{/each}
	{#if line !== null}
		<line class="needed" x1={X0} y1={y(line)} x2={X1} y2={y(line)}><title>{num(line)} a day needed</title></line>
		<text class="v" x="480" y={y(line) - 2}>{num(line)} a day</text>
		<text class="t" x="480" y={y(line) + 15}>needed</text>
	{/if}
</svg></div>
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="scroll" tabindex="0" role="region" aria-label="Table of signatures booked by day, next 7 days">
	<table class="daytable">
		<thead><tr><td></td>{#each days as d (d.date)}<th scope="col">{dayWords(d.date)}</th>{/each}</tr></thead>
		<tbody>
			<tr><th scope="row">Booked</th>{#each days as d (d.date)}<td>{num(d.booked)}</td>{/each}</tr>
			<tr><th scope="row">If spots fill</th>{#each days as d (d.date)}<td>+{num(d.ifFill)}</td>{/each}</tr>
		</tbody>
	</table>
</div>

<style>
	/* Drawn no smaller than its viewBox, so its 15-unit labels stay 15px or more; a narrow card scrolls it. */
	.frame-scroll { overflow-x: auto; }
	.chart { width: 100%; min-width: 560px; height: auto; display: block; max-width: 52rem; }
	.keys { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--gap-row); }
	.keys li { display: inline-flex; align-items: center; gap: var(--space-2); }
	.grid { stroke: var(--section-200); }
	.base { stroke: var(--section-300); }
	.booked { fill: var(--accent-fill); }
	.fill { fill: var(--azurite-wash); }
	.edged { stroke: var(--accent-fill); stroke-width: 1; }
	.fill-edge { fill: none; stroke: var(--accent-fill); stroke-width: 1; }
	.needed { stroke: var(--text-strong); stroke-width: 2; }
	.t { font-size: var(--fs-label); fill: var(--text-muted); }
	.t.b { font-weight: 700; fill: var(--text); }
	.v { font-size: var(--fs-label); font-weight: 700; fill: var(--text); }
	.scroll { overflow-x: auto; }
	.daytable { font-size: var(--fs-label); }
	.daytable th, .daytable td { text-align: right; padding: var(--space-1); }
	.daytable th[scope='row'] { text-align: left; white-space: nowrap; }
</style>
