<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import { dayWords, shortDateWords, timeWords } from '../../../../lib/schedule/dates';
	import { priorityPrefix } from '../../../../lib/schedule/priorities';
	import { shown } from '../../../../lib/pages';

	let { data }: PageProps = $props();
	const link = (key: string) => `/refill?shift=${encodeURIComponent(key)}`;
	/** Dark green: someone ticked that day free. Light green: usual days only. Red: nobody. */
	const state = (c: { ticked: number; usual: number }) => (c.ticked ? 'state-sure' : c.usual ? 'state-ready' : 'state-act');
	const free = (c: { ticked: number; usual: number }) =>
		c.ticked + c.usual === 0 ? 'nobody free' : `${c.ticked ? `${c.ticked} ✓` : ''}${c.ticked && c.usual ? ' + ' : ''}${c.usual ? `${c.usual} usual` : ''}`;
	const weekend = (iso: string) => ['Sat', 'Sun'].includes(dayWords(iso).split(' ')[0]);
</script>

<svelte:head>
	<title>Open spots | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	<div class="head">
		<div class="head-title">
			<p class="quiet">{shortDateWords(data.days[0])} to {shortDateWords(data.days[data.days.length - 1])}</p>
			<h1>Open spots, the next 14 days</h1>
		</div>
		<div class="tools">
			{#if shown('people', data.frame?.hidden)}<Button variant="action" href="/people/call">Who to call</Button>{/if}
			<Button variant="quiet" href="/schedule?zoom=28">The calendar</Button>
		</div>
	</div>

	<p class="lead">
		{data.openSpots} open {data.openSpots === 1 ? 'spot' : 'spots'} at {data.rows.length} {data.rows.length === 1 ? 'place' : 'places'}.
		{#if data.nobodyFree}<strong class="danger">{data.nobodyFree} {data.nobodyFree === 1 ? 'has' : 'have'} nobody marked free:</strong> ask wider, or ask people which days they are free.{:else}Every open spot has someone who could go.{/if}
	</p>

	<p class="legend label">
		<span class="key-chip state-sure">2 ✓</span> ticked free that day on Availability
		<span class="key-chip state-ready">3 usual</span> it is one of their usual days
		<span class="key-chip state-act">nobody free</span> nobody marked free
		★ priority on that day · ◆ priority place. Tap a spot to see who fits.
	</p>

	{#if data.rows.length === 0}
		<p class="paper card">No open spots in the next 14 days.</p>
	{:else}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div class="scroll" tabindex="0" role="region" aria-label="Open spots by place and day">
			<table class="paper">
				<thead>
					<tr>
						<th scope="col" class="place">Place</th>
						{#each data.days as d (d)}
							<th scope="col" class:wkend={weekend(d)} class:today={d === data.today}>{dayWords(d)}</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each data.rows as r (r.key)}
						<tr>
							<th scope="row" class="place">{priorityPrefix(r.priority ?? (r.star ? 'star' : null))}{r.name}{#if r.quadrant}<span class="quiet label"> {r.quadrant}</span>{/if}</th>
							{#each data.days as d (d)}
								<td class:wkend={weekend(d)}>
									{#each r.cells.filter((c) => c.date === d) as c (c.shiftKey)}
										<a
											class={`cell ${state(c)}`}
											href={link(c.shiftKey)}
											title={c.names.length ? `Could go: ${c.names.join(', ')}` : 'Nobody marked free'}
										>
											<span class="open">{priorityPrefix(c.priority ?? (c.star ? 'star' : null))}{c.open} open</span>
											<span class="label">{timeWords(c.start, c.end)}</span>
											<span class="label">{free(c)}</span>
										</a>
									{/each}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</main>

<style>
	.scroll {
		overflow-x: auto;
	}
	table {
		border-collapse: separate;
		border-spacing: 0;
		width: max-content;
		min-width: 100%;
	}
	th,
	td {
		border-top: 1px solid var(--rule);
		padding: var(--space-1);
		vertical-align: top;
		text-align: left;
	}
	thead th {
		font-size: var(--fs-label);
		border-top: 0;
		white-space: nowrap;
	}
	thead th.today {
		color: var(--link-hover);
		text-decoration: underline;
	}
	.place {
		position: sticky;
		left: 0;
		background: var(--paper);
		min-width: 12rem;
		max-width: 16rem;
		font-weight: 700;
	}
	td {
		min-width: 6.5rem;
	}
	.wkend {
		background: var(--section-050);
	}
	.cell {
		display: flex;
		flex-direction: column;
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-key);
		text-decoration: none;
		min-height: var(--control-min);
		margin-bottom: var(--space-1);
	}
	.cell:hover {
		text-decoration: underline;
	}
	.open {
		font-weight: 700;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.key-chip {
		padding: 0 var(--space-2);
		border-radius: var(--radius-key);
		font-weight: 700;
	}
	.danger {
		color: var(--danger);
	}
</style>
