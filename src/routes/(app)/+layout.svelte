<script lang="ts">
	import { page } from '$app/state';
	import Button from '#lib/components/Button.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	const f = $derived(data.frame);
	const organizer = $derived(f.role === 'organizer');
	const links = $derived(
		organizer
			? [
					{ href: '/schedule', label: 'Schedule' },
					{ href: '/people', label: 'People' },
					{ href: '/places', label: 'Places' },
					{ href: '/messages', label: 'Messages' },
					...(f.petitionOn ? [{ href: '/petition', label: 'Petition' }] : []),
					{ href: '/updates', label: 'Updates' },
					{ href: '/settings', label: 'Settings' }
				]
			: [
					{ href: '/schedule', label: 'Schedule' },
					...(f.petitionOn ? [{ href: '/petition', label: 'Petition' }] : [])
				]
	);
	const here = (href: string) => page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
</script>

<header class="bar">
	<div class="wrap">
		<a class="brand" href="/schedule">
			<span class="brand-org" title={f.orgName}>{f.orgName}</span>
			<span class="brand-app">Volunteer HQ</span>
		</a>
		<nav class="nav" aria-label="Main">
			{#each links as link (link.href)}
				<a href={link.href} aria-current={here(link.href) ? 'page' : undefined}>{link.label}</a>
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

{#if f.flash}
	<div class="toast wrap" role="status">
		<p>{f.flash.words}</p>
		{#if f.flash.undo}
			<form method="POST" action="/changes?/undo">
				<input type="hidden" name="change" value={f.flash.undo} />
				<Button variant="row">Undo</Button>
			</form>
		{/if}
	</div>
{/if}

{@render children()}

<footer class="foot">
	<div class="wrap">
		<p class="quiet"><span title={f.orgName}>{f.orgName}</span>, Volunteer HQ</p>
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

	/* Old page parts. They stay until the pages that use them are rebuilt on
	   the tokens and materials. */
	:global(main.wide:not(.wrap)) {
		max-width: var(--page-max);
	}
	:global(button.link) {
		background: none;
		border: none;
		padding: 0;
		min-height: var(--control-min);
		font: inherit;
		color: var(--link);
		text-decoration: underline;
		cursor: pointer;
	}
	:global(.small) {
		min-height: var(--control-min);
		padding: 0 var(--space-4);
		font-size: var(--fs-body);
		font-weight: 400;
		border-radius: var(--radius);
	}
	:global(.ghost) {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		padding: 0 var(--space-4);
		border-radius: var(--radius);
		border: 1px solid var(--control-edge);
		background: var(--surface-raised);
		color: var(--text);
		font: inherit;
		text-decoration: none;
		cursor: pointer;
	}
	:global(.ghost[aria-current='true']) {
		background: var(--text);
		color: var(--surface-raised);
		font-weight: 700;
	}
	:global(.dark) {
		min-height: var(--control-h);
		padding: 0 var(--space-4);
		border-radius: var(--radius);
		border: 1px solid var(--text);
		background: var(--text);
		color: var(--surface-raised);
		font: inherit;
		font-weight: 700;
		text-decoration: none;
		display: inline-flex;
		align-items: center;
		cursor: pointer;
	}
	:global(.amberline) {
		min-height: var(--control-h);
		padding: 0 var(--space-4);
		border-radius: var(--radius);
		border: 1px solid var(--limonite-ink);
		background: transparent;
		color: var(--limonite-ink);
		font: inherit;
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		text-decoration: none;
	}
	:global(.grid) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--gap-row);
		align-items: stretch;
	}
	:global(.grid > *) {
		flex: 1 1 18rem;
	}
	:global(ul.plain) {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--gap-item);
	}
	:global(.who) {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: var(--space-1) var(--gap-item);
		padding: var(--space-3);
		border-radius: var(--radius);
		background: var(--surface);
	}
	:global(.who.pencil) {
		background: var(--surface-raised);
		border: 2px dashed var(--text);
	}
	:global(.who.open) {
		background: var(--surface-raised);
		border: 2px dashed var(--limonite-fill);
		color: var(--limonite-ink);
		font-weight: 700;
	}
	:global(.pill) {
		align-self: flex-start;
		display: inline-block;
		padding: var(--space-1) var(--space-3);
		border-radius: 999px;
		background: var(--section-100);
		color: var(--link-hover);
		font-weight: 700;
		font-size: var(--fs-label);
	}
	:global(.pill.gap) {
		background: var(--limonite-wash);
		color: var(--limonite-ink);
	}
	:global(.plus) {
		display: inline-block;
		margin-left: var(--space-1);
		padding: 0 var(--space-2);
		border-radius: 999px;
		background: var(--text);
		color: var(--surface-raised);
		font-size: var(--fs-label);
	}
	:global(label) {
		font-weight: 700;
	}
	:global(input[type='email']),
	:global(input[type='tel']),
	:global(input[type='time']),
	:global(select) {
		font: inherit;
		color: var(--text);
		min-height: var(--control-h);
		padding: 0 var(--space-3);
		background: var(--surface-raised);
		border: 1px solid var(--control-edge);
		border-radius: var(--radius);
		max-width: 100%;
		min-width: 0;
	}
	:global(.choice) {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-min);
		padding: 0 var(--space-3);
		border: 1px solid var(--control-edge);
		border-radius: var(--radius);
		background: var(--surface-raised);
		font-weight: 400;
		cursor: pointer;
	}
	:global(.choice:has(input:checked)) {
		border: 2px solid var(--accent-fill);
		background: var(--section-050);
		font-weight: 700;
	}
	:global(.choice input) {
		width: 1.25rem;
		height: 1.25rem;
	}
	:global(fieldset) {
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		padding: var(--space-4);
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	:global(legend) {
		font-weight: 700;
		padding: 0 var(--space-1);
	}
	:global(table) {
		border-collapse: collapse;
		width: 100%;
		background: var(--surface-raised);
	}
	:global(th),
	:global(td) {
		text-align: left;
		padding: var(--space-2) var(--space-3);
		border-bottom: 1px solid var(--rule);
		vertical-align: top;
	}
	:global(pre.copy) {
		white-space: pre-wrap;
		font: inherit;
		background: var(--surface-raised);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		padding: var(--space-3) var(--space-4);
		margin: 0;
		user-select: all;
	}
</style>
