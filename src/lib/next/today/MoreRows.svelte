<script lang="ts">
	import type { Snippet } from 'svelte';
	import { settle } from '../settle';

	let { count, noun = '', children }: { count: number; noun?: string; children: Snippet } = $props();
</script>

<details class="more-rows" use:settle>
	<summary class="more-btn">
		<span class="when-closed">Show {count} More{noun ? ` ${noun}` : ''}</span>
		<span class="when-open">Show Fewer</span>
		<span class="chev" aria-hidden="true"></span>
	</summary>
	<div class="more-body">
		{@render children()}
	</div>
</details>

<style>
	details.more-rows > summary.more-btn {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		width: fit-content;
		max-width: 100%;
		min-height: var(--control-h);
		padding: var(--space-1) 0;
		margin-top: var(--space-1);
		list-style: none;
		background: transparent;
		background-image: none;
		border: 0;
		border-radius: 0;
		box-shadow: none;
		color: var(--text);
		font-weight: 700;
		text-decoration: underline 1px;
		text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
		text-underline-offset: 5px;
	}
	details.more-rows > summary.more-btn::-webkit-details-marker {
		display: none;
	}
	details.more-rows > summary.more-btn::after {
		content: none;
		display: none;
	}
	details.more-rows > summary.more-btn:hover {
		background: transparent;
		background-image: none;
		color: var(--next-action);
		text-decoration-color: currentColor;
	}
	details.more-rows[open] > summary.more-btn,
	details.more-rows > summary.more-btn:active {
		background: transparent;
		background-image: none;
		box-shadow: none;
	}
	details.more-rows:not([open]) > summary.more-btn .when-open,
	details.more-rows:global([data-shutting='yes']) > summary.more-btn .when-open {
		display: none;
	}
	details.more-rows[open]:not([data-shutting='yes']) > summary.more-btn .when-closed {
		display: none;
	}
	.chev {
		display: inline-block;
		flex: none;
		border: 5px solid transparent;
		border-top: 6px solid currentColor;
		border-bottom: 0;
	}
	details.more-rows[open]:not([data-shutting='yes']) > summary.more-btn .chev {
		transform: rotate(180deg);
	}
	@keyframes more-rise {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}
	details.more-rows[open]:not([data-shutting='yes']) .more-body :global(ul > li) {
		animation: more-rise 160ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
	}
	details.more-rows[open]:not([data-shutting='yes']) .more-body :global(ul > li:nth-child(1)) { animation-delay: 0ms; }
	details.more-rows[open]:not([data-shutting='yes']) .more-body :global(ul > li:nth-child(2)) { animation-delay: 40ms; }
	details.more-rows[open]:not([data-shutting='yes']) .more-body :global(ul > li:nth-child(3)) { animation-delay: 80ms; }
	details.more-rows[open]:not([data-shutting='yes']) .more-body :global(ul > li:nth-child(4)) { animation-delay: 120ms; }
	details.more-rows[open]:not([data-shutting='yes']) .more-body :global(ul > li:nth-child(5)) { animation-delay: 160ms; }
	details.more-rows[open]:not([data-shutting='yes']) .more-body :global(ul > li:nth-child(6)) { animation-delay: 200ms; }
	details.more-rows[open]:not([data-shutting='yes']) .more-body :global(ul > li:nth-child(7)) { animation-delay: 240ms; }
	details.more-rows[open]:not([data-shutting='yes']) .more-body :global(ul > li:nth-child(8)) { animation-delay: 280ms; }
	details.more-rows[open]:not([data-shutting='yes']) .more-body :global(ul > li:nth-child(n + 9)) { animation: none; }
	@media (prefers-reduced-motion: reduce) {
		details.more-rows[open]:not([data-shutting='yes']) .more-body :global(ul > li) {
			animation: none;
		}
	}
</style>
