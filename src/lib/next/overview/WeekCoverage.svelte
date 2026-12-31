<script lang="ts">
	import type { WeekCoverage } from './types';
	import Figure from '../motion/Figure.svelte';

	let { week }: { week: WeekCoverage } = $props();

	const shiftVerb = $derived(week.shifts === 1 ? 'Shift Has' : 'Shifts Have');
</script>

<section class="camp-wide" aria-labelledby="week-head">
	<h2 id="week-head">
		Next Seven Days: <Figure value={week.withSomeone} /> of <Figure value={week.shifts} /> {shiftVerb} Someone
	</h2>

	{#if week.shifts === 0}
		<p class="week-empty quiet">No shifts are scheduled in the next seven days.</p>
	{:else}
		<ul class="camp-week">
			{#each week.days as d (d.date)}
				{@const pct = d.shifts > 0 ? (d.withSomeone / d.shifts) * 100 : 0}
				<li class="camp-day">
					<b class="camp-day-label">{d.label.replace(/ ([A-Z][a-z]{2}) (\d+)$/, ' $1\u00a0$2')}</b>
					<span class="camp-day-count">{d.withSomeone} of {d.shifts}</span>
					<div class="camp-day-bar" aria-hidden="true">
						<span class="camp-day-fill" style="width: {pct.toFixed(2)}%"></span>
					</div>
					{#if d.open > 0}
						<span class="camp-day-open quiet">{d.open} open</span>
					{:else if d.shifts > 0}
						<span class="camp-day-open quiet">All filled</span>
					{:else}
						<span class="camp-day-open quiet">No shifts</span>
					{/if}
					{#if d.priorityEmpty > 0}
						<span class="camp-day-pri">
							{d.priorityEmpty} {d.priorityEmpty === 1 ? 'priority shift' : 'priority shifts'} empty
						</span>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.camp-wide {
		margin-top: var(--space-6);
	}
	.camp-wide h2 {
		margin: 0;
		font-size: var(--fs-h2);
		line-height: 1.2;
		padding-bottom: var(--space-2);
		border-bottom: 1px solid var(--border);
		font-variant-numeric: tabular-nums;
	}
	.week-empty {
		margin-top: var(--space-3);
		font-size: var(--fs-label);
	}
	.camp-week {
		list-style: none;
		margin-top: var(--space-4);
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: var(--space-3);
	}
	.camp-day {
		display: grid;
		align-content: start;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-2);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
		font-variant-numeric: tabular-nums;
	}
	.camp-day-label {
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1.25;
	}
	.camp-day-count {
		font-size: var(--fs-body);
		font-weight: 600;
	}
	.camp-day-bar {
		height: 8px;
		background: var(--section-150);
		border-radius: var(--radius-key);
		overflow: hidden;
	}
	.camp-day-fill {
		display: block;
		height: 100%;
		background: var(--next-action-deep);
		border-radius: var(--radius-key);
	}
	.camp-day-open {
		font-size: var(--fs-label);
		line-height: 1.25;
	}
	.camp-day-pri {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
		line-height: 1.25;
	}

	@media (max-width: 759px) {
		.camp-week {
			grid-template-columns: minmax(0, 1fr);
			gap: 0;
			border-top: 1px solid var(--next-row);
		}
		.camp-day {
			grid-template-columns: minmax(0, 1.2fr) auto minmax(4rem, 0.8fr);
			align-items: center;
			gap: var(--space-1) var(--space-3);
			padding: var(--space-3) 0;
			background: transparent;
			border: 0;
			border-bottom: 1px solid var(--next-row);
			border-radius: 0;
		}
		.camp-day-count {
			text-align: end;
			white-space: nowrap;
		}
		.camp-day-open,
		.camp-day-pri {
			grid-column: 1 / -1;
		}
	}
</style>
