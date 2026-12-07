<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import CopyBlock from '../../../../lib/components/CopyBlock.svelte';
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Tomorrow as a text message | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	<p><Button variant="row" href="/messages">All steps</Button></p>
	<h1>Tomorrow as a text message</h1>
	{#if data.text}
		<section class="paper">
			<div class="card"><CopyBlock label="Text" text={data.text} /></div>
		</section>
	{:else}
		<p class="quiet">Nothing is on the schedule for tomorrow yet.</p>
	{/if}
</main>
