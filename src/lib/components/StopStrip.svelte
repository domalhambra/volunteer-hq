<script lang="ts">
	/**
	 * Where one person is on the line (Task 15): a bar per stop, seven, or five
	 * with the petition off. Stops done are filled, the current one is taller.
	 * The words beside it carry the meaning; the bars only repeat it.
	 */
	let { stops, at }: { stops: { n: number; name: string }[]; at: number } = $props();
	const current = $derived(stops.find((s) => s.n === at));
</script>

<div class="strip" role="img" aria-label={current ? `Stop ${current.n} of ${stops.length}, ${current.name}` : `${stops.length} stops`}>
	{#each stops as s (s.n)}
		<span class="seg" class:done={s.n < at} class:now={s.n === at} title={`${s.n} ${s.name}`}></span>
	{/each}
</div>

<style>
	.strip {
		display: flex;
		align-items: flex-end;
		gap: var(--space-1);
		max-width: 24rem;
		height: 1.25em;
	}
	.seg {
		flex: 1;
		height: 0.5em;
		border-radius: var(--radius);
		background: var(--border);
	}
	.done {
		background: var(--accent-fill);
	}
	.now {
		height: 1.25em;
		background: var(--accent-fill);
		outline: 2px solid var(--text);
		outline-offset: 1px;
	}
</style>
