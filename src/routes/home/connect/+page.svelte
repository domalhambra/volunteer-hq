<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import { NOT_CONFIGURED } from '../../../lib/words';

	let { data, form }: PageProps = $props();

	// The address is always on the page as text. The Copy button only exists with JavaScript.
	let canCopy = $state(false);
	// Read out by a screen reader through the live region below the button.
	let copyNote = $state('');
	onMount(() => {
		canCopy = Boolean(navigator.clipboard);
	});
	async function copy() {
		if (!data.serviceEmail) return;
		try {
			await navigator.clipboard.writeText(data.serviceEmail);
			copyNote = 'Copied';
		} catch {
			copyNote = 'The app could not copy it. Select the address and copy it yourself.';
		}
	}
</script>

<svelte:head>
	<title>{data.connected ? 'Your workbook' : 'Connect your workbook'} | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href="/home">Back</a></p>

	{#if data.moved}
		<h1>Your workbook</h1>
		<p>This group has moved over, so the workbook is no longer read.</p>
	{:else if !data.connected}
		<h1>Connect your workbook</h1>

		<section class="paper card">
			<h2>Step 1</h2>
			<p>Share your workbook with this address, as a viewer</p>
			{#if data.serviceEmail}
				<p class="address"><code>{data.serviceEmail}</code></p>
				{#if canCopy}
					<Button variant="action" type="button" onclick={copy}>Copy</Button>
				{/if}
				<p aria-live="polite">{copyNote}</p>
			{:else}
				<p class="attention">{NOT_CONFIGURED}</p>
			{/if}
		</section>

		{#if data.serviceEmail}
			<form class="paper card" method="POST" action="?/connect">
				<h2>Step 2</h2>
				{#if form && 'words' in form}
					<p class="attention" role="alert">{form.words}</p>
				{/if}
				<label for="link">Paste the workbook's link</label>
				<input id="link" name="link" type="text" autocomplete="off" spellcheck="false" required />
				<Button variant="primary">Connect</Button>
			</form>
		{/if}
	{:else}
		<h1>Your workbook</h1>
		<p>{data.lastMatched}</p>

		{#if data.readError}
			<div class="attention" role="status">
				<p>{data.readError}</p>
				{#if data.serviceEmail}
					<p><code>{data.serviceEmail}</code></p>
				{/if}
			</div>
		{/if}

		{#if data.counts.length}
			<table>
				<thead>
					<tr>
						<th scope="col">Tab</th>
						<th scope="col">Rows in</th>
						<th scope="col">Rows placed</th>
						<th scope="col">Rows left out</th>
					</tr>
				</thead>
				<tbody>
					{#each data.counts as c (c.tab)}
						<tr>
							<th scope="row">{c.tab}</th>
							<td>{c.rowsIn}</td>
							<td>{c.placed}</td>
							<td>{c.problems}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}

		<p>
			{#if !data.emailTemplates.read}
				No Email templates tab. The app uses its own words.
			{:else if data.emailTemplates.needLook}
				Email templates: {data.emailTemplates.read} emails read,
				<a href="/home/problems">{data.emailTemplates.needLook} {data.emailTemplates.needLook === 1 ? 'needs' : 'need'} a look</a>.
			{:else}
				Email templates: {data.emailTemplates.read} emails read, all ready.
			{/if}
		</p>

		{#if data.serviceEmail}
			<form method="POST" action="?/check">
				<!-- While the stop question is open, its answer is the one primary action. -->
				<Button variant={data.stopping ? 'action' : 'primary'}>Check the workbook now</Button>
			</form>
		{/if}

		{#if data.stopping}
			<form class="paper card" method="POST" action="?/stop">
				<h2>Stop reading this workbook?</h2>
				<Button variant="primary" name="confirm" value="yes">Yes, stop reading</Button>
				<a href="/home/connect">No, keep reading</a>
			</form>
		{:else}
			<p><a href="?stop=1">Stop reading this workbook</a></p>
		{/if}
	{/if}
</main>

<style>
	.address {
		user-select: all;
		word-break: break-all;
	}

	code {
		font-family: inherit;
		font-weight: 700;
	}

	td {
		font-variant-numeric: tabular-nums;
	}
</style>
