<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Rows to fix | Volunteer HQ</title>
</svelte:head>

<main>
	<p><a href="/home">Back</a></p>
	<h1>Rows to fix</h1>

	{#if !data.connected}
		<p>No workbook is connected yet.</p>
		<p><a class="button" href="/home/connect">Connect your workbook</a></p>
	{:else if data.tabs.length === 0}
		<p>Nothing to fix. Every row was read.</p>
	{:else}
		{#each data.tabs as t (t.tab)}
			<section class="card">
				<h2>{t.tab}</h2>
				{#if data.workbookUrl}
					<p><a href={data.workbookUrl} target="_blank" rel="noreferrer">Open the workbook</a></p>
				{/if}
				<ul>
					{#each t.problems as p (`${p.row}-${p.kind}-${p.column ?? ''}`)}
						<li>
							<strong>Row {p.row}</strong>{#if p.column}, {p.column}{/if}
							<br />
							{p.words}
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	{/if}
</main>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	section {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
</style>
