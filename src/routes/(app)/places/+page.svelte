<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import SwitchBank from '../../../lib/components/SwitchBank.svelte';
	import Marks from '../../../lib/components/Marks.svelte';
	import { whenWords } from '../../../lib/schedule/dates';
	let { data }: PageProps = $props();
	const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
	/** The address for a part of town, keeping the search. */
	const href = (part: string) => {
		const q = new URLSearchParams();
		if (part) q.set('part', part);
		if (data.q) q.set('q', data.q);
		const s = q.toString();
		return s ? `/places?${s}` : '/places';
	};
	const parts = $derived([
		{ href: href(''), label: 'All', count: data.total, current: data.part === '' },
		...data.parts.map((x) => ({
			href: href(x.part),
			label: x.part === 'none' ? 'Not set' : x.part,
			count: x.count,
			current: data.part === x.part
		}))
	]);
</script>

<svelte:head>
	<title>Places | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	<div class="head">
		<div class="head-title">
			<h1>Places</h1>
			<p class="lead">
				Where your volunteers go. {data.regular} regular {data.regular === 1 ? 'place' : 'places'} and {data.events} one-time
				{data.events === 1 ? 'event' : 'events'}.
			</p>
		</div>
		{#if data.moved}
			<div class="tools"><Button variant="primary" href="/places/new">Add a place</Button></div>
		{/if}
	</div>
	<div class="filters">
		<SwitchBank label="Which part of town" items={parts} />
		<form method="GET" class="find grow" role="search">
			{#if data.part}<input type="hidden" name="part" value={data.part} />{/if}
			<label for="q" class="sr">Find a place</label>
			<input id="q" type="search" name="q" value={data.q} placeholder="Type a name or a street" />
			<Button variant="action">Find</Button>
		</form>
	</div>
	<p class="quiet">A dot is a person booked. A dashed dot is pencilled in. A ring is an open spot.</p>
	{#if !data.moved}
		<p class="quiet">To add or change a place, change the Locations or Events tab in the workbook.</p>
	{/if}
	<ul class="paper list" aria-label="Places">
		{#each data.places as p (p.key)}
			<li class="place">
				<div>
					<a href={`/places/${encodeURIComponent(p.key)}`}><strong>{p.name}</strong></a>
					{#if p.kind === 'event'}<span class="quiet"> One-time event</span>{/if}
					{#if p.private}<span class="pill gap">Private</span>{/if}
					<p class="quiet">{[p.address, p.area].filter(Boolean).join(' · ')}{p.private ? ' · Volunteers do not see this one' : ''}</p>
					<p>{p.pattern}</p>
				</div>
				<div>
					{#if p.next}
						<Marks
							booked={p.next.people.filter((x) => x.state !== 'pencilled').length}
							pencilled={p.next.people.filter((x) => x.state === 'pencilled').length}
							open={p.next.open}
						/>
						<p>
							{cap(whenWords(p.next.date, data.today))}: {p.next.open === 0
								? 'full'
								: `${p.next.open} ${p.next.open === 1 ? 'spot' : 'spots'} open`}
						</p>
					{:else}
						<p class="quiet">No shifts coming up</p>
					{/if}
				</div>
			</li>
		{:else}
			<li>No places yet.</li>
		{/each}
	</ul>
</main>

<style>
	.place {
		display: grid;
		grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
		gap: var(--space-2) var(--gap-row);
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--gap-item) var(--gap-row);
	}
	.find {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		max-width: 32rem;
	}
	.find input {
		flex: 1 1 16rem;
	}
	@media (max-width: 699px) {
		.place {
			grid-template-columns: 1fr;
		}
	}
</style>
