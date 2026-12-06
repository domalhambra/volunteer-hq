<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	let { data, form }: PageProps = $props();
	const none = $derived(data.runners.length + data.spots.length + data.members.length === 0);
</script>

<svelte:head>
	<title>{data.title} | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href={data.from}>Back</a></p>
	<h1>{data.title}</h1>
	<p>
		{data.name}{data.when ? `, for ${data.when}'s shift` : ''}{data.pickupAt ? `. Picks up at ${data.pickupAt}` : ''}{data.deliverTo
			? `. Bring them to ${data.deliverTo}`
			: ''}.
	</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	<!-- The page's own query stays, so a refusal draws the same page (B4). -->
	<form method="POST" action={`?booking=${encodeURIComponent(data.booking)}&from=${encodeURIComponent(data.from)}&/assign`} class="paper card">
		<input type="hidden" name="booking" value={data.booking} />
		<input type="hidden" name="from" value={data.from} />
		<fieldset>
			<legend>Who gets {data.first} the sheets?</legend>
			{#each data.runners as r (r.key)}
				<label class="choice"><input type="radio" name="giver" value={`runner:${r.key}`} />{r.name}{r.covers ? ' · covers that part of town' : ''}</label>
			{/each}
			{#each data.spots as s (s)}
				<label class="choice"><input type="radio" name="giver" value={`spot:${s}`} />{s}</label>
			{/each}
			{#each data.members as m (m.email)}
				<label class="choice"><input type="radio" name="giver" value={`member:${m.email}`} />{m.name}</label>
			{/each}
			{#if none}
				<p class="quiet">Nobody to choose yet. Add drop spots or members in Settings.</p>
			{/if}
		</fieldset>
		<label for="day">Which day</label>
		<input id="day" type="date" name="day" value={data.day ?? ''} />
		<p><Button variant="primary">Save</Button></p>
	</form>
</main>
