<script lang="ts">
	import { r1, ratio } from './scale';

	type Place = { name: string; average: number; shifts: number };
	type Props = { places: Place[]; top?: number };
	let { places, top = 6 }: Props = $props();

	const LABEL = 240;
	const X = 250;
	const MAX_W = 318;
	const ROW = 30;

	const shown = $derived(places.slice(0, top));
	const max = $derived(Math.max(0, ...shown.map((p) => p.average)));
	const height = $derived(shown.length * ROW + 8);
	const short = (name: string) => (name.length > 26 ? `${name.slice(0, 26)}...` : name);
	const shifts = (n: number) => `${n} ${n === 1 ? 'shift' : 'shifts'}`;

	const label = $derived(
		`Signatures per volunteer per shift, ${places.length > shown.length ? `top ${shown.length} places` : 'by place'}. ` +
			shown.map((p) => `${p.name} ${p.average}`).join(', ') +
			'.'
	);
	const tableLink = $derived(places.length === 1 ? 'See the place as a table' : `See all ${places.length} places as a table`);
</script>

<p class="quiet">
	Signatures per volunteer per shift{places.length > shown.length ? `, the top ${shown.length} places` : ', by place'}.
</p>
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="frame-scroll" tabindex="0" role="region" aria-label="Chart of signatures by place"><svg class="chart" role="img" viewBox={`0 0 640 ${height}`} aria-label={label}>
	<line class="base" x1={X} y1="0" x2={X} y2={height} />
	{#each shown as p, i (i)}
		{@const w = r1(ratio(p.average, max) * MAX_W)}
		<g class="row-bar">
			<title>{p.name}: about {p.average} signatures per volunteer per shift, from {shifts(p.shifts)}</title>
			<text class="l" x={LABEL} y={i * ROW + 22} text-anchor="end">{short(p.name)}</text>
			<rect class="place" x={X} y={i * ROW + 9} width={w} height="18" rx="3" />
			<text class="v" x={r1(X + w + 8)} y={i * ROW + 23}>{p.average}</text>
		</g>
	{/each}
</svg></div>
<details>
	<summary>{tableLink}</summary>
	<table>
		<thead><tr><th scope="col">Place</th><th scope="col">Per volunteer per shift</th><th scope="col">Shifts counted</th></tr></thead>
		<tbody>{#each places as p, i (i)}<tr><td>{p.name}</td><td>{p.average}</td><td>{p.shifts}</td></tr>{/each}</tbody>
	</table>
</details>

<style>
	/* Drawn no smaller than its viewBox, so its 15-unit labels stay 15px or more; a narrow card scrolls it. */
	.frame-scroll { overflow-x: auto; }
	.chart { width: 100%; min-width: 640px; height: auto; display: block; max-width: 52rem; }
	.base { stroke: var(--section-300); }
	.place { fill: var(--accent-fill); }
	.l { font-size: var(--fs-label); fill: var(--text); }
	.v { font-size: var(--fs-label); font-weight: 700; fill: var(--text); }
</style>
