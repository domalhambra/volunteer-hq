<script lang="ts">
	// The same marks everywhere (design rule 10): a filled dot is a person booked,
	// a dashed dot a person pencilled in, an amber ring an open spot.
	let { booked, pencilled, open }: { booked: number; pencilled: number; open: number } = $props();
	const label = $derived(`${booked} booked, ${pencilled} pencilled in, ${open} open`);
</script>

<span class="marks" role="img" aria-label={label}>
	{#each { length: booked } as _, i (i)}<span class="dot"></span>{/each}
	{#each { length: pencilled } as _, i (i)}<span class="dot dashed"></span>{/each}
	{#each { length: open } as _, i (i)}<span class="dot ring"></span>{/each}
</span>

<style>
	.marks {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 5px;
		vertical-align: middle;
	}
	.dot {
		box-sizing: border-box;
		width: 16px;
		height: 16px;
		border-radius: 50%;
		background: #16181d;
	}
	.dashed {
		background: #fff;
		border: 2px dashed #16181d;
	}
	.ring {
		background: #fff;
		border: 3px solid #b45f06;
	}
</style>
