<script lang="ts">
	/**
	 * Renders a real VHQ 1.0 public volunteer page inside `.as-light-canvas`
	 * with the exact same Volunteer HQ slim metal bar and ContactFooter from
	 * `(public)/+layout.svelte`, keeping light public styling intact even when
	 * `/next` is in dark mode.
	 */
	import type { Snippet } from 'svelte';
	import ContactFooter from '../../components/ContactFooter.svelte';
	import type { Contact } from '../../schedule/contact';

	let {
		contact,
		children
	}: {
		contact: Contact;
		children: Snippet;
	} = $props();
</script>

<div class="as-light-canvas">
	<div class="public-frame">
		<header class="bar">
			<div class="wrap narrow-public"><span class="brand-app">Volunteer HQ</span></div>
		</header>

		<div class="public">
			{@render children()}
		</div>

		<ContactFooter {contact} />
	</div>
</div>

<style>
	.as-light-canvas {
		min-height: calc(100dvh - 4rem);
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
