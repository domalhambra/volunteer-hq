<script lang="ts">
	import type { PageProps } from './$types';

	import Button from '../../../lib/components/Button.svelte';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Rows to fix | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href="/home">Back</a></p>
	<h1>Rows to fix</h1>

	{#if !data.connected}
		<p>No workbook is connected yet.</p>
		<p><Button variant="primary" href="/home/connect">Connect your workbook</Button></p>
	{:else if !data.peopleSortHeld && data.tabs.length === 0 && data.writes.length === 0}
		<p>Nothing to fix. Every row was read.</p>
	{:else}
		{#if data.peopleSortHeld}
			<section class="paper card">
				<h2>People</h2>
				{#if data.workbookUrl}
					<p><a href={data.workbookUrl} target="_blank" rel="noreferrer">Open the workbook</a></p>
				{/if}
				<p>{data.peopleSortWords}</p>
				{#if data.peopleSortAccepted}
					<p>Marked to keep People as it is. Waiting for the next workbook read.</p>
				{:else}
					<form method="POST" action="?/acceptPeople">
						<Button variant="quiet" type="submit">Keep People as it is</Button>
					</form>
				{/if}
			</section>
		{/if}
		{#if data.writes.length > 0}
			<section class="paper card">
				<h2>Changes for the workbook</h2>
				<ul class="stack">
					{#each data.writes as w, i (i)}
						<li>
							<strong>{w.tab}{#if 'row' in w && w.row}, Row {w.row}{/if}</strong>{#if w.column}, {w.column}{/if}
							{#if w.about}
								<br />
								{w.about}
							{/if}
							<br />
							{w.words}
							{#if w.id}
								<form method="POST" action="?/dismiss">
									<input type="hidden" name="id" value={w.id} />
									<Button variant="quiet" type="submit">Dismiss, it is dealt with</Button>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}
		{#each data.tabs as t (t.tab)}
			<section class="paper card">
				<h2>{t.tab}</h2>
				{#if data.workbookUrl}
					<p><a href={data.workbookUrl} target="_blank" rel="noreferrer">Open the workbook</a></p>
				{/if}
				<ul class="stack">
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
