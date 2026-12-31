<script lang="ts">
	import '../../lib/next/next.css';
	import type { LayoutProps } from './$types';
	let { data, children }: LayoutProps = $props();

	const PAGES = [
		{ href: '/next', label: 'Today’s Checklist' },
		{ href: '/next/people', label: 'People' }
	];
	const on = (href: string) => (href === '/next' ? data.path === '/next' : data.path.startsWith(href));
</script>

<div class="next">
	<p class="trial"><span class="wrap">Trial of the new look. Made-up people. Nothing is saved.</span></p>
	<nav class="wrap names" aria-label="Pages">
		{#each PAGES as p (p.href)}
			{#if data.path === p.href}<h1><a href={p.href} aria-current="page">{p.label}</a></h1>
			{:else}<a href={p.href} aria-current={on(p.href) ? 'true' : undefined}>{p.label}</a>{/if}
		{/each}
	</nav>
	{@render children()}
</div>

<style>
	.trial { background: var(--next-sand); font-size: var(--fs-label); padding: var(--space-1) 0; }
	.trial .wrap { display: block; }
	.names { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-4); padding-top: var(--space-4); }
	.names a { display: inline-flex; align-items: center; min-height: var(--control-h); color: var(--text-muted); font-weight: 700; }
	.names h1 a, .names a[aria-current] { color: var(--text-strong); text-decoration: underline 3px var(--next-action); text-underline-offset: .22em; }
</style>
