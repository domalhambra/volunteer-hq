<script lang="ts">
	import '@fontsource/atkinson-hyperlegible/400.css';
	import '@fontsource/atkinson-hyperlegible/700.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}

<style>
	:global(body) {
		margin: 0;
		background: #f4f5f7;
		color: #16181d;
		font-family: 'Atkinson Hyperlegible', system-ui, sans-serif;
		font-size: 1.125rem;
		line-height: 1.5;
	}

	:global(main) {
		max-width: 45rem;
		margin: 0 auto;
		padding: 3rem 1.5rem 4rem;
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	:global(h1) {
		margin: 0;
		font-size: 2.25rem;
		line-height: 1.15;
	}

	:global(h2) {
		margin: 0;
		font-size: 1.375rem;
	}

	:global(p) {
		margin: 0;
	}

	:global(a) {
		color: #1d4ed8;
	}

	:global(.quiet) {
		color: #4a4f5a;
	}

	:global(.button) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 3.5rem;
		padding: 0 1.75rem;
		border: 2px solid #1d4ed8;
		border-radius: 0.75rem;
		background: #1d4ed8;
		color: #fff;
		font: inherit;
		font-size: 1.25rem;
		font-weight: 700;
		text-decoration: none;
		cursor: pointer;
	}

	:global(.button.secondary) {
		background: transparent;
		color: #1d4ed8;
	}

	:global(.button:focus-visible),
	:global(a:focus-visible),
	:global(input:focus-visible) {
		outline: 3px solid #16181d;
		outline-offset: 3px;
	}

	:global(.attention) {
		padding: 1rem 1.25rem;
		border-radius: 0.75rem;
		background: #fff4e5;
		color: #7a3e00;
	}

	:global(.card) {
		padding: 1.25rem;
		border-radius: 0.875rem;
		background: #fff;
		border: 1px solid #d5d9e0;
	}
</style>
