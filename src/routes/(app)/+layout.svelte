<script lang="ts">
	import { page } from '$app/state';
	import Button from '#lib/components/Button.svelte';
	import JobDialog from '#lib/components/JobDialog.svelte';
	import { shown } from '../../lib/pages';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	const f = $derived(data.frame);
	const organizer = $derived(f.role === 'organizer');
	const hidden = $derived(f.hidden ?? (f.petitionOn ? [] : ['petition']));
	const links = $derived(
		organizer
			? [
					{ href: '/schedule', label: 'Schedule' },
					...(shown('pipeline', hidden) ? [{ href: '/pipeline', label: 'Pipeline' }] : []),
					...(shown('people', hidden) ? [{ href: '/people', label: 'People' }] : []),
					...(shown('places', hidden) ? [{ href: '/places', label: 'Places' }] : []),
					...(shown('messages', hidden) ? [{ href: '/messages', label: 'Messages' }] : []),
					...(shown('petition', hidden) ? [{ href: '/petition', label: 'Petition' }] : []),
					...(shown('updates', hidden) ? [{ href: '/updates', label: 'Updates' }] : []),
					{ href: '/settings', label: 'Settings' }
				]
			: [
					{ href: '/schedule', label: 'Schedule' },
					...(shown('petition', hidden) ? [{ href: '/petition', label: 'Petition' }] : [])
				]
	);
	const here = (href: string) => page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
	// W7: after a save from a Pipeline row, the move line shows in the list where the row was, so not here too.
	const inPlace = $derived(page.url.pathname === '/pipeline' && page.url.searchParams.has('saved'));
</script>

<header class="bar">
	<div class="wrap">
		<a class="brand" href="/schedule">
			<span class="brand-org" title={f.orgName}>{f.orgName}</span>
			<span class="brand-app">Volunteer HQ</span>
		</a>
		<nav class="nav" aria-label="Main">
			{#each links as link (link.href)}
				<a href={link.href} aria-current={here(link.href) ? 'page' : undefined}
					>{link.label}{#if link.href === '/messages' && f.waiting}
						<span class="tag new">{f.waiting}</span><span class="sr"> waiting</span>{/if}</a
				>
			{/each}
		</nav>
	</div>
</header>

<div class="status">
	<div class="wrap">
		<p>{f.lastMatched}</p>
		{#if f.readError}
			<p class="attention"><a href="/home/connect">{f.readError}</a></p>
		{/if}
		{#if f.toFix}
			<p><a href="/home/problems">{f.toFix} {f.toFix === 1 ? 'row' : 'rows'} in the workbook to fix</a></p>
		{/if}
	</div>
</div>

{#if f.flash && !inPlace}
	<div class="toast wrap" role="status">
		<p>{f.flash.words}</p>
		{#if f.flash.next}
			<p>{f.flash.next.words}{#if shown('pipeline', hidden)} <a href={f.flash.next.href}>Go to {f.flash.next.n}</a>{/if}</p>
		{/if}
		{#if f.flash.buddy}
			{@const b = f.flash.buddy}
			<p>{b.words}</p>
			{#if b.book}
				<form method="POST" action="/book?/book">
					<input type="hidden" name="person" value={b.book.person} />
					<input type="hidden" name="shift" value={b.book.shift} />
					<input type="hidden" name="from" value={b.book.back} />
					<Button variant="row">{b.book.label}</Button>
				</form>
			{:else if b.move}
				<Button variant="row" href={b.move.href}>{b.move.label}</Button>
			{/if}
		{/if}
		{#if f.flash.undo}
			<form method="POST" action="/changes?/undo">
				<input type="hidden" name="change" value={f.flash.undo} />
				<Button variant="row">Undo</Button>
			</form>
		{/if}
	</div>
{/if}

{@render children()}

{#if organizer}<JobDialog />{/if}

<footer class="foot">
	<div class="wrap">
		<p class="quiet"><span title={f.orgName}>{f.orgName}</span>, Volunteer HQ</p>
		{#if f.newPages}<Button variant="row" href="/next">Open the New Pages</Button>{/if}
		<form method="POST" action="/sign-out">
			<Button variant="row">Sign out</Button>
		</form>
	</div>
</footer>

<style>
	.toast {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--gap-row);
		margin-top: var(--gap-row);
		padding-top: var(--pad-card);
		padding-bottom: var(--pad-card);
		background: var(--section-800);
		color: var(--surface-raised);
		border-radius: var(--radius);
		max-width: calc(var(--page-max) - 2 * var(--gutter));
	}
	.toast p {
		flex: 1 1 20rem;
	}
	.brand-org {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.foot p span {
		overflow-wrap: anywhere;
	}
</style>
