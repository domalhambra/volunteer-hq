<script lang="ts">
	let { label, earlier, later }: { label: string; earlier: string; later: string } = $props();
</script>

<nav class="bank stepper" aria-label={label}>
	<a class="prev" href={earlier}>Earlier</a>
	<a class="next" href={later}>Later</a>
</nav>
