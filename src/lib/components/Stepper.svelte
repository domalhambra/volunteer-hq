<script lang="ts">
	let {
		label,
		earlier,
		later,
		earlierWord = 'Earlier',
		laterWord = 'Later'
	}: { label: string; earlier: string; later: string; earlierWord?: string; laterWord?: string } = $props();
</script>

<nav class="bank stepper" aria-label={label}>
	<a class="prev" href={earlier}>{earlierWord}</a>
	<a class="next" href={later}>{laterWord}</a>
</nav>
