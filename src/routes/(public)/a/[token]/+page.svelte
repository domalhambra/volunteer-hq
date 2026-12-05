<script lang="ts">
	import type { PageProps } from './$types';
	import TurnedOff from '../../../../lib/components/TurnedOff.svelte';
	import Button from '../../../../lib/components/Button.svelte';
	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.off ? 'This link is turned off' : 'Can you take this spot?'} | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if data.off}
	<TurnedOff off={data} />
{:else}
<main class="wrap">
	<p class="quiet">{data.group}</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	{#if data.answered === 'yes' || data.state === 'booked' || data.state === 'confirmed'}
		<h1>Thank you. You're booked.</h1>
		<p class="paper card"><strong>{data.where}</strong><br />{data.words}{data.address ? `\n${data.address}` : ''}</p>
		<p>You'll get a reminder the day before.</p>
	{:else if data.answered === 'no' || data.state === 'declined'}
		<h1>Thanks for telling us</h1>
		<p>The spot goes to someone else. Maybe next time.</p>
	{:else if data.state === 'pencilled'}
		<h1>Can you take this spot?</h1>
		<p class="paper card"><strong>{data.where}</strong><br />{data.words}{#if data.address}<br />{data.address}{/if}</p>
		<div class="row">
			<form method="POST" action="?/yes"><Button variant="primary">Yes, I'll take it</Button></form>
			<form method="POST" action="?/no"><Button variant="action">No, I can't</Button></form>
		</div>
	{:else}
		<h1>This spot is not open any more</h1>
		<p>Thank you anyway. Your organizer will be in touch.</p>
	{/if}
</main>
{/if}
