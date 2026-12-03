<script lang="ts">
	import { addDays, daysBetween, monthDayWords, shortDateWords } from '../../schedule/dates';
	import { niceTop, num, r1, ratio } from './scale';

	type Props = {
		/** In hand at the end of each week, the last entry today. */
		history: { date: string; inHand: number }[];
		goal: number;
		byDate: string | null;
		/** The pace of the last 14 days, a day. */
		held: number;
		/** The pace that reaches the goal on the date, a day. */
		needed: number | null;
	};
	let { history, goal, byDate, held, needed }: Props = $props();

	const X0 = 56;
	const X1 = 430;
	const BASE = 284;
	const TOP = 18;

	const last = $derived(history[history.length - 1] ?? { date: '', inHand: 0 });
	const today = $derived(last.date);
	const inHand = $derived(last.inHand);
	const start = $derived(history[0]?.date ?? today);
	const end = $derived(byDate && byDate > today ? byDate : today);
	const span = $derived(Math.max(1, daysBetween(start, end)));
	const daysLeft = $derived(Math.max(0, daysBetween(today, end)));
	const projected = $derived(Math.round(inHand + Math.max(0, held) * daysLeft));
	const drawsAhead = $derived(!!byDate && byDate > today);
	const axis = $derived(niceTop(Math.max(goal, drawsAhead ? projected : 0, ...history.map((h) => h.inHand), 1), 6));

	const x = (d: string) => r1(X0 + ratio(daysBetween(start, d), span) * (X1 - X0));
	const y = (v: number) => r1(BASE - ratio(v, axis.top) * (BASE - TOP));

	const grid = $derived(Array.from({ length: Math.round(axis.top / axis.step) + 1 }, (_, i) => i * axis.step));

	// Date labels: today and the date first, then the start, then month starts, none crowding another.
	const dateLabels = $derived.by(() => {
		const want: { at: string; words: string; strong?: boolean }[] = [{ at: today, words: 'Today', strong: true }];
		if (end !== today) want.push({ at: end, words: shortDateWords(end) });
		if (start !== today) want.push({ at: start, words: shortDateWords(start) });
		for (let d = `${start.slice(0, 8)}01`; d < end; d = addDays(`${d.slice(0, 8)}01`, 32).slice(0, 8) + '01')
			if (d > start) want.push({ at: d, words: shortDateWords(d) });
		const placed: typeof want = [];
		for (const w of want) if (placed.every((p) => Math.abs(x(p.at) - x(w.at)) >= 48)) placed.push(w);
		return placed;
	});

	const reachDate = $derived(goal > inHand && held > 0 ? addDays(today, Math.ceil((goal - inHand) / held)) : null);

	// The two end labels, kept apart so they never sit on each other.
	const ends = $derived.by(() => {
		const pY = y(projected);
		const gY = y(goal);
		if (Math.abs(pY - gY) >= 34) return { pY, gY };
		return pY <= gY ? { pY, gY: r1(pY + 34) } : { pY: r1(gY + 34), gY };
	});

	const label = $derived.by(() => {
		let out = `Signatures in hand over time. ${num(inHand)} today.`;
		if (drawsAhead && byDate) {
			if (needed !== null && needed > 0) out += ` The pace you need, ${num(needed)} a day, reaches ${num(goal)} on ${monthDayWords(byDate)}.`;
			out += ` The pace you have, ${num(held)} a day,`;
			out += reachDate && reachDate <= byDate ? ` reaches ${num(goal)} on ${monthDayWords(reachDate)} and ${num(projected)} by ${monthDayWords(byDate)}.` : ` gives ${num(projected)} by ${monthDayWords(byDate)}.`;
		}
		return out;
	});
</script>

<ul class="keys">
	<li><svg aria-hidden="true" width="26" height="10"><line class="have" x1="1" y1="5" x2="25" y2="5" /></svg>In hand so far</li>
	{#if drawsAhead}
		<li><svg aria-hidden="true" width="26" height="10"><line class="have dash" x1="1" y1="5" x2="25" y2="5" /></svg>The pace you have, {num(held)} a day</li>
		{#if needed !== null && needed > 0}
			<li><svg aria-hidden="true" width="26" height="10"><line class="need" x1="1" y1="5" x2="25" y2="5" /></svg>The pace you need, {num(needed)} a day</li>
		{/if}
	{/if}
</ul>
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="frame-scroll" tabindex="0" role="region" aria-label="Chart of signatures in hand over time"><svg class="chart" role="img" viewBox="0 0 560 320" aria-label={label}>
	{#each grid as g (g)}
		<line class={g === 0 ? 'base' : 'grid'} x1={X0} y1={y(g)} x2={X1} y2={y(g)} />
		<text class="t" x="48" y={y(g) + 5} text-anchor="end">{num(g)}</text>
	{/each}
	{#each dateLabels as d (d.at)}
		<text class="t" class:b={d.strong} x={x(d.at)} y="306" text-anchor="middle">{d.words}</text>
	{/each}
	<line class="base" x1={x(today)} y1={TOP} x2={x(today)} y2={BASE} />
	{#if drawsAhead && byDate}
		{#if needed !== null && needed > 0}
			<line class="need" x1={x(today)} y1={y(inHand)} x2={x(end)} y2={y(goal)}><title>Pace you need: {num(needed)} a day, to {num(goal)} on {monthDayWords(byDate)}</title></line>
		{/if}
		<line class="have dash" x1={x(today)} y1={y(inHand)} x2={x(end)} y2={y(projected)}><title>Pace you have: {num(held)} a day, to {num(projected)} on {monthDayWords(byDate)}</title></line>
	{/if}
	<polyline class="have" points={history.map((h) => `${x(h.date)},${y(h.inHand)}`).join(' ')} />
	{#each history.slice(0, -1) as h (h.date)}
		<circle class="hit" cx={x(h.date)} cy={y(h.inHand)} r="12"><title>{shortDateWords(h.date)}: {num(h.inHand)} in hand</title></circle>
	{/each}
	<circle class="dot have-dot" cx={x(today)} cy={y(inHand)} r="5" />
	<text class="v" x={x(today) - 10} y={y(inHand) - 10} text-anchor="end">{num(inHand)}</text>
	{#if drawsAhead}
		<circle class="dot need-dot" cx={x(end)} cy={y(goal)} r="5" />
		<circle class="dot have-dot" cx={x(end)} cy={y(projected)} r="5" />
		<text class="v" x={X1 + 10} y={ends.pY + 5}>{num(projected)}</text>
		<text class="t" x={X1 + 10} y={ends.pY + 22}>at this pace</text>
		<text class="v" x={X1 + 10} y={ends.gY + 5}>{num(goal)}</text>
		<text class="t" x={X1 + 10} y={ends.gY + 22}>the goal</text>
	{/if}
</svg></div>

<style>
	/* Drawn no smaller than its viewBox, so its 15-unit labels stay 15px or more; a narrow card scrolls it. */
	.frame-scroll { overflow-x: auto; }
	.chart { width: 100%; min-width: 560px; height: auto; display: block; max-width: 52rem; }
	.keys { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--gap-row); }
	.keys li { display: inline-flex; align-items: center; gap: var(--space-2); }
	.grid { stroke: var(--section-200); }
	.base { stroke: var(--section-300); }
	.have { stroke: var(--accent-fill); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; fill: none; }
	.dash { stroke-dasharray: 2 6; }
	.need { stroke: var(--text-muted); stroke-width: 2.5; stroke-linecap: round; }
	.hit { fill: transparent; }
	.dot { stroke: var(--surface-raised); stroke-width: 2; }
	.have-dot { fill: var(--accent-fill); }
	.need-dot { fill: var(--text-muted); }
	.t { font-size: var(--fs-label); fill: var(--text-muted); }
	.t.b { font-weight: 700; fill: var(--text); }
	.v { font-size: var(--fs-label); font-weight: 700; fill: var(--text); }
</style>
