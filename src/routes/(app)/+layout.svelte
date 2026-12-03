<script lang="ts">
	import { page } from '$app/state';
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
					{ href: '/changes', label: 'What changed' },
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
	<div class="inner">
		<a class="brand" href="/schedule">Volunteer HQ</a>
		<nav aria-label="Main">
			{#each links as link (link.href)}
				<a href={link.href} aria-current={here(link.href) ? 'page' : undefined}>{link.label}</a>
			{/each}
		</nav>
		<form method="POST" action="/sign-out" class="out">
			<span class="quiet">{f.orgName}</span>
			<button class="link" type="submit">Sign out</button>
		</form>
	</div>
</header>

<div class="status">
	<p class="quiet">{f.lastMatched}</p>
	{#if f.readError}
		<p class="attention"><a href="/home/connect">{f.readError}</a></p>
	{/if}
	{#if f.toFix}
		<p><a href="/home/problems">{f.toFix} {f.toFix === 1 ? 'row' : 'rows'} in the workbook to fix</a></p>
	{/if}
</div>

{#if f.flash}
	<div class="toast" role="status">
		<p>{f.flash.words}</p>
		{#if f.flash.undo}
			<form method="POST" action="/changes?/undo">
				<input type="hidden" name="change" value={f.flash.undo} />
				<button type="submit">Undo</button>
			</form>
		{/if}
	</div>
{/if}

{@render children()}

<style>
	.bar {
		background: #fff;
		border-bottom: 1px solid #d5d9e0;
	}
	.inner {
		max-width: 72rem;
		margin: 0 auto;
		padding: 0.75rem 1.5rem;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 2rem;
	}
	.brand {
		font-weight: 700;
		font-size: 1.25rem;
		color: #16181d;
		text-decoration: none;
	}
	nav {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	nav a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 1rem;
		border-radius: 0.625rem;
		color: #16181d;
		text-decoration: none;
	}
	nav a[aria-current='page'] {
		background: #16181d;
		color: #fff;
		font-weight: 700;
	}
	.out {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 1rem;
	}
	.status,
	.toast {
		max-width: 69rem;
		margin: 1rem auto 0;
		padding: 0 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.toast {
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1.25rem;
		background: #16181d;
		color: #fff;
		border-radius: 0.75rem;
		padding: 0.875rem 1.25rem;
	}
	.toast p {
		flex: 1 1 20rem;
	}
	.toast button {
		min-height: 44px;
		padding: 0 1.125rem;
		border-radius: 0.625rem;
		border: 2px solid #fff;
		background: transparent;
		color: #fff;
		font: inherit;
		font-weight: 700;
		cursor: pointer;
	}
	:global(main.wide) {
		max-width: 72rem;
	}
	:global(button.link) {
		background: none;
		border: none;
		padding: 0;
		min-height: 44px;
		font: inherit;
		color: #1d4ed8;
		text-decoration: underline;
		cursor: pointer;
	}
	:global(.small) {
		min-height: 44px;
		padding: 0 1rem;
		font-size: 1.125rem;
		font-weight: 400;
		border-radius: 0.625rem;
	}
	:global(.ghost) {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 1rem;
		border-radius: 0.625rem;
		border: 1px solid #8a909c;
		background: #fff;
		color: #16181d;
		font: inherit;
		text-decoration: none;
		cursor: pointer;
	}
	:global(.ghost[aria-current='true']) {
		background: #16181d;
		color: #fff;
		font-weight: 700;
	}
	:global(.row) {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1rem;
	}
	:global(.lead) {
		font-size: 1.375rem;
	}
	:global(.needs) {
		background: #fff4e5;
		border: 2px solid #b45f06;
		border-radius: 1rem;
		padding: 1.25rem 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	:global(.needs .count) {
		font-size: 1rem;
		font-weight: 700;
		color: #7a3e00;
	}
	:global(.needs .what) {
		font-size: 1.25rem;
	}
	:global(.dark) {
		min-height: 48px;
		padding: 0 1.25rem;
		border-radius: 0.625rem;
		border: 2px solid #16181d;
		background: #16181d;
		color: #fff;
		font: inherit;
		font-weight: 700;
		text-decoration: none;
		display: inline-flex;
		align-items: center;
		cursor: pointer;
	}
	:global(.amberline) {
		min-height: 48px;
		padding: 0 1.25rem;
		border-radius: 0.625rem;
		border: 2px solid #7a3e00;
		background: transparent;
		color: #7a3e00;
		font: inherit;
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		text-decoration: none;
	}
	:global(.grid) {
		display: flex;
		flex-wrap: wrap;
		gap: 1.25rem;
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
		gap: 0.625rem;
	}
	:global(.who) {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.25rem 0.75rem;
		padding: 0.75rem 0.875rem;
		border-radius: 0.625rem;
		background: #f4f5f7;
	}
	:global(.who.pencil) {
		background: #fff;
		border: 2px dashed #16181d;
	}
	:global(.who.open) {
		background: #fff;
		border: 2px dashed #b45f06;
		color: #7a3e00;
		font-weight: 700;
	}
	:global(.pill) {
		align-self: flex-start;
		display: inline-block;
		padding: 0.25rem 0.75rem;
		border-radius: 999px;
		background: #e8eefb;
		color: #1e3a8a;
		font-weight: 700;
		font-size: 1rem;
	}
	:global(.pill.gap) {
		background: #fff4e5;
		color: #7a3e00;
	}
	:global(.plus) {
		display: inline-block;
		margin-left: 0.25rem;
		padding: 0 0.5rem;
		border-radius: 999px;
		background: #16181d;
		color: #fff;
		font-size: 0.9375rem;
	}
	:global(label) {
		font-weight: 700;
	}
	:global(input[type='text']),
	:global(input[type='email']),
	:global(input[type='tel']),
	:global(input[type='date']),
	:global(input[type='time']),
	:global(input[type='number']),
	:global(input[type='search']),
	:global(select),
	:global(textarea) {
		box-sizing: border-box;
		width: 100%;
		min-height: 3rem;
		padding: 0.5rem 0.875rem;
		border-radius: 0.625rem;
		border: 2px solid #16181d;
		background: #fff;
		color: #16181d;
		font: inherit;
	}
	:global(fieldset) {
		border: 1px solid #d5d9e0;
		border-radius: 0.875rem;
		padding: 1rem 1.25rem;
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	:global(legend) {
		font-weight: 700;
		padding: 0 0.25rem;
	}
	:global(.choice) {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 44px;
		padding: 0 0.875rem;
		border: 1px solid #8a909c;
		border-radius: 0.625rem;
		background: #fff;
		font-weight: 400;
		cursor: pointer;
	}
	:global(.choice:has(input:checked)) {
		border: 2px solid #1d4ed8;
		background: #e8eefb;
		font-weight: 700;
	}
	:global(.choice input) {
		width: 1.25rem;
		height: 1.25rem;
	}
	:global(table) {
		border-collapse: collapse;
		width: 100%;
		background: #fff;
	}
	:global(th),
	:global(td) {
		text-align: left;
		padding: 0.5rem 0.75rem;
		border-bottom: 1px solid #e6e8ed;
		vertical-align: top;
	}
	:global(pre.copy) {
		white-space: pre-wrap;
		font: inherit;
		background: #fff;
		border: 1px solid #d5d9e0;
		border-radius: 0.625rem;
		padding: 0.875rem 1rem;
		margin: 0;
		user-select: all;
	}
</style>
