<script lang="ts">
	/**
	 * The stop marker (G1): one numbered disc in one color, beside a person's
	 * name wherever their stop shows. It means only where on the line; state
	 * stays in the tag's words and color.
	 */
	let { n, name, sm = false }: { n: number; name: string; sm?: boolean } = $props();
</script>

<span class="stop-disc" class:sm role="img" aria-label={`Stop ${n}, ${name}`} title={`Stop ${n}, ${name}`}>{n}</span>

<style>
	.stop-disc {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 1.7em;
		height: 1.7em;
		border-radius: 999px;
		background: var(--accent-fill);
		color: var(--accent-on-fill);
		font-weight: 700;
		font-size: var(--fs-body);
		line-height: 1;
	}
	.sm {
		width: 1.45em;
		height: 1.45em;
		font-size: var(--fs-label);
	}
</style>
