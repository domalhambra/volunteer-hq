<script lang="ts">
	import type { PageProps } from './$types';
	import Marks from '../../../lib/components/Marks.svelte';
	import { whenWords } from '../../../lib/schedule/dates';
	let { data }: PageProps = $props();
	const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
</script>

<svelte:head>
	<title>Places | Volunteer HQ</title>
</svelte:head>

<main class="wide">
	<div class="row">
		<div style="flex: 1 1 20rem">
			<h1>Places</h1>
			<p class="lead">
				Where your volunteers go. {data.regular} regular {data.regular === 1 ? 'place' : 'places'} and {data.events} one-time
				{data.events === 1 ? 'event' : 'events'}.
			</p>
		</div>
		{#if data.moved}<a class="button" href="/places/new">Add a place</a>{/if}
	</div>
	<form method="GET" class="row">
		<label for="q">Find a place</label>
		<input id="q" type="search" name="q" value={data.q} style="flex: 1 1 16rem" />
		<button class="ghost" type="submit">Find</button>
	</form>
	<p class="quiet">A dot is a person booked. A dashed dot is pencilled in. A ring is an open spot.</p>
	{#if !data.moved}
		<p class="quiet">To add or change a place, change the Locations or Events tab in the workbook.</p>
	{/if}
	<ul class="plain">
		{#each data.places as p (p.key)}
			<li class="card place">
				<div style="flex: 1 1 18rem">
					<a href={`/places/${encodeURIComponent(p.key)}`}><strong class="name">{p.name}</strong></a>
					{#if p.kind === 'event'}<span class="quiet"> One-time event</span>{/if}
					{#if p.private}<span class="pill gap">Private</span>{/if}
					<p class="quiet">{[p.address, p.area].filter(Boolean).join(' · ')}{p.private ? ' · Volunteers do not see this one' : ''}</p>
					<p>{p.pattern}</p>
				</div>
				<div style="flex: 1 1 14rem">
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
			<li class="card">No places yet.</li>
		{/each}
	</ul>
</main>

<style>
	.place {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
	}
	.name {
		font-size: 1.25rem;
	}
</style>
