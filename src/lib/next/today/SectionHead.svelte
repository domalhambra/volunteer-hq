<script lang="ts">
	import type { Section } from '../types';
	import Figure from '../motion/Figure.svelte';

	let { section }: { section: Section } = $props();
</script>

{#if section.sheets !== null}
	<div class="sheet-head" class:is-out={section.sheets === 'blank'} class:is-in={section.sheets === 'completed'}>
		<h2 class="sec-head">{section.title} <span class="sec-count"><Figure value={section.count} prefix="(" suffix=")" /></span></h2>
		{#if section.flow.length > 0}
			<p class="lane-way">
				{#each section.flow as part, i (i)}
					{#if i > 0}<span class="lane-arrow" aria-hidden="true">→</span>{/if}
					<b>{part}</b>
				{/each}
			</p>
		{/if}
	</div>
{:else}
	<h2 class="sec-head">{section.title} <span class="sec-count"><Figure value={section.count} prefix="(" suffix=")" /></span></h2>
{/if}

<style>
	.sec-head {
		margin: 0 0 var(--space-2);
		font-size: var(--fs-h2);
		line-height: var(--lh-tight);
		color: var(--text-strong);
	}
	.sec-count {
		margin-inline-start: var(--space-1);
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	.sheet-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-4);
		padding: var(--space-2) var(--space-3);
		margin: 0 0 var(--space-2);
		border-radius: var(--radius);
	}
	.sheet-head .sec-head {
		margin: 0;
	}
	.sheet-head.is-out {
		border: 2px dashed var(--border);
	}
	.sheet-head.is-in {
		background: var(--next-action-deep);
		color: var(--next-on-action);
		border: 2px solid var(--next-action-deep);
	}
	.sheet-head.is-in .sec-head,
	.sheet-head.is-in .sec-count {
		color: inherit;
	}
	.lane-way {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--fs-label);
	}
</style>
