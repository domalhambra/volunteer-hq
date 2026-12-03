<script lang="ts">
	import '@fontsource/atkinson-hyperlegible/400.css';
	import '@fontsource/atkinson-hyperlegible/700.css';
	import '#lib/styles/tokens.css';
	import '#lib/styles/materials.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}

<style>
	/* What the tokens and materials do not cover yet: the page container of the
	   pages that have not moved to .wrap, and the old button. */
	:global(main:not(.wrap)) {
		max-width: 45rem;
		margin: 0 auto;
		padding: 3rem var(--gutter) 4rem;
		display: flex;
		flex-direction: column;
		gap: var(--gap-row);
	}

	:global(.button) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: var(--control-h);
		padding: 0 var(--space-4);
		border: 1px solid var(--accent-fill);
		border-radius: var(--radius);
		background: var(--accent-fill);
		color: var(--accent-on-fill);
		font: inherit;
		font-weight: 700;
		text-decoration: none;
		cursor: pointer;
	}

	:global(.button.secondary) {
		background: transparent;
		color: var(--link);
	}
</style>
