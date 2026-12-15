<script lang="ts">
	import type { LayoutProps } from './$types';
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { navigating } from '$app/state';
	import { release, submitOnce } from '../../lib/submitOnce';
	import ContactFooter from '../../lib/components/ContactFooter.svelte';
	let { data, children }: LayoutProps = $props();
	// One press per form (A7): a double press sends one request. Forms still work without script.
	let posting = $state(false);
	onMount(() => submitOnce(document, window, (on) => (posting = on)));
	afterNavigate(() => release(document, (on) => (posting = on)));
	// A press shows it was taken until the next page arrives (Dennis, 2026-12-12).
	const waiting = $derived(posting ? 'Saving. One moment…' : navigating.to ? 'Loading…' : '');
</script>

<!-- The frame a volunteer sees: one slim metal bar with the app's name, then the page,
     then the contact line at the foot. Scheduling and sign-up entry pages also show
     the contact card in their page head (Dom, 2026-12-15).
     There is no organizer menu here. -->
<div class="public-frame">
	<header class="bar">
		<div class="wrap narrow-public"><span class="brand-app">Volunteer HQ</span></div>
	</header>

	<p class="waiting" class:on={waiting !== ''} role="status">{waiting}</p>

	<div class="public">
		{@render children()}
	</div>

	<ContactFooter contact={data?.contact} />
</div>

<style>
	/* The "Saving" line: empty and hidden until a press or a page change, then shown after a short pause
	   so a fast page never flashes it. It sits over the top bar, and is announced. The pause is 120ms
	   (B20, 2026-12-12): a phone shows it well inside the 150ms Dennis asked for. */
	.waiting {
		position: fixed;
		inset: 0 0 auto 0;
		z-index: 10;
		margin: 0;
		padding: var(--space-2) var(--gutter);
		text-align: center;
		font-size: var(--fs-body);
		font-weight: 700;
		color: var(--text-strong);
		background: var(--azurite-wash);
		border-bottom: 1px solid var(--border-strong);
		visibility: hidden;
	}
	.waiting.on {
		visibility: visible;
		animation: wait-show 0s 0.12s both;
	}
	@keyframes wait-show {
		from { visibility: hidden; }
		to { visibility: visible; }
	}
	/* The pressed key keeps its size and says "Saving…" in place of its label. */
	.public :global(button[data-saving]) {
		position: relative;
		color: transparent;
		cursor: progress;
	}
	.public :global(button[data-saving])::after {
		content: attr(data-saving);
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--text-strong);
	}
	.public-frame {
		--public-max: 36rem;
	}
	@media (min-width: 768px) {
		.public-frame:has(:global(main.own)) {
			--public-max: 48rem;
		}
		.public-frame:has(:global(main.own.roomy)) {
			--public-max: var(--page-max);
		}
	}
	.narrow-public {
		max-width: var(--public-max);
		min-height: var(--control-h);
		display: flex;
		align-items: center;
	}
	.public :global(main.wrap) {
		max-width: var(--public-max);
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
