<script lang="ts">
	import type { Today } from '../types';
	import Figure from '../motion/Figure.svelte';

	let { totals }: { totals: Today['totals'] } = $props();

	function listHref(label: string): string {
		const lower = label.trim().toLowerCase();
		if (lower === 'reported') return '/next/signatures?list=reported#sigs-records';
		if (lower === 'counted') return '/next/signatures?list=counted#sigs-records';
		if (lower === 'verified') return '/next/signatures?list=verified#sigs-checks';
		return '/next/signatures';
	}
</script>

<aside class="counts-section" aria-labelledby="signatures-head">
	<h2 id="signatures-head" class="sec-head">Signatures</h2>
	<ul class="counts-grid">
		{#each totals as item (item.label)}
			<li class="stat-box">
				<span class="stat-top">
					<span class="stat-label">{item.label}</span>
					<a class="stat-more" href={listHref(item.label)}>See the List</a>
				</span>
				{#if item.n !== null}
					<span class="stat-num"><Figure value={item.n} /></span>
				{:else}
					<span class="stat-missing">Not in the spreadsheet yet</span>
				{/if}
				<span class="stat-desc">{item.note}</span>
			</li>
		{/each}
	</ul>
	<a class="see-all" href="/next/signatures">See Where All the Signatures Are</a>
</aside>

<style>
	.see-all { justify-self: start; align-self: flex-start; font-weight: 600; min-height: var(--control-min); display: inline-flex; align-items: center; }
	.counts-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
	}
	.sec-head {
		margin: 0;
		font-size: var(--fs-h2);
		line-height: var(--lh-tight);
		color: var(--text-strong);
	}
	.counts-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-3);
	}
	@media (min-width: 640px) and (max-width: 999px) {
		.counts-grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	.stat-box {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
	}
	.stat-top {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-2);
	}
	.stat-label {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-strong);
	}
	.stat-more {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.stat-num {
		font-size: var(--fs-stat);
		font-weight: 600;
		line-height: var(--lh-tight);
		font-variant-numeric: tabular-nums;
		color: var(--text-strong);
	}
	.stat-missing {
		font-size: var(--fs-body);
		color: var(--text-muted);
	}
	.stat-desc {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
</style>
