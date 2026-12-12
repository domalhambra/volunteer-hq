<script lang="ts">
	// The picked tray (spec 4.3): what is picked, each with its remove link, and
	// Next. Nothing is booked yet; every link is a plain address, so Back walks it.
	import Button from './Button.svelte';

	let {
		tray,
		nextHref,
		primary = true
	}: {
		tray: { key: string; words: string; removeHref: string }[];
		nextHref: string;
		/** Next is the page's filled key unless something above it is due (G21). */
		primary?: boolean;
	} = $props();
</script>

{#if tray.length}
	<section class="tray" aria-label="Picked shifts">
		<p><b>{tray.length} {tray.length === 1 ? 'shift' : 'shifts'} picked.</b> Not booked yet.</p>
		<ul>
			{#each tray as t (t.key)}
				<li><span>{t.words}</span><a class="remove" href={t.removeHref} data-sveltekit-noscroll>Never mind, remove this shift</a></li>
			{/each}
		</ul>
		<p><Button variant={primary ? 'primary' : 'action'} href={nextHref}>Finish your booking</Button></p>
	</section>
{/if}

<style>
	.tray {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-3);
		background: var(--azurite-wash);
		border: 2px solid var(--accent-fill);
		border-radius: var(--radius);
		color: var(--text);
	}
	p {
		margin: 0;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		column-gap: var(--space-3);
	}
	.remove {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		color: var(--link);
	}
</style>
