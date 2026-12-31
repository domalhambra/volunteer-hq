<script lang="ts">
	import type { PageProps } from './$types';
	import BookPanel from '../../../../../../lib/next/forms/BookPanel.svelte';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Book a Shift for {data.shifts.person.name} | Volunteer HQ</title>
</svelte:head>

<main class="wrap book-page">
	<div class="back-row">
		<a class="key next-key" href={data.shifts.person.href}>Back to {data.shifts.person.name}</a>
	</div>

	<header class="book-head">
		<h1>Book a Shift for {data.shifts.person.name}</h1>
		{#if data.shifts.person.wardsLine || data.shifts.person.canWork}
			<p class="quiet">
				{[data.shifts.person.wardsLine, data.shifts.person.canWork].filter(Boolean).join(' · ')}
			</p>
		{/if}
	</header>

	<BookPanel
		personKey={data.shifts.person.key}
		personName={data.shifts.person.name}
		initialData={data.shifts}
		initialWard={data.ward}
		initialHasSheets={data.hasSheets}
		standalone
	/>
</main>

<style>
	.book-page {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding-top: var(--space-3);
		padding-bottom: var(--space-6);
	}
	.back-row {
		display: flex;
		align-items: center;
	}
	.book-head {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.book-head h1 {
		font-size: var(--fs-title);
		line-height: var(--lh-tight);
		color: var(--text-strong);
	}
</style>
