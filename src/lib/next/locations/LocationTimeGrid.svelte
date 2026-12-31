<script lang="ts">
	import type { LocationTimeGrid } from './types';

	let {
		grid,
		locationName
	}: {
		grid: LocationTimeGrid;
		locationName: string;
	} = $props();
</script>

{#if !grid.hasTimes}
	<p class="quiet">
		{grid.isRecurring
			? `No recurring times for ${locationName} yet.`
			: `No one-off times for ${locationName} yet.`}
	</p>
{:else}
	<!-- Desktop weekly / date column grid (>= 760px) -->
	<div
		class="lp-tcal"
		class:is-once={!grid.isRecurring}
		style="--tcal-cols: {grid.columns.length};"
	>
		<div class="lp-tcal-head">
			<span class="lp-tcal-corner" aria-hidden="true"></span>
			{#each grid.columns as col (col.key)}
				<span class="lp-tcal-dayhd" aria-label={col.label}>{col.shortLabel}</span>
			{/each}
		</div>
		<div class="lp-tcal-body">
			<div class="lp-tcal-hours" aria-hidden="true">
				{#each grid.hours as hr (hr.hour)}
					<span class="lp-tcal-hlbl" style="top: {hr.topPct.toFixed(2)}%;">{hr.label}</span>
				{/each}
			</div>
			<div class="lp-tcal-cols">
				{#each grid.columns as col (col.key)}
					<div class="lp-tcal-col" class:is-empty={col.blocks.length === 0}>
						{#each grid.hours as hr (hr.hour)}
							<span class="lp-tcal-hline" style="top: {hr.topPct.toFixed(2)}%;"></span>
						{/each}
						{#each col.blocks as blk (blk.key)}
							<div
								class="lp-tcal-block"
								style="top: {blk.topPct.toFixed(2)}%; height: {blk.heightPct.toFixed(2)}%;"
							>
								<span class="lp-tcal-btime">{blk.timeText}</span>
								<span class="lp-tcal-bspots">{blk.spotsText}</span>
							</div>
						{/each}
					</div>
				{/each}
			</div>
		</div>
	</div>

	<!-- Phone stacked list (< 760px) -->
	<div class="lp-tcal-phone">
		{#each grid.columns as col (col.key)}
			<div class="lp-tcal-prow" class:is-empty={col.blocks.length === 0}>
				<span class="lp-tcal-pday">{col.label}</span>
				<div class="lp-tcal-pslots">
					{#if col.blocks.length === 0}
						<span class="quiet lp-tcal-none">No shifts</span>
					{:else}
						{#each col.blocks as blk (blk.key)}
							<div class="lp-tcal-block lp-tcal-block-phone">
								<span class="lp-tcal-btime">{blk.timeText}</span>
								<span class="lp-tcal-bspots">{blk.spotsText}</span>
							</div>
						{/each}
					{/if}
				</div>
			</div>
		{/each}
	</div>
{/if}

<style>
	.quiet {
		margin: 0;
		color: var(--text-muted);
	}
	.lp-tcal {
		display: none;
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
		overflow: hidden;
		background: var(--section-100);
		max-width: 100%;
	}
	.lp-tcal.is-once {
		max-width: 54rem;
	}
	.lp-tcal-head {
		display: grid;
		grid-template-columns: 3.5rem repeat(var(--tcal-cols), minmax(0, 1fr));
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	.lp-tcal-corner {
		border-right: 1px solid var(--next-row);
	}
	.lp-tcal-dayhd {
		padding: var(--space-2);
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
		text-align: center;
		border-right: 1px solid var(--next-row);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.lp-tcal-dayhd:last-child {
		border-right: none;
	}
	.lp-tcal-body {
		display: grid;
		grid-template-columns: 3.5rem minmax(0, 1fr);
		min-height: 15rem;
	}
	.lp-tcal-hours {
		position: relative;
		background: var(--surface);
		border-right: 1px solid var(--next-row);
	}
	.lp-tcal-hlbl {
		position: absolute;
		left: 0;
		right: var(--space-2);
		padding-top: var(--space-1);
		font-size: var(--fs-label);
		line-height: 1;
		color: var(--text-muted);
		text-align: end;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.lp-tcal-cols {
		display: grid;
		grid-template-columns: repeat(var(--tcal-cols), minmax(0, 1fr));
	}
	.lp-tcal-col {
		position: relative;
		border-right: 1px solid var(--next-row);
		background: var(--surface);
		min-width: 0;
	}
	.lp-tcal-col:last-child {
		border-right: none;
	}
	.lp-tcal-hline {
		position: absolute;
		left: 0;
		right: 0;
		height: 1px;
		background: var(--next-row);
		pointer-events: none;
	}
	.lp-tcal-block {
		position: absolute;
		left: var(--space-1);
		right: var(--space-1);
		z-index: 2;
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-2);
		background: var(--surface-raised);
		color: var(--text);
		border: 1px solid var(--next-action);
		border-left: 3px solid var(--next-action);
		border-radius: var(--radius-key);
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 0;
		overflow: hidden;
	}
	.lp-tcal-btime {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
		line-height: var(--lh-tight);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.lp-tcal-bspots {
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
		line-height: var(--lh-tight);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* Phone stacked view (< 760px) */
	.lp-tcal-phone {
		display: grid;
		border-top: 1px solid var(--border);
	}
	.lp-tcal-prow {
		display: grid;
		grid-template-columns: 7rem minmax(0, 1fr);
		align-items: center;
		gap: var(--space-2) var(--space-3);
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--next-row);
	}
	.lp-tcal-pday {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
	}
	.lp-tcal-prow.is-empty .lp-tcal-pday {
		color: var(--text-muted);
		font-weight: 400;
	}
	.lp-tcal-pslots {
		display: grid;
		gap: var(--space-2);
	}
	.lp-tcal-block-phone {
		position: static;
		min-height: var(--control-h);
		padding: var(--space-2) var(--space-3);
	}
	.lp-tcal-none {
		font-size: var(--fs-label);
	}

	@media (min-width: 760px) {
		.lp-tcal {
			display: grid;
		}
		.lp-tcal-phone {
			display: none;
		}
	}
</style>
