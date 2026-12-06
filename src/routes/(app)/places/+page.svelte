<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import Marks from '../../../lib/components/Marks.svelte';
	import SwitchBank from '../../../lib/components/SwitchBank.svelte';
	import { whenWords } from '../../../lib/schedule/dates';
	import { placeAnchor } from '../../../lib/schedule/placeAnchor';
	import { withFrom } from '../../../lib/components/jobLink';
	let { data }: PageProps = $props();
	const kindHref = (kind: string) => {
		const q = new URLSearchParams();
		if (kind !== 'all') q.set('kind', kind);
		if (data.q) q.set('q', data.q);
		const s = q.toString();
		return s ? `/places?${s}` : '/places';
	};
	const kinds = $derived(
		([['all', 'All'], ['places', 'Regular places'], ['events', 'One-time events']] as const).map(([k, label]) => ({
			href: kindHref(k),
			label,
			count: data.counts[k],
			current: data.kind === k
		}))
	);
	const none = $derived(data.kind === 'events' ? 'one-time events' : data.kind === 'places' ? 'regular places' : 'places');
	const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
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
		<SwitchBank label="Which places to show" items={kinds} />
		<form method="GET" class="find grow" role="search">
			{#if data.kind !== 'all'}<input type="hidden" name="kind" value={data.kind} />{/if}
			<label for="q" class="sr">Find a place</label>
			<input id="q" type="search" name="q" value={data.q} placeholder="Find a place" />
			<Button variant="action">Find</Button>
		</form>
	</div>
	<p class="quiet">A dot is a person booked. A dashed dot is tentative. A ring is an open spot.</p>
	{#if !data.moved}
		<p class="quiet">To add or change a place, change the Places tab in the workbook.</p>
	{/if}
	<ul class="paper list" aria-label="Places">
		{#each data.places as p (p.key)}
			<li class="place">
				<div>
					<a href={`/places/${encodeURIComponent(p.key)}`}><strong>{p.name}</strong></a>
					{#if p.kind === 'event'}<span class="quiet"> One-time event</span>{/if}
					{#if p.private}<span class="pill gap">Private</span>{/if}
					<p class="quiet">{[p.address, p.area].filter(Boolean).join(' · ')}{p.private ? ' · Volunteers do not see this one' : ''}</p>
					{#if p.lines.length}
						<dl class="hours">
							{#each p.lines as l (l.time + l.days)}<dt>{l.time}</dt><dd>{l.days}</dd>{/each}
						</dl>
					{:else}
						<p>{p.pattern}</p>
					{/if}
				</div>
				<div>
					{#if p.next}
						<Marks
							booked={p.next.people.filter((x) => x.state !== 'pencilled').length}
							pencilled={p.next.people.filter((x) => x.state === 'pencilled').length}
							open={p.next.open}
						/>
						<p>
							<a href={`/schedule?day=${p.next.date}#${placeAnchor(p.key)}`}
								>{cap(whenWords(p.next.date, data.today))}: {p.next.open === 0
									? 'full'
									: `${p.next.open} ${p.next.open === 1 ? 'spot' : 'spots'} open`}</a
							>
						</p>
					{:else if data.moved && p.kind === 'place'}
						<p class="quiet">
							No shifts coming up. <a href={withFrom(`/places/${encodeURIComponent(p.key)}?edit=1`, '/places')} data-job>Add days and times</a>
						</p>
					{:else if data.moved}
						<p class="quiet">No shifts coming up</p>
					{:else}
						<p class="quiet">No shifts coming up. Add shifts in the workbook.</p>
					{/if}
				</div>
			</li>
		{:else}
			<li>{data.q ? `No ${none} match "${data.q}".` : data.kind === 'all' ? 'No places yet.' : `No ${none} yet.`}</li>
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
