<script lang="ts">
	import '@fontsource/encode-sans/400.css';
	import '@fontsource/encode-sans/600.css';
	import '../../lib/next/next.css';
	import { page } from '$app/state';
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
</script>

<div class="next">
	<p class="trial"><span class="wrap">{data.local ? 'Trial of the new look. Made-up people. Nothing leaves this Mac.' : 'Trial of the new look. Changes are saved to the connected spreadsheet.'}</span></p>
	<nav class="wrap names" aria-label="Pages">
		{#each PAGES as p (p.href)}
			{#if data.path === p.href}<span class="name-on"><h1><a href={p.href} aria-current="page">{p.label}</a></h1>{#if page.data.sub}<span class="sub">{page.data.sub}</span>{/if}</span>
			{:else}<a href={p.href} aria-current={on(p.href) ? 'true' : undefined}>{p.label}</a>{/if}
		{/each}
	</nav>
	{#if data.flash}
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
	<footer class="wrap foot-links"><a href="/next/settings" aria-current={on('/next/settings') ? 'true' : undefined}>Settings</a> <a href="/next/as" aria-current={on('/next/as') ? 'true' : undefined}>See As a Volunteer</a></footer>
</div>

<style>
	.trial { background: var(--next-sand); font-size: var(--fs-label); padding: var(--space-1) 0; }
	.trial .wrap { display: block; }
	.flash { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-4); margin-top: var(--space-3); padding: var(--space-2) var(--space-3); background: var(--next-sand); border-radius: var(--radius); font-weight: 700; }
	.foot-links { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-6); padding-top: var(--space-4); padding-bottom: var(--space-6); margin-top: var(--space-6); position: relative; }
	.foot-links::before { content: ''; position: absolute; top: 0; left: var(--gutter); right: var(--gutter); border-top: 1px solid var(--next-row); }
	.foot-links a { display: inline-flex; align-items: center; min-height: var(--control-h); }
	.names { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-4); padding-top: var(--space-4); }
	.names a { display: inline-flex; align-items: center; min-height: var(--control-h); color: var(--text-muted); font-weight: 600; }
	.name-on { display: inline-flex; align-items: baseline; gap: var(--space-2); white-space: nowrap; margin-inline-end: var(--space-1); }
	.names h1 { font-size: var(--fs-title); }
	.names h1 a, .names a[aria-current] { color: var(--text); text-decoration: underline 3px var(--next-action); text-underline-offset: .16em; }
	.sub { color: var(--text-muted); font-variant-numeric: tabular-nums; }
	@media (max-width: 1100px) { .sub { display: none; } }
</style>
