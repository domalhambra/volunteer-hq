<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../../lib/components/Button.svelte';
	let { data, form }: PageProps = $props();
	const q = $derived(`booking=${encodeURIComponent(data.booking)}`);
</script>

<svelte:head>
	<title>Can't make it | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="wrap">
	<p><a href={`/v/${data.token}`}>Back to your shifts</a></p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	{#if !data.done && data.state !== 'cancelled'}
		<h1>Can't make it?</h1>
		<p class="paper card"><strong>{data.where}</strong><br />{data.words}</p>
		<p>Tapping the button takes you off this shift and opens your spot for someone else.</p>
		<form method="POST" action={`?/cancel&${q}`}>
			<Button variant="primary">Yes, take me off this shift</Button>
		</form>
		<p><a href={`/v/${data.token}`}>No, keep me on it</a></p>
	{:else}
		<h1>You're off the shift</h1>
		<p class="paper card"><strong>{data.where}</strong><br />{data.words}</p>
		<p>Your organizer can see that the spot is open.</p>
		<form method="POST" action={`?/putback&${q}`}>
			<Button variant="action">Put me back</Button>
		</form>
		<form method="POST" action={`?/why&${q}`} class="stack">
			<label for="why">Want to say why? (you can skip this)</label>
			<textarea id="why" name="why" rows="2"></textarea>
			<p><Button variant="action">Send</Button></p>
		</form>
		{#if data.others.length}
			<h2>Could another time work?</h2>
			<p><Button variant="action" href={`/v/${data.token}`}>See open spots</Button></p>
		{/if}
	{/if}
</main>
