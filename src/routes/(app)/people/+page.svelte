<script lang="ts">
	import type { PageProps } from './$types';
	import { phoneWords, shortDateWords } from '../../../lib/schedule/dates';
	let { data }: PageProps = $props();
	const tabs = [
		['contact', 'To contact today'],
		['new', 'New'],
		['free', 'Free, not placed'],
		['all', 'Everyone']
	] as const;
	const first = (name: string) => name.split(' ')[0];
	const digits = (phone: string) => phone.replace(/\D/g, '');
</script>

<svelte:head>
	<title>People | Volunteer HQ</title>
</svelte:head>

<main class="wide">
	<div class="row">
		<div style="flex: 1 1 20rem">
			<h1>People</h1>
			<p class="lead">
				{data.total} {data.total === 1 ? 'person' : 'people'}. {data.counts.contact} to contact today.
			</p>
		</div>
		<div class="row">
			<a class="ghost" href="/people/ask-free">Ask who is free</a>
			{#if data.moved}
				<a class="ghost" href="/import">Bring in a list</a>
				<a class="button" href="/people/new">Add a person</a>
			{/if}
		</div>
	</div>

	<div class="row" role="group" aria-label="Which people">
		{#each tabs as [key, label] (key)}
			<a class="ghost" href={`/people?show=${key}`} aria-current={data.show === key ? 'true' : undefined}
				>{label} · {data.counts[key]}</a
			>
		{/each}
	</div>

	<form method="GET" class="row">
		<input type="hidden" name="show" value={data.show} />
		<label for="q" class="sr">Find a person</label>
		<input id="q" type="search" name="q" value={data.q} placeholder="Find by name, email or phone" style="flex: 1 1 18rem" />
		<button class="ghost" type="submit">Find</button>
	</form>

	{#if !data.moved}
		<p class="quiet">To change a person's details, change the People tab in the workbook.</p>
	{/if}

	<ul class="plain">
		{#each data.people as p (p.key)}
			<li class="card person">
				<div class="row">
					<div style="flex: 1 1 18rem">
						<a href={`/people/${encodeURIComponent(p.key)}`}><strong class="name">{p.name}</strong></a>
						{#if p.isNew}<span class="pill gap">New</span>{/if}
						<p>{p.line}</p>
						{#if p.lastContact}<p class="quiet">Last contact {shortDateWords(p.lastContact)}</p>{/if}
					</div>
					<div class="row">
						{#if p.phone}
							<span>{phoneWords(p.phone)}</span>
							<a class="ghost" href={`tel:${digits(p.phone)}`}>Call</a>
							<a class="ghost" href={`sms:${digits(p.phone)}`}>Text</a>
						{:else if p.email}
							<a class="ghost" href={`mailto:${p.email}`}>Email</a>
						{/if}
					</div>
				</div>
				{#if data.moved}
					<div class="row">
						<a class="dark" href={`/book?person=${encodeURIComponent(p.key)}`}>Said yes: place {first(p.name)}</a>
						{#each [['left-message', 'Left a message'], ['cant-help', "Can't help now"]] as [kind, label] (kind)}
							<form method="POST" action="?/contact">
								<input type="hidden" name="person" value={p.key} />
								<input type="hidden" name="kind" value={kind} />
								<button class="ghost" type="submit">{label}</button>
							</form>
						{/each}
					</div>
				{/if}
			</li>
		{:else}
			<li class="card">Nobody here.</li>
		{/each}
	</ul>
</main>

<style>
	.person {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.name {
		font-size: 1.25rem;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
</style>
