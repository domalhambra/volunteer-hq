<script lang="ts">
	import type { SheetBadge } from '../schedule/sheetBadge';

	// The sheet badge (G4): a small stack of paper, the count large, the kind in
	// words. Color is only on the thin left edge: azurite for a count, limonite
	// for their guess, graphite for signed sheets, malachite for their own on
	// the record. Red stays for late.
	let { badge }: { badge: SheetBadge } = $props();
	const cls = $derived(badge.tone === 'need' ? 'need' : `need ${badge.tone}`);
</script>

<span class={cls}>
	<span class="paper-icon" aria-hidden="true"></span>
	<b>{badge.n.toLocaleString('en-US')}</b>
	<span>{badge.unit}</span>
	<span class="what">{badge.what}</span>
</span>

<style>
	.need {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		align-self: flex-start;
		column-gap: 0.45em;
		max-width: 100%;
		padding: 0.15em 0.6em 0.15em 0.5em;
		background: var(--paper);
		border: 1px solid var(--paper-edge);
		border-left: 4px solid var(--accent-fill);
		border-radius: var(--radius);
	}
	.need.said {
		border-left-color: var(--limonite-fill);
	}
	.need.signed {
		border-left-color: var(--section-800);
	}
	.need.own {
		border-left-color: var(--success-fill);
	}
	b {
		/* The number reads first: a third larger than body text, as the mockup's 24px. */
		font-size: calc(var(--fs-body) * 4 / 3);
		line-height: 1;
		color: var(--text-strong);
	}
	.what {
		color: var(--text-muted);
	}
	/* Two sheets, one behind the other. */
	.paper-icon {
		flex: none;
		width: 0.75em;
		height: 0.9em;
		margin: 0.2em 0.2em 0 0;
		background: var(--paper);
		border: 1px solid var(--text-muted);
		border-radius: 1px;
		box-shadow:
			3px -3px 0 -1px var(--paper),
			3px -3px 0 0 var(--text-muted);
	}
</style>
