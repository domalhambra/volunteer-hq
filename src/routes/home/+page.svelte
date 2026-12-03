<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const fix = $derived(
		'toFix' in data && data.toFix !== null
			? data.toFix === 0
				? 'Nothing to fix'
				: `${data.toFix} ${data.toFix === 1 ? 'row' : 'rows'} to fix`
			: null
	);
</script>

<svelte:head>
	<title>{data.orgName} | Volunteer HQ</title>
</svelte:head>

<main>
	<h1>{data.orgName}</h1>
	<p>{data.lastMatched}</p>

	{#if 'connected' in data}
		{#if data.readError}
			<p class="attention" role="status">
				{data.readError}
				<a href="/home/connect">Open your workbook settings</a>
			</p>
		{/if}
		{#if fix}
			<p><a href="/home/problems">{fix}</a></p>
		{/if}
		{#if data.connected}
			<p><a href="/home/connect">Your workbook</a></p>
		{:else}
			<p><a class="button" href="/home/connect">Connect your workbook</a></p>
		{/if}
	{/if}

	<form method="POST" action="/sign-out">
		<button class="button secondary" type="submit">Sign out</button>
	</form>
</main>
