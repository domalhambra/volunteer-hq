<script lang="ts">
	type Item = { href: string; label: string; count?: string | number; current?: boolean };

	let { label, items }: { label: string; items: Item[] } = $props();
</script>

<nav class="bank" aria-label={label}>
	{#each items as item (item.href)}
		<a href={item.href} aria-current={item.current ? 'page' : undefined}
			>{item.label}
			{#if item.count !== undefined}<span class="count">{item.count}</span>{/if}</a
		>
	{/each}
</nav>
