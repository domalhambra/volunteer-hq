<script lang="ts">
	import type { Choices } from '../saves';
	import { settle } from '../settle';
	import ShiftDetail from '../schedule/ShiftDetail.svelte';
	import type { ScheduleShift } from '../schedule/types';
	import { locationDetailUrl } from './urls';
	import type { LocationCalendarDay, LocationCalendarWeek } from './types';

	const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

	let {
		locationKey,
		locationName,
		canEdit,
		choices,
		weeks,
		phoneDays,
		calendarRangeEndWords,
		initialOpen = null
	}: {
		locationKey: string;
		locationName: string;
		canEdit: boolean;
		choices?: Choices;
		weeks: LocationCalendarWeek[];
		phoneDays: LocationCalendarDay[];
		calendarRangeEndWords: string;
		initialOpen?: string | null;
	} = $props();

	let openShiftKey = $state<string | null>(null);
	let lastInitialOpen = $state<string | null>(null);

	$effect(() => {
		if (initialOpen !== lastInitialOpen) {
			lastInitialOpen = initialOpen;
			openShiftKey = initialOpen;
		}
	});

	// This week and the next show. Checking who is going happens on Schedule; the other weeks are a press away.
	let showAll = $state(false);
	const now = $derived(weeks.findIndex((w) => w.days.some((d) => d.isToday)));
	const near = $derived(new Set(weeks.slice(Math.max(0, now), Math.max(0, now) + 2).flatMap((w) => w.days.map((d) => d.iso))));
	const farDay = (d: LocationCalendarDay) => !near.has(d.iso) || d.isPast;
	const hasOpen = (days: readonly LocationCalendarDay[]) => days.some((d) => d.shifts.some((s) => s.key === openShiftKey));
	const farWeek = (w: LocationCalendarWeek) => !w.days.some((d) => near.has(d.iso)) && !hasOpen(w.days);

	function toggleShift(e: MouseEvent, key: string) {
		e.preventDefault();
		openShiftKey = openShiftKey === key ? null : key;
	}

	function shiftClasses(sh: ScheduleShift): string {
		const out = ['lp-shift'];
		if (sh.isPast) out.push('is-past');
		else if (sh.bookedCount === 0) out.push('is-empty');
		else if (sh.openSpots === 0) out.push('is-full');
		if (sh.isPriority && !sh.isPast) out.push('is-priority');
		if (openShiftKey === sh.key) out.push('is-open');
		return out.join(' ');
	}

	function openLineWords(sh: ScheduleShift): string {
		if (sh.isPast) return sh.bookedCount === 0 ? 'Nobody booked' : '';
		if (sh.bookedCount === 0) {
			return sh.leftEmpty ? 'Left empty' : `Nobody booked, ${sh.openSpotsWords}`;
		}
		return sh.openSpots === 0 ? 'Full' : sh.openSpotsWords;
	}
</script>

{#snippet spotSquares(sh: ScheduleShift)}
	{@const count = Math.min(sh.spots, 12)}
	<span class="sc-spots" aria-hidden="true">
		{#each Array.from({ length: count }, (_, i) => i) as idx (idx)}
			<span class="sc-sq" class:is-booked={idx < sh.bookedCount} class:is-open={idx >= sh.bookedCount}></span>
		{/each}
		{#if sh.spots > 12}
			<span class="sc-sq-more">+{sh.spots - 12}</span>
		{/if}
	</span>
{/snippet}

{#snippet shiftCard(sh: ScheduleShift)}
	{@const openText = openLineWords(sh)}
	<div class={shiftClasses(sh)}>
		<a
			class="lp-shift-time"
			href={locationDetailUrl(locationKey, openShiftKey === sh.key ? null : sh.key)}
			aria-expanded={openShiftKey === sh.key ? 'true' : 'false'}
			onclick={(e) => toggleShift(e, sh.key)}
		>
			<span class="lp-shift-time-text">{sh.isPriority ? '★ ' : ''}{sh.timeWords}</span>
			{@render spotSquares(sh)}
		</a>

		{#if sh.bookings.length > 0}
			<ul class="lp-shift-people">
				{#each sh.bookings as b (b.bookingKey)}
					<li class="lp-shift-person">
						<a class="lp-person-name" href={b.href}>{b.name}</a>
						{#if !sh.isPast && !b.hasSheets && !b.noShow}
							<span class="lp-needs-sheets">Needs blank sheets</span>
						{/if}
						{#if sh.isPast}
							<span class="lp-person-rep">
								{b.noShow
									? 'didn’t go'
									: b.reportedCount !== null
										? `${b.reportedCount} ${b.reportedCount === 1 ? 'signature' : 'signatures'}`
										: 'no report yet'}
							</span>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}

		{#if openText}
			<p class="lp-open-words" class:is-full={!sh.isPast && sh.openSpots === 0 && sh.bookedCount > 0}>
				{openText}
			</p>
		{/if}
	</div>
{/snippet}

<!-- Desktop 4-week Monday–Sunday grid (>= 760px) -->
<div class="lp-cal" aria-label={`Four-week schedule at ${locationName}`}>
	<div class="lp-cal-head" aria-hidden="true">
		{#each WEEKDAYS as wd (wd)}
			<span class="lp-cal-wd">{wd}</span>
		{/each}
	</div>

	{#each weeks as week (week.weekStart)}
		{@const openInWeek = week.days.flatMap((d) => d.shifts).find((s) => s.key === openShiftKey) ?? null}
		<div class="lp-week" class:is-far={!showAll && farWeek(week)}>
			<div class="lp-week-row">
				{#each week.days as day (day.iso)}
					<div class="lp-day-cell" class:is-past={day.isPast} class:is-current={day.isToday}>
						<div class="lp-day-date" aria-label={day.fullDate}>
							{#if day.showMonth}
								<span class="lp-day-mon">{day.monthShort}</span>
							{/if}
							<strong>{day.dayNum}</strong>
							{#if day.isToday}
								<span class="lp-day-now">Current</span>
							{/if}
						</div>
						{#each day.shifts as sh (sh.key)}
							{@render shiftCard(sh)}
						{/each}
					</div>
				{/each}
			</div>

			{#if openInWeek}
				<div class="lp-week-detail" id="open-shift">
					<ShiftDetail
						shift={openInWeek}
						{canEdit}
						{choices}
						onclose={() => (openShiftKey = null)}
					/>
				</div>
			{/if}
		</div>
	{/each}
</div>

<!-- Phone stacked days list (< 760px) -->
<div class="lp-phone-days">
	{#if phoneDays.length === 0}
		<p class="quiet">No shifts at {locationName} through {calendarRangeEndWords}.</p>
	{:else}
		{#each phoneDays as day (day.iso)}
			<section class="lp-phone-day" class:is-far={!showAll && farDay(day) && !hasOpen([day])} class:is-past={day.isPast} class:is-current={day.isToday}>
				<h3 class="lp-phone-day-head">{day.fullDate}</h3>
				{#each day.shifts as sh (sh.key)}
					{@render shiftCard(sh)}
					{#if openShiftKey === sh.key}
						<div class="lp-phone-detail">
							<ShiftDetail
								shift={sh}
								{canEdit}
								{choices}
								onclose={() => (openShiftKey = null)}
							/>
						</div>
					{:else}
						<details class="lp-nojs-fold" use:settle>
							<summary class="key next-key lp-open-shift-btn">Open Shift Details</summary>
							<div class="lp-phone-detail">
								<ShiftDetail shift={sh} {canEdit} {choices} />
							</div>
						</details>
					{/if}
				{/each}
			</section>
		{/each}
	{/if}
</div>

{#if weeks.length > 2}
	<button type="button" class="key next-key lp-more-weeks" aria-expanded={showAll} onclick={() => (showAll = !showAll)}>
		{showAll ? 'Show Only Two Weeks' : 'Show Earlier and Later Weeks'}
	</button>
{/if}

<style>
	:global(.new-look.has-js) .is-far {
		display: none;
	}
	:global(.new-look:not(.has-js)) .lp-more-weeks {
		display: none;
	}
	.lp-more-weeks {
		align-self: flex-start;
	}
	.quiet {
		margin: 0;
		color: var(--text-muted);
	}
	.sc-spots {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		flex: none;
	}
	.sc-sq {
		display: inline-block;
		width: 8px;
		height: 8px;
		border-radius: 2px;
		flex: none;
	}
	.sc-sq.is-booked {
		background: var(--text);
		border: 1px solid var(--text);
	}
	.sc-sq.is-open {
		background: transparent;
		border: 1.5px solid var(--border);
	}
	.sc-sq-more {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}

	.lp-cal {
		display: none;
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
		overflow: hidden;
		background: var(--section-100);
	}
	.lp-cal-head {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	.lp-cal-wd {
		padding: var(--space-2);
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
		border-right: 1px solid var(--next-row);
	}
	.lp-cal-wd:last-child {
		border-right: none;
	}
	.lp-week {
		display: grid;
		border-bottom: 1px solid var(--next-row);
	}
	.lp-week:last-child {
		border-bottom: none;
	}
	.lp-week-row {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
	}
	.lp-day-cell {
		min-height: 6rem;
		padding: var(--space-2);
		border-right: 1px solid var(--next-row);
		display: grid;
		align-content: start;
		gap: var(--space-2);
		min-width: 0;
	}
	.lp-day-cell:last-child {
		border-right: none;
	}
	.lp-day-cell.is-past {
		background: var(--surface);
	}
	.lp-day-cell.is-current {
		box-shadow: inset 0 2px 0 0 var(--next-action);
	}
	.lp-day-date {
		display: flex;
		align-items: baseline;
		gap: var(--space-1);
		font-size: var(--fs-label);
		color: var(--text);
	}
	.lp-day-mon {
		color: var(--text-muted);
		font-weight: 400;
	}
	.lp-day-now {
		margin-inline-start: auto;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--next-action);
	}

	.lp-shift {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-2);
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
	}
	.lp-shift.is-empty {
		background: var(--section-100);
		border: 1px dashed var(--border);
	}
	.lp-shift.is-full {
		background: var(--section-150);
	}
	.lp-shift.is-past {
		background: var(--surface);
		border-color: var(--next-row);
		color: var(--text-muted);
	}
	.lp-shift.is-past .sc-sq.is-booked {
		background: var(--text-muted);
		border-color: var(--text-muted);
	}
	.lp-shift.is-priority {
		border-left: 3px solid var(--next-action);
	}
	.lp-shift:hover {
		border-color: var(--text);
	}
	.lp-shift.is-open {
		border-color: var(--next-action);
		outline: 2px solid var(--focus-ring);
		outline-offset: 1px;
	}

	:global(.new-look) a.lp-shift-time {
		width: 100%;
		padding: var(--space-1) 0;
		color: var(--text);
		font-size: var(--fs-label);
		font-weight: 600;
		text-decoration: none;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-1);
	}
	:global(.new-look) a.lp-shift-time:hover {
		color: var(--next-action);
	}
	.lp-shift.is-past :global(a.lp-shift-time) {
		color: var(--text-muted);
	}

	.lp-shift-people {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-1);
	}
	.lp-shift-person {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--space-2);
		line-height: var(--lh-tight);
	}
	.lp-person-name {
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.lp-needs-sheets {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--limonite-ink);
	}
	.lp-person-rep {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.lp-open-words {
		margin: 0;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.lp-open-words.is-full {
		font-weight: 600;
		color: var(--text);
	}

	.lp-week-detail {
		padding: var(--space-3) var(--space-4);
		background: var(--surface);
		border-top: 1px solid var(--border);
	}

	/* Phone day list (< 760px) */
	.lp-phone-days {
		display: grid;
		gap: var(--space-3);
	}
	.lp-phone-day {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
	}
	.lp-phone-day.is-current {
		border-color: var(--next-action);
	}
	.lp-phone-day-head {
		margin: 0;
		font-size: var(--fs-body);
		font-weight: 600;
	}
	.lp-phone-detail {
		padding-top: var(--space-2);
	}
	.lp-nojs-fold {
		display: none;
	}
	:global(.new-look:not(.has-js)) .lp-nojs-fold {
		display: block;
	}
	details.lp-nojs-fold > summary.lp-open-shift-btn {
		list-style: none;
		background-image: none;
		box-shadow: none;
		width: fit-content;
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
	}
	details.lp-nojs-fold > summary::-webkit-details-marker {
		display: none;
	}
	details.lp-nojs-fold > summary::after {
		content: none;
	}

	@media (min-width: 760px) {
		.lp-cal {
			display: grid;
		}
		.lp-phone-days {
			display: none;
		}
	}
</style>
