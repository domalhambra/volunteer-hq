<script lang="ts">
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	const next = $derived(data.mine.find((m) => m.state !== 'cancelled'));
	const rest = $derived(data.mine.filter((m) => m !== next));
	const stateWord: Record<string, string> = { confirmed: 'You said you are coming', booked: 'Booked', pencilled: 'Your organizer asked you. Waiting for your answer', cancelled: 'You said you cannot make it' };
</script>

<svelte:head>
	<title>Your shifts | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main>
	<p class="quiet">{data.group}</p>
	<h1>Hi {data.first}</h1>
	{#if data.done}<p class="card" role="status">{data.done}</p>{/if}
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if next}
		<section class="card stack">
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
						<button class="dark" type="submit">I'll be there</button>
					</form>
				{/if}
				{#if next.state !== 'cancelled'}
					<a class="ghost" href={`/v/${data.token}/cant?booking=${encodeURIComponent(next.bookingKey)}`}>I can't make it</a>
				{/if}
			</div>
		</section>
	{:else}
		<p class="card">You have no shifts coming up.</p>
	{/if}

	{#if rest.length}
		<section class="stack">
			<h2>Later</h2>
			{#each rest as m (m.bookingKey)}
				<div class="card">
					<strong>{m.shift.where}</strong>
					<p>{m.words}</p>
					<p class="quiet">{stateWord[m.state]}</p>
					{#if m.state !== 'cancelled'}<a href={`/v/${data.token}/cant?booking=${encodeURIComponent(m.bookingKey)}`}>I can't make it</a>{/if}
				</div>
			{/each}
		</section>
	{/if}

	<section class="stack">
		<h2>Open spots</h2>
		{#each data.spots as s (s.key)}
			<form method="POST" action="?/take" class="card stack">
				<input type="hidden" name="shift" value={s.key} />
				<strong>{s.where}</strong>
				<p>{s.words}</p>
				{#if s.address}<p class="quiet">{s.address}</p>{/if}
				<p class="quiet">{s.open} {s.open === 1 ? 'spot' : 'spots'} open{s.partners.length ? ` · with ${s.partners.join(', ')}` : ''}</p>
				<p><button class="ghost" type="submit">Take this spot</button></p>
			</form>
		{:else}
			<p class="quiet">No open spots in the next two weeks.</p>
		{/each}
	</section>

	{#if data.slug}
		<p><a class="ghost" href={`/free/${data.slug}`}>Tell us when you are free</a></p>
	{/if}
</main>
