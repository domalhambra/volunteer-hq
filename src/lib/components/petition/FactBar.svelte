<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = { facts: { label: string; value: string }[]; children?: Snippet };
	let { facts, children }: Props = $props();
	// The leading number is the fact; the words after it say what it counts.
	const split = (value: string) => {
		const m = value.match(/^([\d,.]+)(.*)$/);
		return m ? { lead: m[1], rest: m[2] } : { lead: '', rest: value };
	};
</script>

<dl class="card factbar">
	{#each facts as f (f.label)}
		{@const v = split(f.value)}
		<div><dt>{f.label}</dt><dd>{#if v.lead}<strong>{v.lead}</strong>{/if}{v.rest}</dd></div>
	{/each}
	{#if children}<div class="go">{@render children()}</div>{/if}
</dl>

<style>
	.factbar { display: grid; grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr)); align-items: end; gap: var(--gap-item) var(--space-6); margin: 0; }
	dt { font-size: var(--fs-label); color: var(--text-muted); }
	dd { margin: 0; }
	.go { grid-column: 1 / -1; justify-self: start; }
</style>
