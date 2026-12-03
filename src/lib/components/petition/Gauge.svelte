<script lang="ts">
	import type { Snippet } from 'svelte';
	import { niceStep, num, r1, ratio } from './scale';

	type Props = {
		goal: number;
		validated: number;
		/** Turned in and not yet checked. */
		turnedIn: number;
		/** Still with volunteers, by their own estimate. */
		withVolunteers: number;
		onPaceToday: number | null;
		/** More legend lines after the four counts. */
		children?: Snippet;
	};
	let { goal, validated, turnedIn, withVolunteers, onPaceToday, children }: Props = $props();

	const X = 20;
	const W = 760;
	const scale = $derived(ratio(W, goal));
	const total = $derived(Math.max(0, goal));
	const toCollect = $derived(Math.max(0, goal - validated - turnedIn - withVolunteers));
	// Each part is cut to what the goal has room for, so the four parts fill the bar exactly.
	const parts = $derived.by(() => {
		const v = Math.min(Math.max(0, validated), total);
		const t = Math.min(Math.max(0, turnedIn), total - v);
		const o = Math.min(Math.max(0, withVolunteers), total - v - t);
		const wV = r1(v * scale);
		const wT = r1(t * scale);
		const wO = r1(o * scale);
		return [
			{ cls: 'valid', x: X, w: wV, title: `Validated: ${num(validated)}` },
			{ cls: 'turned', x: r1(X + wV), w: wT, title: `Turned in, not yet checked: ${num(turnedIn)}` },
			{ cls: 'out', x: r1(X + wV + wT), w: wO, title: `Still with volunteers, their estimate: about ${num(withVolunteers)}` },
			{ cls: 'rest', x: r1(X + wV + wT + wO), w: r1(W - wV - wT - wO), title: `Still to collect: ${num(toCollect)}` }
		];
	});
	const outEnd = $derived(parts[2].x + parts[2].w);

	const ticks = $derived.by(() => {
		if (!(goal > 0)) return [];
		const step = niceStep(goal, 5);
		const out: number[] = [];
		for (let t = 0; t < goal - step * 0.4; t += step) out.push(t);
		out.push(goal);
		return out.map((t, i) => ({ v: t, x: r1(X + t * scale), anchor: i === 0 ? 'start' : i === out.length - 1 ? 'end' : 'middle' }));
	});

	const notch = $derived.by(() => {
		if (onPaceToday === null || !(goal > 0)) return null;
		const x = r1(X + Math.min(Math.max(0, onPaceToday), goal) * scale);
		return { x, anchor: x < 110 ? 'start' : x > 690 ? 'end' : 'middle' };
	});

	const label = $derived(
		`Progress to ${num(goal)} signatures: ${num(validated)} validated, ${num(turnedIn)} turned in and not yet checked, about ${num(withVolunteers)} still with volunteers, ${num(toCollect)} still to collect.` +
			(onPaceToday !== null ? ` On pace today would be ${num(onPaceToday)}.` : '')
	);
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="frame-scroll" tabindex="0" role="region" aria-label="Gauge of signatures in hand against the goal"><svg class="gauge" role="img" viewBox="0 0 800 108" aria-label={label}>
	<defs><clipPath id="gauge-clip"><rect x={X} y="34" width={W} height="30" rx="6" /></clipPath></defs>
	<g clip-path="url(#gauge-clip)">
		{#each parts as p (p.cls)}
			<rect class="seg {p.cls}" x={p.x} y="34" width={p.w} height="30"><title>{p.title}</title></rect>
		{/each}
		{#if parts[2].w > 0}<line class="edge" x1={outEnd} y1="34" x2={outEnd} y2="64" />{/if}
	</g>
	<rect class="frame" x={X} y="34" width={W} height="30" rx="6" />
	{#each ticks as t (t.v)}
		<line class="tick" x1={t.x} y1="64" x2={t.x} y2="70" />
		<text class="t" x={t.x} y="92" text-anchor={t.anchor}>{num(t.v)}</text>
	{/each}
	{#if notch}
		<path class="notch" d={`M${r1(notch.x - 7)} 22 L${r1(notch.x + 7)} 22 L${notch.x} 31 Z`} />
		<line class="notch-line" x1={notch.x} y1="31" x2={notch.x} y2="67" />
		<text class="v" x={notch.x} y="15" text-anchor={notch.anchor}>On pace today: {num(onPaceToday ?? 0)}</text>
	{/if}
</svg></div>
<ul class="legend">
	<li><svg class="sw" aria-hidden="true" viewBox="0 0 18 18" width="18" height="18"><rect class="seg valid" x="1" y="1" width="16" height="16" rx="3" /></svg><span>Validated</span><strong>{num(validated)}</strong></li>
	<li><svg class="sw" aria-hidden="true" viewBox="0 0 18 18" width="18" height="18"><rect class="seg turned" x="1" y="1" width="16" height="16" rx="3" /></svg><span>Turned in, not yet checked</span><strong>{num(turnedIn)}</strong></li>
	<li><svg class="sw" aria-hidden="true" viewBox="0 0 18 18" width="18" height="18"><rect class="seg out edged" x="1" y="1" width="16" height="16" rx="3" /></svg><span>Still with volunteers, their estimate</span><strong>{num(withVolunteers)}</strong></li>
	<li><svg class="sw" aria-hidden="true" viewBox="0 0 18 18" width="18" height="18"><rect class="seg rest framed" x="1" y="1" width="16" height="16" rx="3" /></svg><span>Still to collect</span><strong>{num(toCollect)}</strong></li>
	{@render children?.()}
</ul>

<style>
	/* Drawn no smaller than its viewBox, so its 15-unit labels stay 15px or more; a narrow card scrolls it. */
	.frame-scroll { overflow-x: auto; }
	.gauge { width: 100%; min-width: 800px; height: auto; display: block; }
	.valid { fill: var(--link-hover); }
	.turned { fill: var(--accent-fill); }
	.out { fill: var(--azurite-wash); }
	.rest { fill: var(--surface-raised); }
	.edged { stroke: var(--accent-fill); stroke-width: 1; }
	.framed { stroke: var(--border); stroke-width: 1; }
	.edge { stroke: var(--accent-fill); stroke-width: 1.5; }
	.frame { fill: none; stroke: var(--border); stroke-width: 1; }
	.tick { stroke: var(--border); }
	.notch { fill: var(--text-strong); }
	.notch-line { stroke: var(--text-strong); stroke-width: 2; }
	.t { font-size: var(--fs-label); fill: var(--text-muted); }
	.v { font-size: var(--fs-body); font-weight: 700; fill: var(--text); }
	.legend { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--gap-row); }
	.legend :global(li) { display: inline-flex; align-items: center; gap: var(--space-2); }
	.sw { flex: none; }
	.legend strong { white-space: nowrap; }
</style>
