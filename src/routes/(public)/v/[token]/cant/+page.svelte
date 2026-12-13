<script lang="ts">
	import type { PageProps } from './$types';
	import TurnedOff from '../../../../../lib/components/TurnedOff.svelte';
	import Button from '../../../../../lib/components/Button.svelte';
	let { data, form }: PageProps = $props();
	const q = $derived(data.off ? '' : `booking=${encodeURIComponent(data.booking)}`);
</script>

<svelte:head>
	<title>{data.off ? 'This link is turned off' : "Can't make it"} | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if data.off}
	<TurnedOff off={data} />
{:else}
<main class="wrap">
	<p><a href={`/v/${data.token}`}>Back to your shifts</a></p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	{#if !data.done && data.state !== 'cancelled'}
		<h1>Can't make it?</h1>
		<p class="paper card"><strong>{data.where}</strong><br />{data.words}</p>
		<p>Tapping the button takes you off this shift and opens it for someone else.</p>
		<form method="POST" action={`?/cancel&${q}`}>
			<Button variant="primary">Yes, take me off this shift</Button>
		</form>
		<p class="quiet">Opens your shift for someone else.</p>
		{#if data.moved}
			<p><Button variant="row" href={`/v/${data.token}?swap=${encodeURIComponent(data.booking)}#open-spots`}>I want a different shift instead</Button></p>
			<p class="quiet">Shows the open shifts. Pick a new one there; your current shift stays yours until you choose.</p>
		{/if}
		<p><a href={`/v/${data.token}`}>No, keep me on it</a></p>
	{:else}
		<h1>You're off the shift</h1>
		<p class="paper card"><strong>{data.where}</strong><br />{data.words}</p>
		<p>Your organizer can see that the shift is open.</p>
		<div class="row">
			<form method="POST" action={`?/putback&${q}`}>
				<Button variant="row">I changed my mind, don't cancel</Button>
			</form>
			<Button variant="row" href={`/v/${data.token}#open-spots`}>See open shifts</Button>
		</div>
		<p class="quiet">I changed my mind, don't cancel gives you the shift again. See open shifts shows other times you could take.</p>
		<form method="POST" action={`?/why&${q}`} class="stack">
			<label for="why">Want to say why? (you can skip this)</label>
			<textarea id="why" name="why" rows="2"></textarea>
			<p><Button variant="action">Send</Button></p>
		</form>
	{/if}
</main>
{/if}
