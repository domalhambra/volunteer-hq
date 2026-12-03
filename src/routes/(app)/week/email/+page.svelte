<script lang="ts">
	import type { PageProps } from './$types';
	import MessageCard from '../../../../lib/components/MessageCard.svelte';
	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Email the week | Volunteer HQ</title>
</svelte:head>

<main>
	<p><a href={`/week?week=${data.monday}`}>Back to the week</a></p>
	<h1>Email the week</h1>
	<p class="quiet">{data.range}</p>
	<div class="row">
		<a class="ghost" href={`/week/email?week=${data.earlier}`}>Earlier week</a>
		<a class="ghost" href={`/week/email?week=${data.later}`}>Later week</a>
	</div>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	<section class="card stack">
		<h2>Who gets it?</h2>
		<ul class="plain">
			{#each data.recipients as r (r.id)}
				<li class="who">
					<span>{r.name} · {r.email}</span>
					<form method="POST" action="?/remove">
						<input type="hidden" name="id" value={r.id} />
						<button class="link" type="submit" aria-label={`Take ${r.name} off the list`}>Take off</button>
					</form>
				</li>
			{:else}
				<li class="quiet">Nobody yet. Add your field director or your candidate.</li>
			{/each}
		</ul>
		<form method="POST" action="?/add" class="row">
			<label for="rname">Name</label>
			<input id="rname" type="text" name="name" style="flex: 1 1 10rem" />
			<label for="remail">Email</label>
			<input id="remail" type="email" name="email" style="flex: 1 1 14rem" />
			<button class="ghost" type="submit">Add someone</button>
		</form>
		<p class="quiet">The app remembers this list for next time.</p>
	</section>

	<form method="GET" class="card stack">
		<input type="hidden" name="week" value={data.monday} />
		<label for="line">Add a line of your own (you can skip this)</label>
		<input id="line" type="text" name="line" value={data.extra} />
		<label class="choice"
			><input type="checkbox" name="private" value="1" checked={data.withPrivate} />Put private events in the email</label
		>
		{#if data.privateCount && !data.withPrivate}
			<p class="quiet">{data.privateCount} private {data.privateCount === 1 ? 'event is' : 'events are'} left out.</p>
		{/if}
		<p><button class="ghost" type="submit">Show the email again</button></p>
	</form>

	<h2>What they will get</h2>
	<p class="quiet">Places, times and first names. No phone numbers or addresses of volunteers.</p>
	<MessageCard message={data.message} title="The week" sent={data.sent} back={data.self} />
</main>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
</style>
