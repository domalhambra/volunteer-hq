<script lang="ts">
	import { buildPreviewWeek, type TimeLineDraft } from './times';

	let {
		mode,
		lines,
		today
	}: {
		mode: 'weekly' | 'once';
		lines: readonly TimeLineDraft[];
		today: string;
	} = $props();

	let weekOffset = $state(0);
	const MAX_OFFSET = 6;

	const preview = $derived(buildPreviewWeek(mode, lines, today, weekOffset));
	const totalWords = $derived(
		preview.totalShiftsPerWeek === 0
			? 'No shifts in the week shown.'
			: preview.totalShiftsPerWeek === 1
				? '1 shift in the week shown.'
				: `${preview.totalShiftsPerWeek} shifts in the week shown.`
	);
</script>

<aside class="week-preview" aria-label="Week After Saving">
	<div class="preview-head">
		<h4 class="preview-heading">Week After Saving</h4>
		<span class="preview-count">{totalWords}</span>
	</div>

	<div class="preview-nav">
		<span class="preview-range">{preview.rangeLabel}</span>
		<div class="preview-nav-btns">
			<button
				type="button"
				class="key next-key nav-btn"
				disabled={weekOffset <= 0}
				onclick={() => (weekOffset = Math.max(0, weekOffset - 1))}
			>
				Previous Week
			</button>
			<button
				type="button"
				class="key next-key nav-btn"
				disabled={weekOffset >= MAX_OFFSET}
				onclick={() => (weekOffset = Math.min(MAX_OFFSET, weekOffset + 1))}
			>
				Next Week
			</button>
		</div>
	</div>

	<div class="cal-wrap">
		<div class="cal-head" aria-hidden="true">
			<span class="cal-corner"></span>
			{#each preview.columns as col (col.key)}
				<span
					class="cal-day-hd"
					class:is-past={col.isPast}
					class:is-today={col.isToday}
				>
					<span>{col.shortLabel}</span>
					{#if col.dateNum}<strong>{col.dateNum}</strong>{/if}
				</span>
			{/each}
		</div>

		<div class="cal-body">
			<div class="cal-hours" aria-hidden="true">
				{#each preview.hours as hr (hr.hour)}
					<span class="cal-hour-lbl" style="top: {hr.topPct.toFixed(2)}%;">{hr.label}</span>
				{/each}
			</div>

			<div class="cal-cols">
				{#each preview.columns as col (col.key)}
					<div
						class="cal-col"
						class:is-past={col.isPast}
						class:is-today={col.isToday}
						aria-label={col.fullLabel}
					>
						{#each preview.hours as hr (hr.hour)}
							<span class="cal-hline" style="top: {hr.topPct.toFixed(2)}%;"></span>
						{/each}
						{#each col.blocks as blk (blk.key)}
							<div
								class="cal-block"
								style="top: {blk.topPct.toFixed(2)}%; height: {blk.heightPct.toFixed(2)}%;"
								title={`${blk.timeText}, ${blk.spotsText}`}
							>
								<span class="cal-btime">{blk.timeText}</span>
								{#if blk.cuts.length === 0}
									<span class="cal-bspots">{blk.spotsText}</span>
								{/if}
								{#each blk.cuts as cut (cut.label)}
									<span class="cal-cut" style="top: {cut.topPct.toFixed(2)}%;">{cut.label}</span>
								{/each}
							</div>
						{/each}
					</div>
				{/each}
			</div>
		</div>
	</div>
</aside>

<style>
	.week-preview {
		background: var(--section-100);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
		padding: var(--space-3);
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
		font-variant-numeric: tabular-nums;
	}
	.preview-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-1) var(--space-3);
		padding-bottom: var(--space-2);
		border-bottom: 1px solid var(--next-row);
	}
	.preview-heading {
		margin: 0;
		font-size: var(--fs-body);
		font-weight: 600;
		color: var(--text);
	}
	.preview-count {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.preview-nav {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}
	.preview-range {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
	}
	.preview-nav-btns {
		display: inline-flex;
		gap: var(--space-2);
	}
	.nav-btn {
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-2);
		font-size: var(--fs-label);
	}
	.cal-wrap {
		display: grid;
		gap: var(--space-1);
		min-width: 0;
	}
	.cal-head {
		display: grid;
		grid-template-columns: 3.1rem repeat(7, minmax(0, 1fr));
		gap: var(--space-1);
		align-items: end;
	}
	.cal-day-hd {
		display: flex;
		flex-direction: column;
		align-items: center;
		font-size: var(--fs-label);
		line-height: var(--lh-tight);
		color: var(--text-muted);
		padding-bottom: var(--space-1);
	}
	.cal-day-hd strong {
		color: var(--text);
		font-weight: 600;
	}
	.cal-day-hd.is-past strong {
		color: var(--text-muted);
		font-weight: 400;
	}
	.cal-day-hd.is-today {
		border-bottom: 2px solid var(--next-action);
	}
	.cal-body {
		display: grid;
		grid-template-columns: 3.1rem minmax(0, 1fr);
		gap: var(--space-1);
		min-height: 21rem;
	}
	.cal-hours {
		position: relative;
	}
	.cal-hour-lbl {
		position: absolute;
		left: 0;
		right: var(--space-1);
		font-size: var(--fs-label);
		line-height: 1;
		color: var(--text-muted);
		text-align: end;
		white-space: nowrap;
	}
	.cal-cols {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: var(--space-1);
	}
	.cal-col {
		position: relative;
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius-key);
		min-width: 0;
	}
	.cal-col.is-past {
		background: var(--section-150);
		opacity: 0.72;
	}
	.cal-col.is-today {
		border-top: 2px solid var(--next-action);
	}
	.cal-hline {
		position: absolute;
		left: 0;
		right: 0;
		height: 1px;
		background: var(--next-row);
		pointer-events: none;
	}
	.cal-block {
		position: absolute;
		left: 1px;
		right: 1px;
		z-index: 2;
		background: var(--next-action);
		color: var(--next-on-action);
		border: 1px solid var(--text);
		border-radius: var(--radius-key);
		padding: var(--space-1);
		font-size: var(--fs-label);
		line-height: var(--lh-tight);
		overflow: hidden;
		display: flex;
		flex-direction: column;
		gap: 0;
	}
	.cal-btime {
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.cal-bspots {
		font-weight: 400;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.cal-cut {
		position: absolute;
		left: 0;
		right: 0;
		padding-inline-start: var(--space-1);
		border-top: 2px solid var(--section-100);
		font-size: var(--fs-label);
		font-weight: 400;
		line-height: var(--lh-tight);
		overflow: hidden;
		white-space: nowrap;
		pointer-events: none;
	}
	@media (max-width: 560px) {
		.cal-btime,
		.cal-bspots {
			visibility: hidden;
		}
		.cal-cut {
			color: transparent;
		}
	}
</style>
