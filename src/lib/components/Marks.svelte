<script lang="ts">
	// The same marks everywhere (design rule 10): a filled dot is a person booked,
	// a dashed dot a person who is tentative, an amber ring an open spot.
	let { booked, pencilled, open, sm = false }: { booked: number; pencilled: number; open: number; sm?: boolean } = $props();
	const label = $derived(`${booked} booked, ${pencilled} tentative, ${open} open`);
</script>

<span class="marks" class:sm role="img" aria-label={label}>
	{#each { length: booked } as _, i (i)}<span class="dot"></span>{/each}
	{#each { length: pencilled } as _, i (i)}<span class="dot dashed"></span>{/each}
	{#each { length: open } as _, i (i)}<span class="dot ring"></span>{/each}
</span>
