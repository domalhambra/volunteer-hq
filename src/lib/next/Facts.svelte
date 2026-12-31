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
	.facts div { display: flex; flex-wrap: wrap; gap: 0 var(--space-2); align-items: baseline; }
	dt { font-size: var(--fs-label); color: var(--text-muted); }
	dd.open { font-weight: 700; }
</style>
