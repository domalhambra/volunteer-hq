<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import SwitchBank from '../../../lib/components/SwitchBank.svelte';
	import Menu from '../../../lib/components/Menu.svelte';
	import { phoneWords, shortDateWords, timeWords } from '../../../lib/schedule/dates';
	import { withFrom } from '../../../lib/components/jobLink';
	import StopDisc from '../../../lib/components/StopDisc.svelte';
	import SheetTag from '../../../lib/components/SheetTag.svelte';
	import { hrefShown } from '../../../lib/pages';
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
			<Button variant="action" href={withFrom('/people/ask-free', '/people')} job>Write an ask-who-is-free email</Button>
			{#if data.moved}
				<Button variant="action" href={withFrom('/import', '/people')} job>Bring in a list</Button>
				<Button variant="primary" href={withFrom('/people/new', '/people')} job>Add a person</Button>
			{/if}
		</div>
	</div>

	<p class="hint">Each button names what it does. Writing an email only drafts it; you send it yourself.</p>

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

	{#snippet person(p: (typeof data.people)[number], entries: (typeof data.people)[number]['tomorrows'])}
		<li>
			<div class="main">
				<p>
					{#if p.stop}<StopDisc n={p.stop.n} name={p.stop.name} sm />{/if}
					<a href={`/people/${encodeURIComponent(p.key)}`}><strong>{p.name}</strong></a>
					{#if p.stop}<SheetTag words={p.stop.tag.words} tone={p.stop.tag.tone} />{/if}
					{#if p.isNew}<span class="tag new">New</span>{/if}
					{#if p.tomorrows.some((t) => !t.answered)}<span class="tag">Tomorrow: not confirmed</span>{/if}
					{#if p.justCancelled}<span class="tag">Cancelled</span>{/if}
				</p>
				{#if p.line}<p>{p.line}</p>{/if}
				{#if p.setup}<p>{p.setup.note}</p>{/if}
				<p class="quiet">
					{#if p.phone}{phoneWords(p.phone)}{:else if p.email}{p.email}{/if}
					{#if p.phone || p.email} &middot; {/if}
					{p.lastContact ? `Last contact ${shortDateWords(p.lastContact)}` : 'No contact yet'}
				</p>
			</div>
			<div class="act">
				{#if data.canAnswer && p.stop?.fix && hrefShown(p.stop.fix.href, data.frame?.hidden)}<Button variant="row" href={withFrom(p.stop.fix.href, '/people')} job>{p.stop.fix.label}</Button>{/if}
				{#if p.phone}
					<Button variant="row" href={p.isNew ? withFrom(`/people/${encodeURIComponent(p.key)}/call`, '/people') : `tel:${digits(p.phone)}`} job={p.isNew}>Call</Button>
					<Button variant="row" href={p.isNew ? withFrom(`/people/${encodeURIComponent(p.key)}/call#text`, '/people') : `sms:${digits(p.phone)}`} job={p.isNew}>Text</Button>
				{:else if p.email}
					<Button variant="row" href={`mailto:${encodeURIComponent(p.email.trim())}`}>Email</Button>
				{/if}
				{#if data.canAnswer && p.setup}
					{#if hrefShown(p.setup.href, data.frame?.hidden)}<Button variant="row" href={withFrom(p.setup.href, '/people')} job>{p.setup.words}</Button>{/if}
				{:else if data.canAnswer}
					<Button variant="row" href={withFrom(`/book?person=${encodeURIComponent(p.key)}`, '/people')} job>Place {first(p.name)}</Button>
				{/if}
				{#if data.canAnswer}
					<Menu label="After a call">
						{#each [['left-message', 'Left a message'], ['no-answer', 'No answer'], ['cant-help', "Can't help now"]] as [kind, label] (kind)}
							<form method="POST" action="?/contact">
								<input type="hidden" name="person" value={p.key} />
								<input type="hidden" name="kind" value={kind} />
								{@render keep()}
								<Button variant="row">{label}</Button>
							</form>
						{/each}
					</Menu>
				{/if}
			</div>
		</li>
		{#if data.canAnswer}
			{#each entries as t (t.bookingKey)}
				<li class="shiftline">
					<div class="main">
						<p class="quiet">{first(p.name)}, {t.where}, {timeWords(t.start, t.end)}</p>
					</div>
					<div class="act">
						{#if data.moved && !t.answered}
							<form method="POST" action="/book?/confirm">
								<input type="hidden" name="booking" value={t.bookingKey} />
								<input type="hidden" name="back" value={data.view} />
								<Button variant="row">Coming</Button>
							</form>
						{/if}
						<form method="POST" action="/book?/cancel">
							<input type="hidden" name="booking" value={t.bookingKey} />
							<input type="hidden" name="back" value={data.view} />
							<Button variant="row">Can't make it</Button>
						</form>
					</div>
				</li>
			{/each}
		{/if}
	{/snippet}

	{#if data.byShift.length}
		<h2>Tomorrow: not confirmed</h2>
		<p class="quiet">Booked for tomorrow and has not said they are coming.</p>
		{#each data.byShift as g (g.shiftKey)}
			<h3>{g.where}, {timeWords(g.start, g.end)}</h3>
			<ul class="rows" aria-label={`${g.where}, ${timeWords(g.start, g.end)}`}>
				{#each g.people as p (p.key)}
					{@render person(p, p.tomorrows.filter((t) => t.shiftKey === g.shiftKey))}
				{/each}
			</ul>
		{/each}
	{/if}

	{#if data.show === 'new'}
		<h2>New people</h2>
		<p class="quiet">New until the first logged call, text or email, or the first booked shift.</p>
	{:else if data.byShift.length && data.people.length}
		<h2>Everyone else to contact</h2>
	{/if}
	{#if data.people.length || !data.byShift.length}
		<ul class="rows" aria-label="People">
			{#each data.people as p (p.key)}
				{@render person(p, p.tomorrows)}
			{:else}
				<li>Nobody here.</li>
			{/each}
		</ul>
	{/if}
</main>

<style>
	h2,
	h3 {
		margin: var(--space-4) 0 var(--space-1);
	}
	.shiftline {
		background: var(--surface);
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
</style>
