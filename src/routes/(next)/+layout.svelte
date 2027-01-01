<script lang="ts">
	import '@fontsource/atkinson-hyperlegible-next/400.css';
	import '@fontsource/atkinson-hyperlegible-next/600.css';
	import '../../lib/next/next.css';
	import { onMount, tick } from 'svelte';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import SignupStrip from '../../lib/next/motion/SignupStrip.svelte';
	import {
		capturePageNames,
		glidePageNames,
		mountMotion,
		settlePanel,
		type PageNamesSnapshot
	} from '../../lib/next/motion';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const PAGES = [
		{ href: '/next', label: 'Today’s Checklist' },
		{ href: '/next/pipeline', label: 'Pipeline' },
		{ href: '/next/people', label: 'People' },
		{ href: '/next/schedule', label: 'Schedule' },
		{ href: '/next/signatures', label: 'Signatures' },
		{ href: '/next/emails', label: 'Emails' },
		{ href: '/next/overview', label: 'Overview' }
	];

	const on = (href: string) => (href === '/next' ? data.path === '/next' : data.path.startsWith(href));
	const activePage = $derived(PAGES.find((p) => on(p.href)) ?? null);
	const isUnder = $derived(Boolean(activePage && data.path !== activePage.href));
	const isSeeAs = $derived(data.path.startsWith('/next/as'));
	// Overview (candidate-facing) and See As a Volunteer hide volunteer names
	const showSignups = $derived(!data.path.startsWith('/next/overview') && !isSeeAs);
	const colorsAttr = $derived(data.display?.colors && data.display.colors !== 'computer' ? data.display.colors : undefined);
	const movementAttr = $derived(data.display?.movement && data.display.movement !== 'computer' ? data.display.movement : undefined);

	$effect(() => {
		if (typeof document === 'undefined') return;
		const root = document.documentElement;
		if (movementAttr) root.dataset.movement = movementAttr;
		else delete root.dataset.movement;
		return () => {
			delete root.dataset.movement;
		};
	});

	let rootEl = $state<HTMLElement | null>(null);
	let navEl = $state<HTMLElement | null>(null);
	let moreBtnEl = $state<HTMLButtonElement | null>(null);
	let listEl = $state<HTMLElement | null>(null);
	let jsReady = $state(false);
	let pagesOpen = $state(false);
	let navSnap: PageNamesSnapshot | null = null;
	let stopList: (() => void) | null = null;

	onMount(() => {
		jsReady = true;
		if (!rootEl) return;
		return mountMotion(rootEl);
	});

	beforeNavigate(() => {
		navSnap = capturePageNames(navEl);
	});

	afterNavigate(async () => {
		stopList?.();
		stopList = null;
		pagesOpen = false;
		const snap = navSnap;
		navSnap = null;
		if (!snap) return;
		await tick();
		glidePageNames(navEl, snap);
	});

	async function togglePages() {
		if (pagesOpen) {
			stopList?.();
			stopList = null;
			pagesOpen = false;
			moreBtnEl?.focus({ preventScroll: true });
			return;
		}
		pagesOpen = true;
		await tick();
		stopList?.();
		stopList = listEl ? settlePanel(listEl, moreBtnEl) : null;
		const first = listEl?.querySelector<HTMLElement>('a');
		first?.focus({ preventScroll: true });
	}

	function onKeyDown(e: KeyboardEvent) {
		if (e.key === 'Escape' && pagesOpen) {
			e.preventDefault();
			togglePages();
		}
	}
</script>

<svelte:window onkeydown={onKeyDown} />

<div class="new-look" class:has-js={jsReady} data-colors={colorsAttr} data-movement={movementAttr} bind:this={rootEl}>
	{#if !isSeeAs && data.local}
		<p class="trial"><span class="wrap">Trial of the new look. Made-up people. Nothing leaves this Mac.</span></p>
	{:else if !isSeeAs && !data.mayEmail}
		<p class="trial"><span class="wrap">Book and cancel shifts, edit shift times and email addresses, and plan blank sheets in the earlier version for now. <a href="/schedule">Open the Earlier Version</a></span></p>
	{/if}

	{#if data.notReading && !isSeeAs}
		<p class="not-reading" role="alert"><span class="wrap"><strong>The app cannot read the spreadsheet right now.</strong> {data.notReading.why} {data.notReading.since} <a href="/home/connect">Check the Spreadsheet</a></span></p>
	{/if}

	{#if data.missed > 0 && !isSeeAs && data.path !== '/next/overview'}
		<p class="not-reading" role="status"><span class="wrap"><strong>{data.missed === 1 ? '1 change' : `${data.missed} changes`} did not go into the spreadsheet.</strong> <a href="/home/problems">{data.missed === 1 ? 'See the Change' : 'See the Changes'}</a></span></p>
	{/if}

	{#if showSignups && data.signups && data.signups.length > 0}
		<SignupStrip items={data.signups} today={data.today} path={data.path} />
	{/if}

	{#if !isSeeAs}
	<div class="wrap page-head">
		<nav class="page-names" class:is-under={isUnder} aria-label="Pages" bind:this={navEl}>
			{#each PAGES as p (p.href)}
				{@const exact = data.path === p.href}
				{@const current = on(p.href)}
				<span class="page-name" class:is-on={current} data-page={p.href}>
					{#if exact}
						<h1><a class="page-word" href={p.href} aria-current="page">{p.label}</a></h1>
						{#if page.data.sub}<span class="page-sub">{page.data.sub}</span>{/if}
					{:else}
						<a class="page-word" href={p.href} aria-current={current ? 'true' : undefined}>{p.label}</a>
					{/if}
				</span>
			{/each}
			{#if !activePage}
				<span class="page-name is-on page-fallback"><span class="page-word">Pages</span></span>
			{/if}
			<button
				type="button"
				class="key next-key page-more"
				aria-label="All Pages"
				aria-expanded={pagesOpen ? 'true' : 'false'}
				aria-controls="next-page-list"
				bind:this={moreBtnEl}
				onclick={togglePages}
			>
				<span class="page-more-mark" aria-hidden="true"></span>
			</button>
		</nav>
	</div>

	{#if pagesOpen && !isSeeAs}
		<div class="wrap page-list-slot">
			<div id="next-page-list" class="page-list" bind:this={listEl}>
				{#each PAGES as p (p.href)}
					{#if !activePage || p.href !== activePage.href || isUnder}
						<a class="key next-key page-list-btn" href={p.href}>{p.label}</a>
					{/if}
				{/each}
			</div>
		</div>
	{/if}
	{/if}

	{#if data.flash && !isSeeAs}
		<div class="wrap"><div class="flash" role="status">
			<p>{data.flash.words}</p>
			{#if data.flash.undo}
				<form method="POST" action="/next/save?/undo">
					<input type="hidden" name="change" value={data.flash.undo} />
					<input type="hidden" name="back" value={data.path} />
					<button class="key next-key">Undo</button>
				</form>
			{/if}
		</div></div>
	{/if}
	{@render children()}
	{#if !isSeeAs}
		<footer class="wrap foot-links">
			<a class="key next-key foot-btn" href="/next/as" aria-current={on('/next/as') ? 'true' : undefined}>See As a Volunteer</a>
			<a class="key next-key foot-btn" href="/next/settings" aria-current={on('/next/settings') ? 'true' : undefined}>Settings</a>
			<a class="key next-key foot-btn" href="/schedule">Open the Earlier Version</a>
			<form method="POST" action="/sign-out"><button class="key next-key foot-btn">Sign Out</button></form>
		</footer>
	{/if}
</div>

<style>
	.trial {
		background: var(--next-sand);
		color: var(--next-on-sand);
		font-size: var(--fs-label);
		padding: var(--space-1) 0;
		border-bottom: 1px solid var(--next-row);
	}
	.trial .wrap { display: block; }
	.not-reading {
		background: var(--surface-raised);
		color: var(--text);
		border-bottom: 2px solid var(--danger);
		padding: var(--space-2) 0;
	}
	.not-reading .wrap { display: block; }
	.flash {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
		margin-top: var(--space-3);
		padding: var(--space-2) var(--space-3);
		background: var(--next-sand);
		color: var(--next-on-sand);
		border-radius: var(--radius);
		font-weight: 600;
	}
	.foot-links {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
		padding-top: var(--space-4);
		padding-bottom: var(--space-6);
		margin-top: var(--space-6);
		position: relative;
	}
	.foot-links::before {
		content: '';
		position: absolute;
		top: 0;
		left: var(--gutter);
		right: var(--gutter);
		border-top: 1px solid var(--next-row);
	}
	.foot-btn {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
		background: var(--surface);
	}
	.foot-btn[aria-current='true'] {
		border-color: var(--text);
	}
	.page-head {
		padding-top: var(--space-4);
	}
	.page-names {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-4);
	}
	.page-name {
		display: inline-flex;
		align-items: baseline;
		gap: var(--space-2);
		white-space: nowrap;
	}
	.page-name.is-on {
		margin-inline-end: var(--space-1);
	}
	.page-name h1 {
		margin: 0;
		font-size: inherit;
		line-height: inherit;
	}
	.page-names a.page-word,
	.page-word {
		display: inline-block;
		min-height: var(--control-h);
		line-height: var(--control-h);
		color: var(--text-muted);
		font-size: var(--fs-body);
		font-weight: 600;
		transform-origin: 0 50%;
		transition: color .16s;
	}
	.page-names a.page-word:hover,
	.page-word:hover {
		color: var(--text);
	}
	.page-names .page-name.is-on a.page-word,
	.page-name.is-on .page-word {
		color: var(--text);
		text-decoration: underline 3px var(--next-action);
		text-underline-offset: .16em;
	}
	.page-names:not(.is-under) .page-name.is-on .page-word {
		font-size: var(--fs-title);
	}
	.page-sub {
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	.page-fallback {
		display: none;
	}
	.page-more,
	.page-list-slot {
		display: none;
	}
	.page-more-mark {
		display: block;
		width: 0;
		height: 0;
		border: 6px solid transparent;
		border-top: 7px solid currentColor;
		border-bottom: 0;
	}
	.page-more[aria-expanded='true'] .page-more-mark {
		transform: rotate(180deg);
	}
	.page-list {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-2);
		margin-top: var(--space-2);
		margin-bottom: var(--space-3);
		padding: var(--space-3);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
	}
	.page-list-btn {
		display: inline-flex;
		align-items: center;
		justify-content: flex-start;
		min-height: var(--control-h);
		padding: var(--space-2) var(--space-3);
		font-weight: 600;
		text-align: start;
		text-decoration: none;
	}
	@media (max-width: 1100px) {
		.page-sub { display: none; }
	}
	@media (max-width: 699px) {
		.has-js .page-names {
			flex-wrap: nowrap;
			align-items: center;
			gap: var(--space-2);
		}
		.has-js .page-name:not(.is-on),
		.has-js .page-sub {
			display: none;
		}
		.has-js .page-fallback {
			display: inline-flex;
		}
		.has-js .page-more {
			display: inline-grid;
			place-items: center;
			flex: none;
			width: var(--control-min);
			min-height: var(--control-h);
			padding: 0;
		}
		.has-js .page-list-slot {
			display: block;
		}
	}
</style>
