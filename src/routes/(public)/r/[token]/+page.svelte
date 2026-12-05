<script lang="ts">
	import type { PageProps } from './$types';
	import TurnedOff from '../../../../lib/components/TurnedOff.svelte';
	import Button from '../../../../lib/components/Button.svelte';
	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.off ? 'This link is turned off' : 'Petition sheets'} | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if data.off}
	<TurnedOff off={data} />
{:else}
<main class="wrap">
	<p class="quiet">{data.group}</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	{#if data.said === 'done' || data.done}
		<h1>Thank you</h1>
		<p class="paper card">It is marked done.</p>
	{:else if data.said === 'cannot'}
		<h1>Thanks for telling us</h1>
		<p class="paper card">Your organizer will plan it again.</p>
	{:else}
		<h1>{data.kind === 'delivery' ? `Sheets to ${data.first}` : `Pick up sheets from ${data.first}`}</h1>
		<p class="paper card">
			{data.date}{#if data.address}<br />{data.address}{/if}{#if data.where}<br />{data.where}{/if}{#if data.dropOff}<br />{data.dropOff}{/if}
		</p>
		<form method="POST" action="?/done" class="stack">
			<label for="sheets">How many sheets</label>
			<input id="sheets" type="text" inputmode="numeric" name="sheets" value={data.sheets ?? ''} />
			{#if data.kind === 'pickup'}
				<label for="signatures">How many signatures on them (a guess is fine)</label>
				<input id="signatures" type="text" inputmode="numeric" name="signatures" />
			{/if}
			<p><Button variant="primary">{data.kind === 'delivery' ? 'Done: I delivered them' : 'Done: I picked them up'}</Button></p>
		</form>
		<form method="POST" action="?/cannot"><Button variant="action">I couldn't do it</Button></form>
	{/if}
</main>
{/if}
