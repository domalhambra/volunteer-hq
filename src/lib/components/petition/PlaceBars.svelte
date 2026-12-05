<script lang="ts">
	import { r1, ratio } from './scale';

	type Place = { name: string; average: number; shifts: number };
	type Props = { places: Place[]; top?: number };
	let { places, top = 6 }: Props = $props();

	const shown = $derived(places.slice(0, top));
	const max = $derived(Math.max(0, ...shown.map((p) => p.average)));
	const shifts = (n: number) => `${n} ${n === 1 ? 'shift' : 'shifts'}`;

	const label = $derived(`Signatures per volunteer per shift, ${places.length > shown.length ? `top ${shown.length} places` : 'by place'}`);
	const tableLink = $derived(places.length === 1 ? 'See the place as a table' : `See all ${places.length} places as a table`);
</script>

<p class="quiet">
	Signatures per volunteer per shift{places.length > shown.length ? `, the top ${shown.length} places` : ', by place'}.
</p>
<ul class="bars" aria-label={label}>
	{#each shown as p, i (i)}
		<li>
			<span class="bar-name">{p.name}</span>
			<span class="bar-track"><span class="bar-fill" style={`width:${r1(ratio(p.average, max) * 100)}%`}></span></span>
			<span class="bar-v">{p.average}</span>
			<span class="quiet bar-n">{shifts(p.shifts)}</span>
		</li>
	{/each}
</ul>
<details>
	<summary>{tableLink}</summary>
	<table>
		<thead><tr><th scope="col">Place</th><th scope="col">Per volunteer per shift</th><th scope="col">Shifts counted</th></tr></thead>
		<tbody>{#each places as p, i (i)}<tr><td>{p.name}</td><td>{p.average}</td><td>{p.shifts}</td></tr>{/each}</tbody>
	</table>
</details>

<style>
	/* The name, a bar sized by share of the largest count, the count, the shifts. Nothing scrolls sideways. */
	.bars { list-style: none; margin: 0; padding: 0; }
	.bars li { display: grid; grid-template-columns: minmax(8rem, 14rem) minmax(0, 1fr) 3.2em 5.5em; align-items: center; gap: var(--space-1) var(--space-3); padding: var(--space-1) 0; }
	.bar-name { overflow-wrap: anywhere; }
	.bar-track { height: 18px; background: var(--well); border-radius: 4px; box-shadow: var(--inset); overflow: hidden; }
	.bar-fill { display: block; height: 100%; background: var(--accent-fill); border-radius: 4px; }
	.bar-v { font-weight: 700; text-align: right; }
	@media (max-width: 599px) {
		.bars li { grid-template-columns: minmax(0, 1fr) 3.2em; row-gap: 0; }
		.bar-name { grid-column: 1 / -1; }
		.bar-n { display: none; }
	}
</style>
