<script lang="ts">
	import SaveForm from '../SaveForm.svelte';
	import type { Choices } from '../saves';
	import { settle } from '../settle';
	import MoreRows from '../today/MoreRows.svelte';
	import ShiftDetail from './ShiftDetail.svelte';
	import { scheduleUrl } from './urls';
	import type { ListShiftGroup, ScheduleData, ScheduleFilter, ScheduleShift } from './types';

	const LIST_FILTERS: readonly { id: ScheduleFilter; label: string }[] = [
		{ id: 'all', label: 'Every shift' },
		{ id: 'going', label: 'Someone going' },
		{ id: 'priority', label: 'Priority' },
		{ id: 'nobody', label: 'Nobody booked' },
		{ id: 'sheets', label: 'Needs blank sheets' }
	];

	const FOLD_UNBOOKED_AFTER = 3;

	let {
		data,
		choices
	}: {
		data: ScheduleData;
		choices?: Choices;
	} = $props();

	const listPast = $derived(data.listDay < data.today);
	const sortTimeHref = $derived(scheduleUrl(data.params, { view: 'list', sort: 'time' }));
	const sortPlaceHref = $derived(scheduleUrl(data.params, { view: 'list', sort: 'place' }));
	const priorityToggleHref = $derived(
		scheduleUrl(data.params, { view: 'list', priorityOnly: !data.params.priorityOnly })
	);

	function submitOnChange(e: Event) {
		const el = e.currentTarget as HTMLSelectElement;
		el.form?.submit();
	}

	/** Keeps booked and priority shifts visible; folds excess unbooked non-priority shifts when a group has many. */
	function splitGroup(group: ListShiftGroup): { shown: ScheduleShift[]; folded: ScheduleShift[] } {
		if (data.params.q.trim() !== '') return { shown: group.shifts, folded: [] };
		const important = group.shifts.filter((sh) => sh.bookedCount > 0 || sh.isPriority);
		const plainOpen = group.shifts.filter((sh) => sh.bookedCount === 0 && !sh.isPriority);
		if (plainOpen.length <= FOLD_UNBOOKED_AFTER) return { shown: group.shifts, folded: [] };
		const shown = [...important, ...plainOpen.slice(0, FOLD_UNBOOKED_AFTER)];
		const folded = plainOpen.slice(FOLD_UNBOOKED_AFTER);
		return { shown, folded };
	}
</script>

{#snippet shiftItem(sh: ScheduleShift)}
	<li class="shift-item">
		<details class="shift-row" use:settle>
			<summary class="shift-line" class:is-past={sh.isPast}>
				<span class="shift-star" class:is-pri={sh.isPriority}>
					{#if sh.isPriority}
						<span aria-hidden="true">★</span>
						<span class="pri-word">Priority</span>
					{:else}
						<span class="quiet" aria-hidden="true">☆</span>
					{/if}
				</span>

				<span class="shift-time">{sh.timeWords}</span>

				<span class="shift-loc">
					<a class="place-link" href={sh.placeHref}>{sh.placeName}</a>
					{#if sh.sheetsNote}
						<span class="shift-sheets" class:is-needed={sh.sheetsNeeded}>{sh.sheetsNote}</span>
					{/if}
				</span>

				<span class="shift-who">
					{#if sh.bookings.length === 0}
						<span class="quiet">{sh.leftEmpty ? 'Left empty' : 'Nobody booked'}</span>
					{:else}
						{#each sh.bookings as b, idx (b.bookingKey)}
							<span class="who-bit">
								<a href={b.href}>{b.name}</a>{#if idx < sh.bookings.length - 1}, {/if}
							</span>
						{/each}
					{/if}
				</span>

				<span class="shift-spots">
					<span class="spots-count">{sh.bookedRatioWords}</span>
					<span class="quiet spots-open">{sh.openSpotsWords}</span>
				</span>

				<span class="key next-key shift-act">
					<span class="when-closed">Open Shift</span>
					<span class="when-open">Close Shift</span>
					<span class="chev" aria-hidden="true"></span>
				</span>
			</summary>
			<div class="shift-body">
				<ShiftDetail shift={sh} canEdit={data.canEdit} {choices} />
			</div>
		</details>
	</li>
{/snippet}

<section class="list-wrap" aria-label="Schedule by Day">
	<section class="week-bar" aria-label="Pick a Day">
		<div class="week-pick">
			<h2>Who’s Going, {data.weekRangeWords}</h2>
			<div class="week-turn">
				{#if data.prevHref}
					<a class="key next-key turn-btn" href={data.prevHref}>Previous Week</a>
				{:else}
					<button type="button" class="key next-key turn-btn" disabled>Previous Week</button>
				{/if}
				{#if data.nextHref}
					<a class="key next-key turn-btn" href={data.nextHref}>Next Week</a>
				{:else}
					<button type="button" class="key next-key turn-btn" disabled>Next Week</button>
				{/if}
			</div>
		</div>

		<ol class="day-strip">
			{#each data.weekDays as day (day.iso)}
				<li>
					<a
						class="cal-day"
						class:is-past={day.isPast}
						class:is-current={day.isToday}
						class:is-picked={day.iso === data.listDay}
						href={day.listDayHref}
						aria-current={day.iso === data.listDay ? 'date' : undefined}
					>
						<span class="day-date">
							<span class="day-name">{day.shortWeekday}</span>
							<strong>{day.dayNum}</strong>
						</span>
						<span class="day-going">
							{#if day.shiftCount > 0}
								{day.goingCount} {day.isPast ? 'went' : 'going'}
							{/if}
						</span>
						<span class="day-people">
							{#each day.goingPreview as g, idx (idx)}
								<span class="day-person">
									<span>{g.startLabel}</span>
									<strong>{g.name}</strong>
									<span>{g.placeName}</span>
								</span>
							{/each}
							{#if day.goingMoreCount > 0}
								<span class="day-more">and {day.goingMoreCount} more</span>
							{/if}
						</span>
						{#if day.emptyPriorityCount > 0}
							<span class="cal-pri">
								★ {day.emptyPriorityCount} priority {day.emptyPriorityCount === 1 ? 'shift' : 'shifts'} empty
							</span>
						{/if}
						<span class="cal-open">
							{day.isPast ? 'Finished' : day.shiftCount === 0 ? 'No shifts' : day.openCount === 0 ? 'Full' : `${day.openCount} open`}
						</span>
					</a>
				</li>
			{/each}
		</ol>
	</section>

	<div class="day-box">
		<div class="day-head">
			<h2>{data.listDayFullWords}</h2>
		</div>

		<form method="GET" action="/next/schedule" class="day-tools">
			<input type="hidden" name="view" value="list" />
			<input type="hidden" name="week" value={data.weekStart} />
			<input type="hidden" name="day" value={data.listDay} />
			<input type="hidden" name="sort" value={data.params.sort} />
			{#if data.params.priorityOnly}
				<input type="hidden" name="priority" value="1" />
			{/if}

			<div class="day-tools-top">
				<div class="find-wrap">
					<label class="sr" for="list-shift-find">Find a location or volunteer</label>
					<div class="find-row">
						<input
							id="list-shift-find"
							class="find-input"
							type="search"
							name="q"
							placeholder="Find a location or volunteer"
							value={data.params.q}
						/>
						<button type="submit" class="key next-key apply-btn">Search</button>
					</div>
				</div>

				<div class="day-group" role="group" aria-label="Sort Shifts">
					<span class="filter-lbl">Sort shifts</span>
					<a
						class="key seg-btn"
						class:is-on={data.params.sort === 'time'}
						href={sortTimeHref}
						aria-current={data.params.sort === 'time' ? 'true' : undefined}
					>
						By Time
					</a>
					<a
						class="key seg-btn"
						class:is-on={data.params.sort === 'place'}
						href={sortPlaceHref}
						aria-current={data.params.sort === 'place' ? 'true' : undefined}
					>
						By Location
					</a>
				</div>
			</div>

			<div class="day-filters">
				<div class="filter-field">
					<label for="list-ward">Filter by ward</label>
					<select id="list-ward" name="ward" onchange={submitOnChange}>
						<option value="" selected={!data.params.ward}>Every ward</option>
						{#each data.wards as w (w)}
							<option value={w} selected={data.params.ward === w}>Ward {w}</option>
						{/each}
					</select>
				</div>

				{#if !listPast}
					<div class="filter-field">
						<label for="list-filter">Filter shifts</label>
						<select id="list-filter" name="filter" onchange={submitOnChange}>
							{#each LIST_FILTERS as f (f.id)}
								<option value={f.id} selected={data.params.filter === f.id}>{f.label}</option>
							{/each}
						</select>
					</div>
				{/if}

				<a
					class="key star-toggle"
					class:is-on={data.params.priorityOnly}
					href={priorityToggleHref}
					aria-current={data.params.priorityOnly ? 'true' : undefined}
				>
					<span aria-hidden="true">★</span> Show Only Priority Shifts
				</a>

				{#if data.filtered}
					<a class="key next-key apply-btn" href={data.clearFiltersHref}>Show All Shifts</a>
				{/if}
			</div>
		</form>

		{#if data.elsewhere.found.length > 0 || data.elsewhere.without.length > 0}
			<div class="else-box">
				{#if data.elsewhere.found.length > 0}
					<h3>On Other Days</h3>
					<ul class="else-list">
						{#each data.elsewhere.found as hit (hit.shiftKey + (hit.personName ?? ''))}
							<li>
								<a class="else-link" href={hit.href}>
									<strong>{hit.personName ?? hit.placeName}</strong>
									<span>{hit.dateWords}, {hit.timeWords}{hit.personName ? `, ${hit.placeName}` : ''}</span>
								</a>
							</li>
						{/each}
					</ul>
				{/if}
				{#each data.elsewhere.without as person (person.personKey)}
					<p class="else-none">
						{person.name} has no shift. <a href={person.href}>Open {person.name}’s Profile</a>
					</p>
				{/each}
			</div>
		{/if}

		{#if data.dayGroups.length === 0}
			<p class="quiet empty-words">
				{data.params.q
					? `No location or volunteer matches “${data.params.q}” on ${data.listDayFullWords}.`
					: `No shifts on ${data.listDayFullWords}.`}
			</p>
		{:else}
			<div class="day-list">
				{#each data.dayGroups as group (group.key)}
					{@const split = splitGroup(group)}
					<section class="shift-group">
						<h3>
							{#if group.placeHref && group.placeKey}
								{#if data.canEdit}
									<span
										class="place-star-wrap"
										class:is-star={group.placePriority}
										title={group.placePriority ? `Remove priority from ${group.heading}` : `Make ${group.heading} a priority`}
									>
										<SaveForm
											save="placePriority"
											quick
											fields={{ place: group.placeKey, on: group.placePriority ? '0' : '1' }}
											label={group.placePriority ? '★' : '☆'}
										/>
									</span>
								{:else if group.placePriority}
									<span aria-hidden="true">★</span>
								{/if}
								<a href={group.placeHref}>{group.heading}</a>
							{:else if group.placeHref}
								{#if group.placePriority}
									<span aria-hidden="true">★</span>
								{/if}
								<a href={group.placeHref}>{group.heading}</a>
							{:else}
								{group.heading}
							{/if}
							<span class="sec-count">{group.summary}</span>
						</h3>
						<ul class="shift-rows">
							{#each split.shown as sh (sh.key)}
								{@render shiftItem(sh)}
							{/each}
						</ul>
						{#if split.folded.length > 0}
							<MoreRows count={split.folded.length} noun="Open Shifts">
								<ul class="shift-rows more-shifts">
									{#each split.folded as sh (sh.key)}
										{@render shiftItem(sh)}
									{/each}
								</ul>
							</MoreRows>
						{/if}
					</section>
				{/each}
			</div>
		{/if}
	</div>
</section>

<style>
	.list-wrap {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		font-variant-numeric: tabular-nums;
	}
	.week-bar {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.week-pick {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	.week-pick h2 {
		margin: 0;
		font-size: var(--fs-h2);
	}
	.week-turn {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.turn-btn {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		text-decoration: none;
	}
	.day-strip {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: var(--space-2);
	}
	:global(.new-look) a.cal-day {
		width: 100%;
		height: 100%;
		min-height: 9rem;
		padding: var(--space-2);
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: auto auto 1fr;
		justify-items: start;
		align-items: start;
		gap: var(--space-1);
		background: var(--surface);
		color: var(--text);
		border: 1px solid var(--next-row);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		text-decoration: none;
		box-sizing: border-box;
	}
	:global(.new-look) a.cal-day:hover {
		border-color: var(--border);
		text-decoration: none;
	}
	:global(.new-look) a.cal-day.is-past {
		background: var(--section-150);
		color: var(--text-muted);
	}
	:global(.new-look) a.cal-day.is-current {
		border-top: 2px solid var(--next-action);
	}
	:global(.new-look) a.cal-day.is-picked {
		border: 2px solid var(--text);
		background: var(--surface-raised);
		color: var(--text);
	}
	.day-date {
		display: flex;
		align-items: baseline;
		gap: var(--space-1);
	}
	.day-date strong {
		font-size: var(--fs-h2);
		line-height: 1.1;
	}
	.day-going {
		font-weight: 600;
	}
	.day-people {
		display: grid;
		align-content: start;
		gap: var(--space-1);
		padding-top: var(--space-1);
		overflow-wrap: anywhere;
	}
	.day-person {
		display: flex;
		flex-direction: column;
		padding-inline-start: var(--space-2);
		border-inline-start: 3px solid var(--text);
	}
	.cal-day.is-past .day-person {
		border-inline-start-color: var(--text-muted);
	}
	.day-more,
	.cal-open {
		color: var(--text-muted);
	}
	.cal-pri {
		font-weight: 600;
		color: var(--text);
	}
	@media (max-width: 899px) {
		.day-strip {
			gap: var(--space-1);
		}
		/* As strong as the rule above, or the wide layout wins on a phone. */
		:global(.new-look) a.cal-day {
			min-height: 0;
			padding: var(--space-2) 0;
			grid-template-rows: none;
			align-content: start;
			justify-items: center;
			text-align: center;
		}
		.day-date {
			flex-direction: column;
			align-items: center;
			gap: 0;
		}
		.day-people {
			display: none;
		}
		/* Seven columns: whole words, never a word cut in two. */
		.day-going,
		.cal-pri,
		.cal-open {
			font-size: calc(var(--fs-label) * 0.83);
			line-height: 1.25;
			overflow-wrap: normal;
			word-break: normal;
		}
		.cal-day.is-past .cal-open {
			display: none;
		}
	}

	.day-box {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.day-head h2 {
		margin: 0;
		font-size: var(--fs-h2);
	}
	.day-tools {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.day-tools-top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	.find-wrap {
		flex: 1 1 15rem;
		max-width: 24rem;
	}
	.find-row {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}
	.find-input {
		flex: 1 1 auto;
		min-width: 0;
		width: 100%;
	}
	.day-group {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.filter-lbl {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.seg-btn {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		background: var(--surface-raised);
		color: var(--text);
		border: 1px solid var(--border);
		text-decoration: none;
	}
	.seg-btn.is-on {
		background: var(--text);
		color: var(--section-100);
		border-color: var(--text);
	}
	.day-filters {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-2) var(--space-3);
	}
	.filter-field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}
	.filter-field label {
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.star-toggle {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		background: var(--surface-raised);
		color: var(--text);
		border: 1px solid var(--border);
		text-decoration: none;
	}
	.star-toggle.is-on {
		background: var(--next-gold);
		color: var(--next-on-gold);
		border: 2px solid var(--text-strong);
	}
	.apply-btn {
		flex: none;
		white-space: nowrap;
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		text-decoration: none;
	}

	.else-box {
		padding: var(--space-3);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.else-box h3 {
		margin: 0;
		font-size: var(--fs-body);
	}
	.else-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	:global(.new-look) a.else-link {
		display: inline-flex;
		flex-direction: column;
		padding: var(--space-1) var(--space-3);
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		text-decoration: none;
	}
	.else-none {
		margin: 0;
		font-size: var(--fs-label);
	}
	.empty-words {
		margin: 0;
		padding: var(--space-3) 0;
	}

	.day-list {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.shift-group h3 {
		position: sticky;
		top: 0;
		z-index: 3;
		background: var(--section-100);
		margin: 0;
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--border);
		font-size: var(--fs-body);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-2);
	}
	.place-star-wrap {
		display: inline-flex;
		flex: none;
	}
	.place-star-wrap :global(.save) {
		gap: 0;
	}
	.place-star-wrap :global(.key) {
		min-width: var(--control-min);
		min-height: var(--control-min);
		padding: 0;
		display: inline-grid;
		place-items: center;
		font-size: var(--fs-body);
		border-color: var(--next-row);
		color: var(--text-muted);
	}
	.place-star-wrap.is-star :global(.key) {
		background: var(--next-gold);
		color: var(--text);
		border-color: var(--border-strong);
	}
	.sec-count {
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
	}
	.shift-rows {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.shift-item {
		border-bottom: 1px solid var(--next-row);
	}
	details.shift-row > summary.shift-line,
	details.shift-row[open] > summary.shift-line {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: center;
		gap: var(--space-1) var(--space-3);
		width: 100%;
		min-height: var(--control-h);
		padding: var(--space-2) 0;
		list-style: none;
		background: transparent;
		background-image: none;
		border: 0;
		border-radius: 0;
		box-shadow: none;
		color: var(--text);
		font-weight: 400;
		text-decoration: none;
	}
	details.shift-row > summary.shift-line::-webkit-details-marker,
	details.shift-row > summary.shift-line::after {
		display: none;
		content: none;
	}
	details.shift-row:not([open]) > summary.shift-line:hover {
		background: var(--surface);
		background-image: none;
		text-decoration: none;
	}
	details.shift-row[open] > summary.shift-line:hover {
		background: transparent;
		background-image: none;
		text-decoration: none;
	}
	details.shift-row[open] {
		background: var(--surface);
		border-radius: var(--radius-key);
	}
	.shift-star {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		font-size: var(--fs-label);
	}
	.shift-star.is-pri {
		padding: 0 var(--space-2);
		background: var(--next-gold);
		color: var(--next-on-gold);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-key);
		font-weight: 600;
		width: fit-content;
	}
	.pri-word {
		font-size: var(--fs-label);
	}
	.shift-time {
		font-weight: 600;
		white-space: nowrap;
	}
	.shift-loc {
		display: flex;
		flex-direction: column;
		gap: 0;
		min-width: 0;
	}
	.place-link {
		font-weight: 600;
	}
	.shift-sheets {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.shift-sheets.is-needed {
		color: var(--text);
		font-weight: 600;
	}
	.shift-who {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-1);
		min-width: 0;
	}
	.shift-spots {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-2);
		font-size: var(--fs-label);
	}
	.spots-count {
		font-weight: 600;
		white-space: nowrap;
	}
	.shift-act {
		justify-self: start;
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		white-space: nowrap;
	}
	details.shift-row:not([open]) > summary .when-open,
	details.shift-row:global([data-shutting='yes']) > summary .when-open {
		display: none;
	}
	details.shift-row[open]:not([data-shutting='yes']) > summary .when-closed {
		display: none;
	}
	.chev {
		display: inline-block;
		flex: none;
		border: 4px solid transparent;
		border-top: 5px solid currentColor;
		border-bottom: 0;
	}
	details.shift-row[open]:not([data-shutting='yes']) > summary .chev {
		transform: rotate(180deg);
	}
	.shift-body {
		padding-bottom: var(--space-2);
	}

	@media (min-width: 760px) {
		details.shift-row > summary.shift-line,
		details.shift-row[open] > summary.shift-line {
			grid-template-columns: 5.5rem 8.5rem minmax(0, 1.1fr) minmax(0, 1.1fr) 11.5rem auto;
			gap: var(--space-1) var(--space-3);
		}
		.shift-act {
			justify-self: start;
		}
	}
</style>
