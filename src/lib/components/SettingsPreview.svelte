<script lang="ts">
	import type { Snippet } from 'svelte';

	// The "What this changes" side of a Settings question: who notices, then a small picture of what they see.
	let { label, who, dim = false, tabs, children }: { label: string; who?: string; dim?: boolean; tabs?: Snippet; children: Snippet } = $props();
</script>

<aside class="well q-preview" class:dim aria-label={`What this changes: ${label}`}>
	<div class="head">
		<span class="kicker">What this changes</span>
		{#if tabs}{@render tabs()}{:else if who}<span class="pill">{who}</span>{/if}
	</div>
	{@render children()}
</aside>

<style>
	.q-preview {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
	}
	@media (min-width: 54rem) {
		.q-preview {
			position: sticky;
			top: calc(var(--control-h) * 2);
		}
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}
	.kicker {
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--section-800);
		text-transform: uppercase;
		letter-spacing: 0.03em;
	}
	.dim {
		opacity: 0.55;
	}
</style>
