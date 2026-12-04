<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	let { data, form }: PageProps = $props();
	const next = $derived(data.mine.find((m) => m.state !== 'cancelled'));
	const rest = $derived(data.mine.filter((m) => m !== next));
	const stateWord: Record<string, string> = { confirmed: 'You said you are coming', booked: 'Booked', pencilled: 'Your organizer asked you. Waiting for your answer', cancelled: 'You said you cannot make it' };
</script>

<svelte:head>
	<title>Your shifts | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="wrap">
	<p class="quiet">{data.group}</p>
	<h1>Hi {data.first}</h1>
	{#if data.done}<p class="paper card" role="status">{data.done}</p>{/if}
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if next}
		<section class="paper card">
			<p class="quiet">Your next shift</p>
			<h2>{next.shift.where}</h2>
			<p>{next.words}</p>
			{#if next.shift.address}<p>{next.shift.address} · <a href={`https://maps.google.com/?q=${encodeURIComponent(next.shift.address)}`}>Open in maps</a></p>{/if}
			{#if next.shift.partners.length}<p>You'll be with {next.shift.partners.join(', ')}.</p>{/if}
			<p>{stateWord[next.state]}</p>
			<div class="row">
				{#if next.canConfirm}
					<form method="POST" action="?/confirm">
						<input type="hidden" name="booking" value={next.bookingKey} />
						<Button variant="primary">I'll be there</Button>
					</form>
				{/if}
				{#if next.state !== 'cancelled'}
					<Button variant="action" href={`/v/${data.token}/cant?booking=${encodeURIComponent(next.bookingKey)}`}>I can't make it</Button>
				{/if}
			</div>
		</section>
	{:else}
		<p class="paper card">You have no shifts coming up.</p>
	{/if}

	{#if rest.length}
		<section class="group">
			<h2>Later</h2>
			{#each rest as m (m.bookingKey)}
				<div class="paper card">
					<strong>{m.shift.where}</strong>
					<p>{m.words}</p>
					<p class="quiet">{stateWord[m.state]}</p>
					{#if m.state !== 'cancelled'}<a href={`/v/${data.token}/cant?booking=${encodeURIComponent(m.bookingKey)}`}>I can't make it</a>{/if}
				</div>
			{/each}
		</section>
	{/if}

	<section class="group">
		<h2>Open spots</h2>
		{#if data.setupNeeded}
			<p class="paper card">
				Fill in the Setup form first. Then you can pick a shift here.
				{#if data.setupUrl}<br /><a href={data.setupUrl}>Open the Setup form</a>{/if}
			</p>
		{:else}
		{#each data.spots as s (s.key)}
			<form method="POST" action="?/take" class="paper card">
				<input type="hidden" name="shift" value={s.key} />
				<strong>{s.where}</strong>
				<p>{s.words}</p>
				{#if s.address}<p class="quiet">{s.address}</p>{/if}
				<p class="quiet">{s.open} {s.open === 1 ? 'spot' : 'spots'} open</p>
				<p><Button variant="row">Take this spot</Button></p>
			</form>
		{:else}
			<p class="quiet">No open spots in the next two weeks.</p>
		{/each}
		{/if}
	</section>

	{#if data.slug}
		<p><Button variant="action" href={`/free/${data.slug}`}>Tell us when you are free</Button></p>
	{/if}
</main>
