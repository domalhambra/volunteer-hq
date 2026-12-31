<script lang="ts">
	import type { PageProps } from './$types';
	import PeopleToolbar from '../../../../lib/next/people/PeopleToolbar.svelte';
	import PeopleGroup from '../../../../lib/next/people/PeopleGroup.svelte';
	import { matchesQuery } from '../../../../lib/next/people/filter';

	let { data }: PageProps = $props();

	let draft = $state<{ base: string; value: string } | null>(null);
	const query = $derived(draft && draft.base === data.people.filters.q ? draft.value : data.people.filters.q);

	function setQuery(value: string) {
		draft = { base: data.people.filters.q, value };
	}

	const searching = $derived(query.trim().length > 0);
	const visibleGroups = $derived.by(() => {
		const trimmed = query.trim();
		if (!trimmed) return data.people.groups;
		return data.people.groups
			.map((group) => {
				const matched = group.people.filter((row) => matchesQuery(row, trimmed));
				return { ...group, count: matched.length, people: matched };
			})
			.filter((group) => group.people.length > 0);
	});
</script>

<svelte:head>
	<title>People · Volunteer HQ</title>
</svelte:head>

<main class="wrap people-main">
	<PeopleToolbar
		filters={data.people.filters}
		wards={data.people.wards}
		{query}
		onQueryChange={setQuery}
		onClear={() => setQuery('')}
	/>

	{#if visibleGroups.length === 0}
		<section class="empty-state">
			<p class="empty-words">
				{data.people.filters.stars
					? 'The trial can’t show priority volunteers yet. VHQ 1.0 doesn’t read the Priority column in the spreadsheet.'
					: 'Nobody matches.'}
			</p>
			<a class="key next-key" href="/next/people" onclick={() => setQuery('')}>
				Clear the Filters
			</a>
		</section>
	{:else}
		<div class="people-groups">
			{#each visibleGroups as group (group.id)}
				<PeopleGroup {group} showAll={searching} />
			{/each}
		</div>
	{/if}
</main>

<style>
	.people-main {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding-top: var(--space-3);
		padding-bottom: var(--space-6);
	}
	.people-groups {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
	}
	.empty-state {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		padding: var(--space-4) 0;
		border-top: 1px solid var(--next-row);
	}
	.empty-words {
		font-size: var(--fs-body);
		color: var(--text-muted);
	}
</style>
