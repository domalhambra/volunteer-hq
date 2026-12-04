<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import SwitchBank from '../../../lib/components/SwitchBank.svelte';
	import { phoneWords, shortDateWords } from '../../../lib/schedule/dates';
	let { data }: PageProps = $props();
	const tabs = [
		['contact', 'To contact today'],
		['new', 'New'],
		['free', 'Free, not placed'],
		['all', 'Everyone']
	] as const;
	/** The address for a view, keeping the group and the search. */
	const href = (show: string, group: string) => {
		const q = new URLSearchParams({ show });
		if (group) q.set('group', group);
		if (data.q) q.set('q', data.q);
		return `/people?${q}`;
	};
	const filters = $derived([
		{ href: '/people/call', label: 'Who to call', count: data.fitting, current: false },
		...tabs.map(([key, label]) => ({
			href: href(key, data.group),
			label,
			count: data.counts[key],
			current: data.show === key
		}))
	]);
	const groupKeys = $derived([
		{ href: href(data.show, ''), label: 'All', count: data.groupTotal, current: data.group === '' },
		...data.groups.map((g) => ({ href: href(data.show, g.id), label: g.name, count: g.count, current: data.group === g.id }))
	]);
	const first = (name: string) => name.split(' ')[0];
	const digits = (phone: string) => phone.replace(/\D/g, '');
</script>

<svelte:head>
	<title>People | Volunteer HQ</title>
</svelte:head>

{#snippet keep()}
	<input type="hidden" name="show" value={data.show} />
	{#if data.group}<input type="hidden" name="group" value={data.group} />{/if}
	{#if data.q}<input type="hidden" name="q" value={data.q} />{/if}
{/snippet}

<main class="wrap">
	<div class="head">
		<div class="head-title">
			<h1>People</h1>
			<p class="lead">
				{data.total} {data.total === 1 ? 'person' : 'people'}. {data.counts.contact} to contact today.
			</p>
		</div>
		<div class="tools">
			<Button variant="action" href="/people/ask-free">Ask who is free</Button>
			{#if data.moved}
				<Button variant="action" href="/import">Bring in a list</Button>
				<Button variant="primary" href="/people/new">Add a person</Button>
			{/if}
		</div>
	</div>

	<div class="filters">
		<SwitchBank label="Which people to show" items={filters} />
		<form method="GET" class="find grow" role="search">
			<input type="hidden" name="show" value={data.show} />
			{#if data.group}<input type="hidden" name="group" value={data.group} />{/if}
			<label for="q" class="sr">Find a person</label>
			<input id="q" type="search" name="q" value={data.q} placeholder="Find by name, email or phone" />
			<Button variant="action">Find</Button>
		</form>
	</div>

	{#if data.groups.length}
		<div class="filters">
			<SwitchBank label="Which group" items={groupKeys} />
		</div>
	{/if}

	{#if !data.moved}
		<p class="quiet">To change a person's details, change the People tab in the workbook.</p>
	{/if}

	<ul class="paper list" aria-label="People">
		{#each data.people as p (p.key)}
			<li class="p">
				<div class="nm">
					<a href={`/people/${encodeURIComponent(p.key)}`}><strong>{p.name}</strong></a>
					{#if p.isNew}<span class="pill gap">New</span>{/if}
					{#if p.tomorrow && !p.tomorrow.answered}<span class="pill gap">No answer</span>{/if}
					{#if p.justCancelled}<span class="pill gap">Cancelled</span>{/if}
				</div>
				<div class="what">
					<p>{p.line}</p>
					{#if p.lastContact}<p class="quiet">Last contact {shortDateWords(p.lastContact)}</p>{/if}
				</div>
				<div class="reach">
					{#if p.phone}
						<span class="phone">{phoneWords(p.phone)}</span>
						<Button variant="row" href={`tel:${digits(p.phone)}`}>Call</Button>
						<Button variant="row" href={`sms:${digits(p.phone)}`}>Text</Button>
					{:else if p.email}
						<Button variant="row" href={`mailto:${p.email}`}>Email</Button>
					{/if}
				</div>
				{#if data.moved}
					<div class="log">
						{#if p.tomorrow}
							{#if !p.tomorrow.answered}
								<form method="POST" action="?/coming">
									<input type="hidden" name="booking" value={p.tomorrow.bookingKey} />
									{@render keep()}
									<Button variant="row">Coming</Button>
								</form>
							{/if}
							<form method="POST" action="?/cant">
								<input type="hidden" name="booking" value={p.tomorrow.bookingKey} />
								{@render keep()}
								<Button variant="row">Can't make it</Button>
							</form>
						{/if}
						<Button variant="row" href={`/book?person=${encodeURIComponent(p.key)}`}>Said yes: place {first(p.name)}</Button>
						{#each [['left-message', 'Left a message'], ['cant-help', "Can't help now"]] as [kind, label] (kind)}
							<form method="POST" action="?/contact">
								<input type="hidden" name="person" value={p.key} />
								<input type="hidden" name="kind" value={kind} />
								{@render keep()}
								<Button variant="row">{label}</Button>
							</form>
						{/each}
					</div>
				{/if}
			</li>
		{:else}
			<li>Nobody here.</li>
		{/each}
	</ul>
</main>

<style>
	.p {
		display: grid;
		grid-template-columns: 13rem minmax(0, 1fr) 17rem;
		gap: var(--space-1) var(--gap-row);
		align-items: center;
	}
	.reach,
	.log {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.reach {
		justify-content: flex-end;
	}
	.log {
		grid-column: 1 / -1;
	}
	.phone {
		white-space: nowrap;
		margin-right: var(--space-1);
	}
	.find {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		max-width: 32rem;
	}
	.find input {
		flex: 1 1 16rem;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--gap-item) var(--gap-row);
	}
	@media (max-width: 999px) {
		.p {
			grid-template-columns: minmax(0, 1fr);
		}
		.reach {
			justify-content: flex-start;
		}
	}
</style>
