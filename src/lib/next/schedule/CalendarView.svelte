<script lang="ts">
	import SaveForm from '../SaveForm.svelte';
	import type { Choices } from '../saves';
	import { settle } from '../settle';
	import ShiftDetail from './ShiftDetail.svelte';
	import { GRID_HOURS } from './times';
	import { scheduleUrl } from './urls';
	import type { ScheduleData, ScheduleFilter, ScheduleLocationRow, ScheduleShift } from './types';

	const FILTER_OPTIONS: readonly { id: ScheduleFilter; label: string }[] = [
		{ id: 'all', label: 'Every shift' },
		{ id: 'open', label: 'Open spots' },
		{ id: 'nobody', label: 'Nobody booked' },
		{ id: 'priority', label: 'Priority' },
		{ id: 'sheets', label: 'Needs blank sheets' }
	];

	const CELL_SHOW_MAX = 3;

	let {
		data,
		choices,
		initialOpen = null
	}: {
		data: ScheduleData;
		choices?: Choices;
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

	const singleDay = $derived(data.activeDay !== null);
	const rangeText = $derived(singleDay ? data.activeDayFullWords : data.weekRangeWords);
	const priorityToggleHref = $derived(
		scheduleUrl(data.params, { priorityOnly: !data.params.priorityOnly, open: null })
	);

	function toggleShift(e: MouseEvent, key: string) {
		e.preventDefault();
		openShiftKey = openShiftKey === key ? null : key;
	}

	function submitOnChange(e: Event) {
		const el = e.currentTarget as HTMLSelectElement;
		el.form?.submit();
	}

	function chipClass(sh: ScheduleShift): string {
		const parts = ['sc-shift-btn'];
		if (sh.isPast) parts.push('is-past');
		else if (sh.bookedCount === 0) parts.push('is-empty');
		else if (sh.openSpots === 0) parts.push('is-full');
		else parts.push('is-partial');
		if (sh.isPriority && !sh.isPast) parts.push('is-priority');
		if (openShiftKey === sh.key) parts.push('is-open');
		return parts.join(' ');
	}

	function splitCellShifts(list: readonly ScheduleShift[]): { shown: ScheduleShift[]; folded: ScheduleShift[] } {
		if (list.length <= CELL_SHOW_MAX) return { shown: [...list], folded: [] };
		const mustShow = list.filter((sh) => sh.bookedCount > 0 || sh.isPriority || sh.key === openShiftKey);
		const rest = list.filter((sh) => !mustShow.includes(sh));
		const room = Math.max(0, CELL_SHOW_MAX - mustShow.length);
		const shown = [...mustShow, ...rest.slice(0, room)].sort((a, b) => a.start.localeCompare(b.start));
		const folded = rest.slice(room);
		return { shown, folded };
	}

	const phoneDayRows = $derived.by(() => {
		const out: { heading: string | null; row: Extract<(typeof data.calendarGroups)[number], { kind: 'row' }>['row']; shifts: ScheduleShift[] }[] = [];
		let pendingHead: string | null = null;
		for (const item of data.calendarGroups) {
			if (item.kind === 'heading') {
				pendingHead = item.label;
				continue;
			}
			const list = item.row.byDay[data.phoneDay] ?? [];
			if (list.length === 0) continue;
			out.push({ heading: pendingHead, row: item.row, shifts: list });
			pendingHead = null;
		}
		return out;
	});
</script>

{#snippet placeStar(row: ScheduleLocationRow)}
	{#if data.canEdit}
		<span
			class="sc-loc-star-wrap"
			class:is-star={row.isPriorityPlace}
			title={row.isPriorityPlace ? `Remove priority from ${row.name}` : `Make ${row.name} a priority`}
		>
			<SaveForm
				save="placePriority"
				quick
				fields={{ place: row.placeKey, on: row.isPriorityPlace ? '0' : '1' }}
				label={row.isPriorityPlace ? '★' : '☆'}
			/>
		</span>
	{:else}
		<span class="sc-loc-star" aria-hidden="true">{row.isPriorityPlace ? '★' : '☆'}</span>
	{/if}
{/snippet}

{#snippet spotSquares(sh: ScheduleShift)}
	{@const shownCount = Math.min(sh.spots, 12)}
	<span class="sc-spots" aria-hidden="true">
		{#each Array.from({ length: shownCount }, (_, i) => i) as idx (idx)}
			<span class="sc-sq" class:is-booked={idx < sh.bookedCount} class:is-open={idx >= sh.bookedCount}></span>
		{/each}
		{#if sh.spots > 12}
			<span class="sc-sq-more">+{sh.spots - 12}</span>
		{/if}
	</span>
{/snippet}

<section class="sc-wrap" aria-label="Shift Calendar">
	<div class="sc-controls">
		<div class="sc-nav-group">
			{#if data.prevHref}
				<a class="key next-key sc-turn-btn" href={data.prevHref}>{singleDay ? 'Previous Day' : 'Previous Week'}</a>
			{:else}
				<button type="button" class="key next-key sc-turn-btn" disabled>{singleDay ? 'Previous Day' : 'Previous Week'}</button>
			{/if}
			{#if data.nextHref}
				<a class="key next-key sc-turn-btn" href={data.nextHref}>{singleDay ? 'Next Day' : 'Next Week'}</a>
			{:else}
				<button type="button" class="key next-key sc-turn-btn" disabled>{singleDay ? 'Next Day' : 'Next Week'}</button>
			{/if}
			<span class="sc-range">{rangeText}</span>
			{#if data.backToWeekHref}
				<a class="key next-key sc-turn-btn" href={data.backToWeekHref}>Back to the Week</a>
			{/if}
		</div>

		<form method="GET" action="/next/schedule" class="sc-filters-group">
			<input type="hidden" name="week" value={data.weekStart} />
			{#if data.activeDay}
				<input type="hidden" name="day" value={data.activeDay} />
			{/if}
			{#if data.params.priorityOnly}
				<input type="hidden" name="priority" value="1" />
			{/if}

			<div class="sc-field">
				<label class="sc-field-lbl" for="sc-ward">Filter by ward</label>
				<select id="sc-ward" class="sc-select" name="ward" onchange={submitOnChange}>
					<option value="" selected={!data.params.ward}>Every ward</option>
					{#each data.wards as w (w)}
						<option value={w} selected={data.params.ward === w}>Ward {w}</option>
					{/each}
				</select>
			</div>

			<div class="sc-field">
				<label class="sc-field-lbl" for="sc-filter">Filter shifts</label>
				<select id="sc-filter" class="sc-select" name="filter" onchange={submitOnChange}>
					{#each FILTER_OPTIONS as opt (opt.id)}
						<option value={opt.id} selected={data.params.filter === opt.id}>{opt.label}</option>
					{/each}
				</select>
			</div>

			<div class="sc-field sc-find-field">
				<label class="sc-field-lbl" for="sc-find">Find a location or volunteer</label>
				<div class="sc-find-row">
					<input
						id="sc-find"
						class="sc-find"
						type="search"
						name="q"
						placeholder="Find a location or volunteer"
						value={data.params.q}
					/>
					<button type="submit" class="key next-key sc-apply-btn">Search</button>
				</div>
			</div>

			<a
				class="key star-toggle"
				class:is-on={data.params.priorityOnly}
				href={priorityToggleHref}
				aria-current={data.params.priorityOnly ? 'true' : undefined}
			>
				<span aria-hidden="true">★</span> Show Only Priority Shifts
			</a>
		</form>
	</div>

	{#if data.filtered}
		<div class="sc-filter-status">
			<span class="sc-match-count">
				{data.matchCount === 1 ? '1 shift matches' : `${data.matchCount} shifts match`}
			</span>
			<a class="key next-key sc-turn-btn" href={data.clearFiltersHref}>Show All Shifts</a>
		</div>
	{/if}

	{#if data.elsewhere.found.length > 0 || data.elsewhere.without.length > 0}
		<div class="sc-elsewhere">
			{#if data.elsewhere.found.length > 0}
				<h3>{singleDay ? 'On Other Days' : 'In Other Weeks'}</h3>
				<ul class="sc-else-list">
					{#each data.elsewhere.found as hit (hit.shiftKey + (hit.personName ?? ''))}
						<li>
							<a class="sc-else-link" href={hit.href}>
								<strong>{hit.personName ?? hit.placeName}</strong>
								<span>{hit.dateWords}, {hit.timeWords}{hit.personName ? `, ${hit.placeName}` : ''}</span>
							</a>
						</li>
					{/each}
				</ul>
				{#if data.elsewhere.moreCount > 0}
					<p class="quiet">{data.elsewhere.moreCount} more. Type more of the name to see fewer.</p>
				{/if}
			{/if}
			{#each data.elsewhere.without as person (person.personKey)}
				<p class="sc-else-none">
					{person.name} has no shift. <a href={person.href}>Open {person.name}’s Profile</a>
				</p>
			{/each}
		</div>
	{/if}

	<!-- Desktop view (>= 760px): Week Grid or One-Day Hour Grid -->
	<div class="sc-desktop">
		{#if data.calendarGroups.length === 0}
			<p class="quiet sc-empty">
				{data.params.q
					? `No location or volunteer matches “${data.params.q}”.`
					: !data.filtered && data.upcomingCount === 0
						? 'No shifts yet.'
						: singleDay
							? `No shifts match on ${data.activeDayFullWords}.`
							: `No shifts match from ${data.weekRangeWords}.`}
			</p>
		{:else if singleDay && data.activeDay}
			<div class="sc-scroll sc-day-scroll">
				<div class="sc-day-grid" role="region" aria-label={`${data.activeDayFullWords}, hour by hour`}>
					<div class="sc-hour-head">
						<div class="sc-hour-corner">Location</div>
						<div class="sc-hours-axis">
							{#each GRID_HOURS as hr (hr.hour)}
								<span class="sc-hour-mark">{hr.label}</span>
							{/each}
						</div>
					</div>

					{#each data.calendarGroups as item (item.kind === 'heading' ? item.key : item.row.placeKey)}
						{#if item.kind === 'heading'}
							<div class="sc-day-ward-head">
								<span class="sc-ward-label">{item.label}</span>
							</div>
						{:else}
							{@const row = item.row}
							{@const openShift = row.dayLanes.placed.find((s) => s.key === openShiftKey) ?? null}
							<div class="sc-day-row">
								<div class="sc-day-loc">
									<div class="sc-loc-head">
										{@render placeStar(row)}
										<a class="sc-loc-link" href={row.href}>{row.name}</a>
										{#if row.quadrant}
											<span class="sc-loc-quad">{row.quadrant}</span>
										{/if}
									</div>
								</div>
								<div class="sc-day-track" style="--lanes: {row.dayLanes.laneCount};">
									<div class="sc-hour-lines" aria-hidden="true">
										{#each GRID_HOURS as hr (hr.hour)}
											<span class="sc-hour-line"></span>
										{/each}
									</div>
									{#each row.dayLanes.placed as bar (bar.key)}
										<a
											class="{chipClass(bar)} sc-bar"
											href={scheduleUrl(data.params, { open: openShiftKey === bar.key ? null : bar.key })}
											style="left: {bar.leftPct.toFixed(4)}%; width: {bar.widthPct.toFixed(4)}%; --lane: {bar.lane};"
											aria-expanded={openShiftKey === bar.key ? 'true' : 'false'}
											onclick={(e) => toggleShift(e, bar.key)}
										>
											<span class="sc-sh-top">
												<span class="sc-sh-time">{bar.isPriority ? '★ ' : ''}{bar.startLabel}</span>
												{@render spotSquares(bar)}
											</span>
											<span class="sc-sh-who">
												{bar.chipWhoText}{#if bar.sheetsNeeded} · Needs blank sheets{/if}
											</span>
										</a>
									{/each}
								</div>
							</div>
							{#if openShift}
								<div class="sc-day-detail" id="open-shift">
									<div class="sc-detail-inner">
										<ShiftDetail
											shift={openShift}
											canEdit={data.canEdit}
											{choices}
											onclose={() => (openShiftKey = null)}
										/>
									</div>
								</div>
							{/if}
						{/if}
					{/each}
				</div>
			</div>
		{:else}
			<div class="sc-scroll">
				<table class="sc-table" aria-label={`Shifts from ${data.weekRangeWords}`}>
					<thead>
						<tr>
							<th class="sc-corner" scope="col">Location</th>
							{#each data.weekDays as day (day.iso)}
								<th
									class="sc-day-th"
									class:is-past={day.isPast}
									class:is-current={day.isToday}
									scope="col"
								>
									<a
										class="sc-day-hd-btn"
										href={day.dayHref}
										aria-label={`See ${day.fullDate} hour by hour`}
									>
										<span class="sc-day-wd">{day.shortWeekday}</span>
										<span class="sc-day-dt">{day.shortDate}</span>
									</a>
								</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each data.calendarGroups as item (item.kind === 'heading' ? item.key : item.row.placeKey)}
							{#if item.kind === 'heading'}
								<tr class="sc-ward-row">
									<th class="sc-ward-cell" scope="colgroup" colspan="8">
										<span class="sc-ward-label">{item.label}</span>
									</th>
								</tr>
							{:else}
								{@const row = item.row}
								{@const openShiftInRow =
									data.weekDays.flatMap((d) => row.byDay[d.iso] ?? []).find((sh) => sh.key === openShiftKey) ?? null}
								<tr class="sc-loc-row">
									<th class="sc-loc-cell" scope="row">
										<div class="sc-loc-head">
											{@render placeStar(row)}
											<a class="sc-loc-link" href={row.href}>{row.name}</a>
											{#if row.quadrant}
												<span class="sc-loc-quad">{row.quadrant}</span>
											{/if}
										</div>
									</th>
									{#each data.weekDays as day (day.iso)}
										{@const list = row.byDay[day.iso] ?? []}
										{@const parts = splitCellShifts(list)}
										<td class="sc-day-cell" class:is-past={day.isPast} class:is-current={day.isToday}>
											{#if list.length > 0}
												<div class="sc-cell-stack">
													{#each parts.shown as sh (sh.key)}
														<a
															class={chipClass(sh)}
															href={scheduleUrl(data.params, { open: openShiftKey === sh.key ? null : sh.key })}
															aria-expanded={openShiftKey === sh.key ? 'true' : 'false'}
															onclick={(e) => toggleShift(e, sh.key)}
														>
															<span class="sc-sh-top">
																<span class="sc-sh-time">{sh.isPriority ? '★ ' : ''}{sh.startLabel}</span>
																{@render spotSquares(sh)}
															</span>
															<span class="sc-sh-who">
																{sh.chipWhoText}{#if sh.sheetsNeeded} · Needs blank sheets{/if}
															</span>
														</a>
													{/each}
													{#if parts.folded.length > 0}
														<details class="sc-cell-fold" use:settle>
															<summary class="sc-cell-more">+{parts.folded.length} More Open</summary>
															<div class="sc-cell-stack sc-cell-folded">
																{#each parts.folded as sh (sh.key)}
																	<a
																		class={chipClass(sh)}
																		href={scheduleUrl(data.params, { open: openShiftKey === sh.key ? null : sh.key })}
																		aria-expanded={openShiftKey === sh.key ? 'true' : 'false'}
																		onclick={(e) => toggleShift(e, sh.key)}
																	>
																		<span class="sc-sh-top">
																			<span class="sc-sh-time">{sh.isPriority ? '★ ' : ''}{sh.startLabel}</span>
																			{@render spotSquares(sh)}
																		</span>
																		<span class="sc-sh-who">{sh.chipWhoText}</span>
																	</a>
																{/each}
															</div>
														</details>
													{/if}
												</div>
											{/if}
										</td>
									{/each}
								</tr>
								{#if openShiftInRow}
									<tr class="sc-detail-row" id="open-shift">
										<td class="sc-detail-cell" colspan="8">
											<div class="sc-detail-inner">
												<ShiftDetail
													shift={openShiftInRow}
													canEdit={data.canEdit}
													{choices}
													onclose={() => (openShiftKey = null)}
												/>
											</div>
										</td>
									</tr>
								{/if}
							{/if}
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</div>

	<!-- Phone day view (< 760px): 7-day strip with stacked shifts under it -->
	<div class="sc-phone">
		<div class="sc-phone-strip" role="group" aria-label="Pick a Day">
			{#each data.weekDays as day (day.iso)}
				<a
					class="sc-phone-day-btn"
					class:is-current={day.isToday}
					class:is-picked={day.iso === data.phoneDay}
					href={day.dayHref}
					aria-current={day.iso === data.phoneDay ? 'date' : undefined}
				>
					<span class="sc-pday-wd">{day.shortWeekday}</span>
					<span class="sc-pday-num">{day.dayNum}</span>
				</a>
			{/each}
		</div>

		<h3 class="sc-phone-date">{data.activeDayFullWords}</h3>

		{#if phoneDayRows.length === 0}
			<p class="quiet sc-empty">
				{!data.filtered && data.upcomingCount === 0 ? 'No shifts yet.' : `No shifts match on ${data.activeDayFullWords}.`}
			</p>
		{:else}
			<div class="sc-phone-list">
				{#each phoneDayRows as entry (entry.row.placeKey)}
					{#if entry.heading}
						<p class="sc-phone-ward">{entry.heading}</p>
					{/if}
					<section class="sc-phone-loc">
						<div class="sc-loc-head">
							{@render placeStar(entry.row)}
							<a class="sc-loc-link" href={entry.row.href}>{entry.row.name}</a>
							{#if entry.row.quadrant}
								<span class="sc-loc-quad">{entry.row.quadrant}</span>
							{/if}
						</div>
						<div class="sc-phone-shifts">
							{#each entry.shifts as sh (sh.key)}
								<details class="sc-phone-fold" open={openShiftKey === sh.key} use:settle>
									<summary class="{chipClass(sh)} sc-phone-shift">
										<span class="sc-sh-top">
											<span class="sc-sh-time">
												{sh.isPriority ? '★ Priority · ' : ''}{sh.timeWords}
											</span>
											{@render spotSquares(sh)}
										</span>
										<span class="sc-sh-who">
											{sh.bookedCount === 0
												? `${sh.openSpotsWords}`
												: `${sh.bookings.map((b) => b.name).join(', ')} · ${sh.openSpotsWords}`}
											{#if sh.sheetsNote} · {sh.sheetsNote}{/if}
										</span>
									</summary>
									<div class="sc-phone-detail">
										<ShiftDetail shift={sh} canEdit={data.canEdit} {choices} />
									</div>
								</details>
							{/each}
						</div>
					</section>
				{/each}
			</div>
		{/if}
	</div>

	<div class="sc-key" aria-label="Calendar Key">
		<span class="sc-key-item">
			<span class="sc-sq is-booked" aria-hidden="true"></span>Booked spot
		</span>
		<span class="sc-key-item">
			<span class="sc-sq is-open" aria-hidden="true"></span>Open spot
		</span>
		<span class="sc-key-item">
			<span class="sc-key-box is-empty" aria-hidden="true"></span>Nobody booked
		</span>
		<span class="sc-key-item">
			<span class="sc-key-box is-full" aria-hidden="true"></span>Full shift
		</span>
		<span class="sc-key-item">★ Priority</span>
	</div>
</section>

<style>
	.sc-wrap {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		font-variant-numeric: tabular-nums;
		min-width: 0;
	}
	.sc-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--space-2) var(--space-4);
	}
	.sc-nav-group {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.sc-range {
		font-size: var(--fs-body);
		font-weight: 600;
		color: var(--text);
		white-space: nowrap;
	}
	.sc-turn-btn {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		text-decoration: none;
	}
	.sc-filters-group {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: flex-end;
		flex: 1 1 20rem;
		gap: var(--space-2) var(--space-3);
		min-width: 0;
	}
	.sc-field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}
	.sc-field-lbl {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
	}
	.sc-select {
		min-width: 8.5rem;
	}
	.sc-find-field {
		flex: 1 1 12.5rem;
		max-width: 17.5rem;
	}
	.sc-find-row {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}
	.sc-find {
		flex: 1 1 auto;
		min-width: 0;
		width: 100%;
	}
	:global(.next.has-js) .sc-apply-btn {
		display: none;
	}
	.star-toggle {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		background: var(--surface-raised);
		color: var(--text);
		border: 1px solid var(--border);
		text-decoration: none;
		white-space: nowrap;
	}
	.star-toggle:hover {
		border-color: var(--text);
	}
	.star-toggle.is-on {
		background: var(--next-gold);
		color: var(--next-on-gold);
		border: 2px solid var(--text-strong);
	}
	.sc-apply-btn {
		flex: none;
		white-space: nowrap;
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
	}
	.sc-filter-status {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		padding: var(--space-2) var(--space-3);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius-key);
	}
	.sc-match-count {
		font-weight: 600;
	}
	.sc-elsewhere {
		padding: var(--space-3);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.sc-elsewhere h3 {
		margin: 0;
		font-size: var(--fs-body);
	}
	.sc-else-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	:global(.next) a.sc-else-link {
		display: inline-flex;
		flex-direction: column;
		padding: var(--space-1) var(--space-3);
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		text-decoration: none;
	}
	:global(.next) a.sc-else-link:hover {
		border-color: var(--text);
		text-decoration: none;
	}
	.sc-else-none {
		margin: 0;
		font-size: var(--fs-label);
	}
	.sc-empty {
		padding: var(--space-4) 0;
		margin: 0;
	}

	/* Desktop vs Phone switch at 760px, matching the mockup */
	.sc-phone {
		display: none;
	}
	@media (max-width: 759px) {
		.sc-desktop {
			display: none;
		}
		.sc-phone {
			display: flex;
			flex-direction: column;
			gap: var(--space-3);
		}
		.sc-filters-group {
			width: 100%;
		}
		.sc-field,
		.sc-find-field {
			flex: 1 1 100%;
			max-width: none;
		}
	}

	/* Scrollable grid container */
	.sc-scroll {
		overflow: auto;
		max-width: 100%;
		max-height: calc(100dvh - 12rem);
		min-height: 15rem;
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
		background: var(--section-100);
	}
	.sc-table {
		width: 100%;
		min-width: 58rem;
		border-collapse: separate;
		border-spacing: 0;
		table-layout: fixed;
	}
	.sc-table thead th {
		position: sticky;
		top: 0;
		z-index: 4;
		background: var(--surface);
		border-bottom: 1px solid var(--border);
		border-right: 1px solid var(--next-row);
		padding: 0;
		text-align: start;
		vertical-align: bottom;
	}
	.sc-table thead th:last-child {
		border-right: 0;
	}
	.sc-table thead th.sc-corner {
		left: 0;
		z-index: 6;
		width: 11rem;
		padding: var(--space-2) var(--space-3);
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
		border-right: 1px solid var(--border);
	}
	.sc-day-th {
		font-weight: 400;
	}
	.sc-day-th.is-past {
		background: var(--section-150);
	}
	.sc-day-th.is-current {
		border-bottom: 2px solid var(--next-action);
	}
	:global(.next) a.sc-day-hd-btn {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		justify-content: center;
		gap: var(--space-1);
		width: 100%;
		min-height: var(--control-h);
		padding: var(--space-2) var(--space-2);
		text-decoration: none;
	}
	:global(.next) a.sc-day-hd-btn:hover {
		background: var(--surface-raised);
		text-decoration: none;
	}
	.sc-day-wd {
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
	}
	.sc-day-dt {
		font-size: var(--fs-body);
		font-weight: 600;
		color: var(--text);
		text-decoration: underline 1px color-mix(in srgb, currentColor 50%, transparent);
		text-underline-offset: 0.2em;
	}

	.sc-ward-row th {
		background: var(--section-150);
		border-bottom: 1px solid var(--next-row);
		padding: var(--space-1) var(--space-3);
		text-align: start;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.sc-ward-label {
		position: sticky;
		left: var(--space-3);
		display: inline-block;
	}
	.sc-loc-cell {
		position: sticky;
		left: 0;
		z-index: 3;
		width: 11rem;
		background: var(--section-100);
		border-right: 1px solid var(--border);
		border-bottom: 1px solid var(--next-row);
		padding: var(--space-2) var(--space-3);
		text-align: start;
		vertical-align: top;
		font-weight: 600;
	}
	.sc-loc-head {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		min-width: 0;
	}
	.sc-loc-star {
		flex: none;
		color: var(--text-muted);
		font-size: var(--fs-body);
		line-height: 1.3;
	}
	.sc-loc-star-wrap {
		display: inline-flex;
		flex: none;
	}
	.sc-loc-star-wrap :global(.save) {
		gap: 0;
	}
	.sc-loc-star-wrap :global(.key) {
		min-width: var(--control-min);
		min-height: var(--control-min);
		padding: 0;
		display: inline-grid;
		place-items: center;
		font-size: var(--fs-body);
		border-color: transparent;
		background: transparent;
		color: var(--text-muted);
	}
	.sc-loc-star-wrap :global(.key:hover) {
		border-color: var(--border);
		background: var(--surface-raised);
		color: var(--text);
	}
	.sc-loc-star-wrap.is-star :global(.key) {
		background: var(--next-gold);
		color: var(--text);
		border-color: var(--border-strong);
	}
	.sc-loc-link {
		font-weight: 600;
		font-size: var(--fs-body);
		line-height: 1.3;
		overflow-wrap: break-word;
	}
	.sc-loc-quad {
		flex: none;
		margin-inline-start: auto;
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
	}

	.sc-day-cell {
		border-right: 1px solid var(--next-row);
		border-bottom: 1px solid var(--next-row);
		padding: var(--space-1);
		vertical-align: top;
		background: var(--section-100);
	}
	.sc-day-cell:last-child {
		border-right: 0;
	}
	.sc-day-cell.is-past,
	.sc-day-cell.is-current {
		background: var(--surface);
	}
	.sc-cell-stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.sc-cell-folded {
		margin-top: var(--space-1);
	}
	details.sc-cell-fold > summary.sc-cell-more {
		list-style: none;
		background-image: none;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
		padding: var(--space-1);
		text-decoration: underline 1px;
	}
	details.sc-cell-fold > summary.sc-cell-more::-webkit-details-marker,
	details.sc-cell-fold > summary.sc-cell-more::after {
		display: none;
		content: none;
	}

	/* Spot squares */
	.sc-spots {
		display: inline-flex;
		align-items: center;
		gap: calc(var(--space-1) / 2);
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

	/* Compact shift chip */
	:global(.next) a.sc-shift-btn,
	.sc-shift-btn {
		display: grid;
		gap: 0;
		align-content: center;
		width: 100%;
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-key);
		border: 1px solid var(--border);
		background: var(--surface-raised);
		color: var(--text);
		font-size: var(--fs-label);
		font-weight: 400;
		line-height: 1.25;
		text-align: start;
		text-decoration: none;
		overflow: hidden;
		box-sizing: border-box;
	}
	:global(.next) a.sc-shift-btn:hover,
	.sc-shift-btn:hover {
		border-color: var(--text);
		text-decoration: none;
	}
	:global(.next) a.sc-shift-btn.is-empty,
	.sc-shift-btn.is-empty {
		background: var(--section-100);
		border: 1px dashed var(--border);
	}
	:global(.next) a.sc-shift-btn.is-full,
	.sc-shift-btn.is-full {
		background: var(--section-150);
		border: 1px solid var(--border);
	}
	:global(.next) a.sc-shift-btn.is-priority,
	.sc-shift-btn.is-priority {
		border-left: 3px solid var(--next-action);
	}
	:global(.next) a.sc-shift-btn.is-past,
	.sc-shift-btn.is-past {
		background: var(--surface);
		border: 1px solid var(--next-row);
		color: var(--text-muted);
	}
	.sc-shift-btn.is-past .sc-sq.is-booked {
		background: var(--text-muted);
		border-color: var(--text-muted);
	}
	:global(.next) a.sc-shift-btn.is-open,
	.sc-shift-btn.is-open {
		border-color: var(--next-action);
		outline: 2px solid var(--focus-ring);
		outline-offset: 1px;
	}
	.sc-sh-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-1);
		min-width: 0;
	}
	.sc-sh-time {
		font-weight: 600;
		white-space: nowrap;
		font-size: var(--fs-label);
	}
	.sc-sh-who {
		font-size: var(--fs-label);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		color: inherit;
	}

	@media (min-width: 760px) and (max-width: 1099px) {
		.sc-table {
			min-width: 0;
		}
		.sc-table thead th.sc-corner,
		.sc-loc-cell {
			width: 8.5rem;
			padding: var(--space-1) var(--space-2);
		}
		.sc-table .sc-sh-top {
			flex-wrap: wrap;
		}
		.sc-table .sc-sh-who {
			white-space: normal;
			overflow: visible;
			overflow-wrap: anywhere;
		}
	}

	/* Expanded shift detail inside table or hour grid */
	.sc-detail-cell {
		padding: 0;
		border-bottom: 2px solid var(--border);
		background: var(--surface);
	}
	.sc-detail-inner {
		position: sticky;
		left: 0;
		max-width: calc(100vw - var(--space-6));
		padding: var(--space-2) var(--space-3);
		background: var(--surface);
	}

	/* One-day hour grid (8 am to 9 pm) */
	.sc-day-grid {
		min-width: 58rem;
		display: grid;
	}
	.sc-hour-head {
		position: sticky;
		top: 0;
		z-index: 4;
		display: grid;
		grid-template-columns: 11rem minmax(0, 1fr);
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	.sc-hour-corner {
		position: sticky;
		left: 0;
		z-index: 6;
		background: var(--surface);
		padding: var(--space-2) var(--space-3);
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
		border-right: 1px solid var(--border);
	}
	.sc-hours-axis {
		display: grid;
		grid-template-columns: repeat(13, minmax(0, 1fr));
	}
	.sc-hour-mark {
		padding: var(--space-2) var(--space-1);
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
		border-right: 1px solid var(--next-row);
		white-space: nowrap;
		overflow: hidden;
	}
	.sc-hour-mark:last-child {
		border-right: 0;
	}
	.sc-day-ward-head {
		background: var(--section-150);
		border-bottom: 1px solid var(--next-row);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.sc-day-row {
		display: grid;
		grid-template-columns: 11rem minmax(0, 1fr);
		border-bottom: 1px solid var(--next-row);
		background: var(--section-100);
	}
	.sc-day-loc {
		position: sticky;
		left: 0;
		z-index: 3;
		background: var(--section-100);
		border-right: 1px solid var(--border);
		padding: var(--space-2) var(--space-3);
	}
	.sc-day-track {
		position: relative;
		min-height: calc(var(--lanes, 1) * (var(--control-h) + var(--space-3)) + var(--space-2));
	}
	.sc-hour-lines {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(13, minmax(0, 1fr));
		pointer-events: none;
	}
	.sc-hour-line {
		border-right: 1px solid var(--next-row);
	}
	.sc-hour-line:last-child {
		border-right: 0;
	}
	.sc-bar {
		position: absolute;
		top: calc(var(--lane, 0) * (var(--control-h) + var(--space-3)) + var(--space-1));
		min-height: calc(var(--control-h) + var(--space-1));
		z-index: 2;
	}
	.sc-day-detail {
		border-bottom: 2px solid var(--border);
		background: var(--surface);
	}

	/* Phone strip and stacked cards */
	.sc-phone-strip {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: var(--space-1);
	}
	:global(.next) a.sc-phone-day-btn {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-height: var(--control-h);
		padding: var(--space-1) 0;
		border-radius: var(--radius-key);
		border: 1px solid var(--border);
		background: var(--surface-raised);
		color: var(--text);
		text-decoration: none;
	}
	:global(.next) a.sc-phone-day-btn:hover {
		border-color: var(--text);
		text-decoration: none;
	}
	:global(.next) a.sc-phone-day-btn.is-current {
		border-color: var(--next-action);
	}
	:global(.next) a.sc-phone-day-btn.is-picked {
		background: var(--text);
		color: var(--section-100);
		border-color: var(--text);
	}
	.sc-pday-wd {
		font-size: var(--fs-label);
	}
	.sc-pday-num {
		font-size: var(--fs-body);
		font-weight: 600;
	}
	.sc-phone-date {
		margin: 0;
		font-size: var(--fs-h2);
	}
	.sc-phone-list {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.sc-phone-ward {
		margin: var(--space-2) 0 0;
		padding: var(--space-1) 0;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
		border-bottom: 1px solid var(--border);
	}
	.sc-phone-loc {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
	}
	.sc-phone-shifts {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	details.sc-phone-fold > summary.sc-phone-shift,
	details.sc-phone-fold[open] > summary.sc-phone-shift {
		list-style: none;
		background-image: none;
		box-shadow: none;
		min-height: var(--control-h);
		padding: var(--space-2) var(--space-3);
		text-decoration: none;
	}
	details.sc-phone-fold > summary.sc-phone-shift:hover {
		background-image: none;
		text-decoration: none;
	}
	details.sc-phone-fold > summary.sc-phone-shift::-webkit-details-marker,
	details.sc-phone-fold > summary.sc-phone-shift::after {
		display: none;
		content: none;
	}
	.sc-phone-detail {
		margin-top: var(--space-2);
	}

	/* Calendar key */
	.sc-key {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.sc-key-item {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}
	.sc-key-box {
		display: inline-block;
		width: 14px;
		height: 12px;
		border-radius: 2px;
	}
	.sc-key-box.is-empty {
		background: var(--section-100);
		border: 1px dashed var(--border);
	}
	.sc-key-box.is-full {
		background: var(--section-150);
		border: 1px solid var(--border);
	}
</style>
