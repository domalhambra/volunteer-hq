<script lang="ts">
	import type { Fact } from './types';
	let { facts }: { facts: Fact[] } = $props();
</script>

<dl class="facts">
	{#each facts as f, i (i)}
		<div><dt>{f.label}</dt><dd class:open={f.open}>{#if f.href}<a href={f.href}>{f.value}</a>{:else}{f.value}{/if}</dd></div>
	{/each}
</dl>

<style>
	.facts { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-6); }
	.facts div { display: block; max-width: 100%; }
	dt, dd { display: inline; }
	dt { font-size: var(--fs-label); color: var(--text-muted); margin-inline-end: var(--space-2); }
	dd.open { font-weight: 600; }
</style>
