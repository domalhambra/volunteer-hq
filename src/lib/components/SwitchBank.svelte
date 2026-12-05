<script lang="ts">
	type Item = { href: string; label: string; count?: string | number; current?: boolean; value?: string };

	// Links by default. With `form`, each key is a submit button of that form instead (name "filter", the item's `value`),
	// so a page with typed fields can change a filter without losing them. `formnovalidate`: a filter is not a sign-up, so a
	// required field left empty must not stop it.
	let { label, items, form }: { label: string; items: Item[]; form?: string } = $props();
</script>

<nav class="bank" aria-label={label}>
	{#each items as item (item.href)}
		{#if form}
			<button type="submit" {form} formnovalidate name="filter" value={item.value ?? item.href} aria-current={item.current ? 'true' : undefined}>{item.label}</button>
		{:else}
			<a href={item.href} aria-current={item.current ? 'page' : undefined}
				>{item.label}
				{#if item.count !== undefined}<span class="count">{item.count}</span>{/if}</a
			>
		{/if}
	{/each}
</nav>
