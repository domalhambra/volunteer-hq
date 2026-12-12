<script lang="ts">
	import { PRIORITY_LEGEND, PRIORITY_ONLY_LEGEND } from '../schedule/priorities';

	let { only = false }: { only?: boolean } = $props();
</script>

<p class="priority-legend">{only ? PRIORITY_ONLY_LEGEND : PRIORITY_LEGEND}</p>

<style>
	.priority-legend {
		margin: 0;
		font-size: var(--fs-body);
		font-weight: 700;
		color: var(--limonite-ink);
	}
</style>
