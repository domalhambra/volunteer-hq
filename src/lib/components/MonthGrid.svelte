<script lang="ts">
	// The 28-day calendar (audit row 9): four weeks, Monday to Sunday. Below
	// 1024 px it is a list of the days that have shifts.
	import type { MonthWeek } from '../schedule/month';
	import { addDays, dateWords, dayWords, shortDateWords } from '../schedule/dates';
	import Marks from './Marks.svelte';

	/** `more` is how many rows a day shows before "N more". */
	let { weeks, more = 5 }: { weeks: MonthWeek[]; more?: number } = $props();

	const HEADS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
	const today = $derived(weeks.flatMap((w) => w.days).find((d) => d.today)?.date ?? '');
	const first = $derived(weeks[0]?.days[0]?.date ?? '');
	const dayLink = (date: string) => `/schedule?zoom=1&day=${date}`;
	/** "Mon 30 Nov" on the first cell and the first of a month, else "Tue 1". */
	const heading = (date: string) =>
		date === first || date.endsWith('-01') ? `${dayWords(date)} ${shortDateWords(date).split(' ')[0]}` : dayWords(date);
	const openOn = (rows: MonthWeek['days'][number]['rows']) => rows.reduce((n, r) => n + r.marks.open, 0);
</script>

<div class="legend row label quiet">
	<span class="who"><Marks sm booked={1} pencilled={0} open={0} /> booked</span>
	<span class="who"><Marks sm booked={0} pencilled={1} open={0} /> pencilled in</span>
	<span class="who"><Marks sm booked={0} pencilled={0} open={1} /> open spot</span>
	<span>Each row: a place, its marks, and how many of its spots are filled. Open a day to see who.</span>
</div>

<div class="cal">
	<div class="heads" aria-hidden="true">
		{#each HEADS as h (h)}<p class="wd label">{h}</p>{/each}
	</div>
	{#each weeks as week (week.days[0].date)}
		<div class="week">
			{#each week.days as day (day.date)}
				{@const open = openOn(day.rows)}
				<section class="day" class:today={day.today} class:past={day.past} class:empty={day.rows.length === 0} aria-label={dateWords(day.date)}>
					<h2>
						<a href={dayLink(day.date)}><span class="short">{heading(day.date)}</span><span class="long">{dateWords(day.date)}</span></a>
						{#if day.today}<span class="tag now">Today</span>{:else if today && day.date === addDays(today, 1)}<span class="tag quiet">Tomorrow</span>{/if}
					</h2>
					{#if day.rows.length}
						<ul>
							{#each day.rows.slice(0, more) as r, i (i)}
								<li class="shift">
									<span class="pl" title={r.when ? `${r.name}, ${r.when}` : r.name}>{r.name}</span>
									<span class="meta">
										<Marks sm booked={r.marks.booked} pencilled={r.marks.pencilled} open={r.marks.open} />
										<span class="n">{r.filled} of {r.spots}</span>
									</span>
								</li>
							{/each}
							{#if day.rows.length > more}
								<li class="more"><a href={dayLink(day.date)}>{day.rows.length - more} more</a></li>
							{/if}
						</ul>
						<p class="sum" class:lateness={open > 0 && !day.past}>{open > 0 ? `${open} open` : 'Full'}</p>
					{:else}
						<p class="sum quiet">No shifts</p>
					{/if}
				</section>
			{/each}
		</div>
	{/each}
	{#if weeks.every((w) => w.days.every((d) => d.rows.length === 0))}
		<p class="none paper card">No shifts in these four weeks.</p>
	{/if}
</div>

<style>
	.legend {
		margin-bottom: var(--space-3);
	}
	.cal {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.heads,
	.week {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: var(--space-2);
	}
	.wd {
		margin: 0;
		padding: 0 var(--space-2);
		color: var(--text-muted);
	}
	.day {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
		min-height: 9rem;
		padding: var(--space-2);
		background: var(--paper);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
	}
	h2 {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0 var(--space-2);
		margin: 0;
		font-size: var(--fs-body);
	}
	h2 a {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		color: var(--text-strong);
		text-decoration: none;
	}
	h2 a:hover {
		text-decoration: underline;
		text-decoration-color: var(--link);
	}
	.long,
	.none {
		display: none;
	}
	.tag {
		font-size: var(--fs-label);
		font-weight: 700;
	}
	.tag.now {
		padding: 0 var(--space-2);
		border-radius: var(--radius-key);
		background: var(--text-strong);
		color: var(--surface-raised);
	}
	ul {
		display: flex;
		flex-direction: column;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.shift {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 var(--space-2);
		min-width: 0;
		padding: var(--space-1) 0;
		line-height: var(--lh-tight);
		border-top: 1px solid var(--rule);
	}
	.shift:first-child {
		border-top: 0;
	}
	/* A long name wraps; it never shrinks or cuts off (Review Focus 3). */
	.pl {
		flex: 1 1 7rem;
		min-width: 0;
		overflow-wrap: break-word;
		hyphens: auto;
	}
	.meta {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1);
		margin-left: auto;
	}
	.n {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.more a {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		font-size: var(--fs-label);
		font-weight: 700;
	}
	.sum {
		margin: auto 0 0;
		padding-top: var(--space-1);
		font-size: var(--fs-label);
		font-weight: 700;
	}
	.today {
		border: 2px solid var(--border-strong);
		box-shadow: 0 0 0 3px var(--section-200);
	}
	/* Past days are quieter, not fainter: muted text still meets AA. */
	.past {
		background: transparent;
		border-style: dashed;
		color: var(--text-muted);
	}
	.past h2 a {
		color: var(--text-muted);
		font-weight: 400;
	}
	@media (max-width: 1023px) {
		.heads {
			display: none;
		}
		.week {
			display: flex;
			flex-direction: column;
		}
		.day {
			min-height: 0;
			padding: var(--pad-card);
		}
		.day.empty {
			display: none;
		}
		.short {
			display: none;
		}
		.long {
			display: inline;
		}
		.none {
			display: block;
		}
	}
</style>
