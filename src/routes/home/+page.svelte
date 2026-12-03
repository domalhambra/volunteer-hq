<script lang="ts">
	import type { PageProps } from './$types';

	import Button from '../../lib/components/Button.svelte';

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

<main class="wrap narrow">
	<p><a class="back" href="/schedule">Back to the schedule</a></p>
	<h1>{data.orgName}</h1>
	<p>{data.lastMatched}</p>

	{#if 'connected' in data}
		{#if data.readError}
			<div class="attention" role="status">
				<p>{data.readError}</p>
				{#if data.shareAddress}
					<p><code>{data.shareAddress}</code></p>
				{/if}
				<p><a href="/home/connect">Open your workbook settings</a></p>
			</div>
		{/if}
		{#if fix}
			<p><a href="/home/problems">{fix}</a></p>
		{/if}
		{#if data.connected}
			<p><a href="/home/connect">Your workbook</a></p>
		{:else}
			<p><Button variant="primary" href="/home/connect">Connect your workbook</Button></p>
		{/if}
	{/if}

	<form method="POST" action="/sign-out">
		<Button variant="row">Sign out</Button>
	</form>
</main>
