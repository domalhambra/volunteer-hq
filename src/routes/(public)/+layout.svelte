<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { release, submitOnce } from '../../lib/submitOnce';
	let { children } = $props();
	// One press per form (A7): a double press sends one request. Forms still work without script.
	onMount(() => submitOnce(document, window));
	afterNavigate(() => release(document));
</script>

<!-- The frame a volunteer sees: one slim metal bar with the app's name, then the page.
     There is no organizer menu here. -->
<header class="bar">
	<div class="wrap narrow-public"><span class="brand-app">Volunteer HQ</span></div>
</header>

<div class="public">
	{@render children()}
</div>

<style>
	.narrow-public {
		max-width: 36rem;
		min-height: var(--control-h);
		display: flex;
		align-items: center;
	}
	.public :global(main.wrap) {
		max-width: 36rem;
		margin: 0 auto;
		width: 100%;
	}
	/* A phone is held in one hand: controls here stand a little taller than the organizer's. */
	.public :global(.key) {
		min-height: calc(var(--control-h) + var(--space-2));
	}
	.public :global(input[type='text']),
	.public :global(input[type='email']),
	.public :global(input[type='tel']),
	.public :global(textarea),
	.public :global(select) {
		width: 100%;
		min-height: calc(var(--control-h) + var(--space-2));
	}
	/* A choice is a key you can tick: the whole line is the target. */
	.public :global(.choice) {
		padding: 0 var(--space-3);
		border: 1px solid var(--control-edge);
		border-radius: var(--radius);
		background: var(--surface-raised);
	}
	.public :global(.choice:has(input:checked)) {
		background: var(--sunk);
		border-color: var(--section-400);
		box-shadow: var(--inset-key);
		font-weight: 700;
	}
	.public :global(.choice:has(input:focus-visible)) {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.public :global(fieldset) {
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		padding: var(--pad-card) var(--space-4);
	}
</style>
