<script lang="ts">
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	const q = $derived(`booking=${encodeURIComponent(data.booking)}`);
</script>

<svelte:head>
	<title>Can't make it | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main>
	<p><a href={`/v/${data.token}`}>Back to your shifts</a></p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	{#if !data.done && data.state !== 'cancelled'}
		<h1>Can't make it?</h1>
		<p class="card"><strong>{data.where}</strong><br />{data.words}</p>
		<p>Tapping the button takes you off this shift and opens your spot for someone else.</p>
		<form method="POST" action={`?/cancel&${q}`}>
			<button class="dark" type="submit">Yes, take me off this shift</button>
		</form>
		<p><a href={`/v/${data.token}`}>No, keep me on it</a></p>
	{:else}
		<h1>You're off the shift</h1>
		<p class="card"><strong>{data.where}</strong><br />{data.words}</p>
		<p>Your organizer can see that the spot is open.</p>
		<form method="POST" action={`?/putback&${q}`}>
			<button class="ghost" type="submit">Put me back</button>
		</form>
		<form method="POST" action={`?/why&${q}`} class="stack">
			<label for="why">Want to say why? (you can skip this)</label>
			<textarea id="why" name="why" rows="2"></textarea>
			<p><button class="ghost" type="submit">Send</button></p>
		</form>
		{#if data.others.length}
			<h2>Could another time work?</h2>
			<p><a class="dark" href={`/v/${data.token}`}>See open spots</a></p>
		{/if}
	{/if}
</main>
