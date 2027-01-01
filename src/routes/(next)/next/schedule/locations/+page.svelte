<script lang="ts">
	import type { PageProps } from './$types';
	import LocationList from '../../../../../lib/next/locations/LocationList.svelte';
	import LocationResults from '../../../../../lib/next/locations/LocationResults.svelte';

	let { data }: PageProps = $props();
	const heading = $derived(
		data.locations.tab === 'results'
			? 'Results by Location'
			: data.locations.tab === 'oneoff'
				? 'One-Off Locations'
				: 'Recurring Locations'
	);
	const pageTitle = $derived(`${heading} · Volunteer HQ`);
</script>

<svelte:head>
	<title>{pageTitle}</title>
</svelte:head>

<main class="wrap locs-main">
	<h1 class="sr">{heading}</h1>
	{#if data.locations.tab === 'results'}
		<LocationResults data={data.locations} />
	{:else}
		<LocationList data={data.locations} />
	{/if}
</main>

<style>
	.locs-main {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding-top: var(--space-3);
		padding-bottom: var(--space-6);
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
</style>
