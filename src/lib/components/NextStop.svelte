<script lang="ts">
	import StopDisc from './StopDisc.svelte';
	/** The foot of a job screen (Task 15): the stop this job moves people to, and how many are there. */
	let { n, name, count, href }: { n: number; name: string; count: number; href: string } = $props();
</script>

<p class="next-stop quiet">
	Next in the pipeline: <StopDisc {n} {name} sm />
	<a {href}>{name}</a>, {count}
	{count === 1 ? 'person' : 'people'} there.
</p>

<style>
	.next-stop {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1);
		margin-top: var(--gap-group);
	}
</style>
