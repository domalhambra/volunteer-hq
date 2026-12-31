<script lang="ts">
	let { query, onQueryChange }: { query: string; onQueryChange: (value: string) => void } = $props();
</script>

<div class="loc-find">
	<label class="sr" for="loc-find">Find a Location by Name, Address or Ward</label>
	<input
		id="loc-find"
		class="loc-find-field"
		type="search"
		name="q"
		placeholder="Name, address or ward"
		value={query}
		oninput={(e) => onQueryChange(e.currentTarget.value)}
	/>
	<button type="submit" class="sr" tabindex="-1">Search</button>
</div>

<style>
	.loc-find {
		flex: 0 1 16rem;
		width: 16rem;
		max-width: 100%;
		min-width: 0;
	}
	.loc-find-field {
		width: 100%;
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-body);
	}
	@media (max-width: 480px) {
		.loc-find {
			flex: 1 1 100%;
			width: 100%;
		}
	}
</style>
