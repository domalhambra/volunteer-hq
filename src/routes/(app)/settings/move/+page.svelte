<script lang="ts">
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Move over | Volunteer HQ</title>
</svelte:head>

<main>
	<p><a href="/settings">Back to settings</a></p>
	<h1>Move over</h1>
	<p class="lead">After the move, you make changes in the app, not the workbook.</p>
	<ul>
		<li>The app stops reading the workbook. The workbook stays as it is.</li>
		<li>You can book people, move them and change places here. Every change has an Undo.</li>
		<li>Volunteers get their own links, and the sign-up page opens.</li>
		<li>You can move back until you make the first change. After that, the way out is a copy of everything.</li>
	</ul>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if !data.noWorkbook}
	<section class="card stack">
		<h2>1. Read the workbook one last time</h2>
		<p>{data.lastMatched}</p>
		<form method="POST" action="?/read"><button class="ghost" type="submit">Read it now</button></form>
	</section>
	{/if}

	{#if data.readFresh && !data.noWorkbook}
		<section class="card stack">
			<h2>2. Check the counts</h2>
			<table>
				<thead><tr><th>Tab</th><th>Rows in</th><th>Placed</th><th>To fix</th></tr></thead>
				<tbody>
					{#each data.counts as c (c.tab)}
						<tr><td>{c.tab}</td><td>{c.rowsIn}</td><td>{c.placed}</td><td>{c.problems}</td></tr>
					{/each}
				</tbody>
			</table>
			{#if data.toFix}
				<p class="attention">{data.toFix} {data.toFix === 1 ? 'row is' : 'rows are'} still on the <a href="/home/problems">Problems list</a>. They do not stop the move; fix them in the app after.</p>
			{/if}
		</section>

	{/if}
	{#if data.readFresh}
		<form method="POST" action="?/move" class="card stack">
			<h2>3. Move over</h2>
			<label for="yes">Type yes to move over</label>
			<input id="yes" type="text" name="yes" autocomplete="off" style="max-width: 10rem" />
			<p><button class="button" type="submit">Move over</button></p>
			<p class="quiet">Then stop editing the workbook, and close its sign-up form.</p>
		</form>
	{/if}
</main>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
</style>
