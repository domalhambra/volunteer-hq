<script lang="ts">
	import type { PageProps } from './$types';
	import LocationList from '../../../../../lib/next/locations/LocationList.svelte';
	import LocationResults from '../../../../../lib/next/locations/LocationResults.svelte';

	let { data }: PageProps = $props();
	const pageTitle = $derived(
		data.locations.tab === 'results'
			? 'Results by Location · Volunteer HQ'
			: data.locations.tab === 'oneoff'
				? 'One-Off Locations · Volunteer HQ'
				: 'Recurring Locations · Volunteer HQ'
	);
</script>

<svelte:head>
	<title>{pageTitle}</title>
</svelte:head>

<main class="wrap locs-main">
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
</style>
