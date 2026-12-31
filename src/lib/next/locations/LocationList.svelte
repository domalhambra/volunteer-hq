<script lang="ts">
	import SaveForm from '../SaveForm.svelte';
	import { settle } from '../settle';
	import AddLocationForm from './AddLocationForm.svelte';
	import EditLocationForm from './EditLocationForm.svelte';
	import EditTimesForm from './EditTimesForm.svelte';
	import LocationFind from './LocationFind.svelte';
	import ScheduleTabs from './ScheduleTabs.svelte';
	import VisibilityToggle from './VisibilityToggle.svelte';
	import { matchesLocation, withFind } from './find';
	import type { LocationsListData } from './types';

	let { data }: { data: LocationsListData } = $props();

	// What is typed stays until the page itself brings another search or another list.
	let draft = $state<{ base: string; value: string } | null>(null);
	const base = $derived(`${data.tab}|${data.q}`);
	const query = $derived(draft && draft.base === base ? draft.value : data.q);
	const setQuery = (value: string) => {
		draft = { base, value };
	};
	const shownItems = $derived(data.items.filter((item) => matchesLocation(item, query)));

	const isRecurring = $derived(data.tab === 'recurring');
	const descWords = $derived(
		isRecurring
			? 'Locations that repeat every week.'
			: 'Locations used on one date, such as a festival or a fair.'
	);
	const emptyWords = $derived(
		isRecurring ? 'No recurring locations yet.' : 'No one-off locations yet.'
	);
</script>

<div class="loc-page">
	<ScheduleTabs
		active={data.tab}
		upcomingShiftsCount={data.upcomingShiftsCount}
		recurringCount={data.recurringCount}
		oneOffCount={data.oneOffCount}
	/>

	<div class="loc-view-bar">
		<p class="loc-view-desc">{descWords}</p>
		{#if data.canEdit}
			<AddLocationForm
				existingLocations={data.existingLocations}
				kind={data.tab === 'oneoff' ? 'event' : 'place'}
				today={data.today}
				upcomingDays={data.upcomingDays}
			/>
		{/if}
	</div>

	<div class="loc-tools">
	{#if data.items.length > 0}
		<form method="GET" action="/next/schedule/locations" class="loc-find-form" role="search">
			{#if data.tab !== 'recurring'}<input type="hidden" name="tab" value={data.tab} />{/if}
			<input type="hidden" name="sort" value={data.sort} />
			<input type="hidden" name="dir" value={data.dir} />
			<LocationFind {query} onQueryChange={setQuery} />
		</form>
	{/if}
	<div class="loc-sort-bar" role="navigation" aria-label="Sort Locations">
		<span class="sort-lbl">Sort by</span>
		<div class="sort-links">
			{#each data.sortLinks as link (link.field)}
				<a
					class="key sort-link"
					class:is-on={link.active}
					href={withFind(link.href, query)}
					aria-current={link.active ? 'true' : undefined}
				>
					{link.label}{#if link.active} <span aria-hidden="true">{link.dir === 'asc' ? '↑' : '↓'}</span>{/if}
				</a>
			{/each}
		</div>
	</div>
	</div>

	{#if data.items.length === 0}
		<p class="quiet empty-words">{emptyWords}</p>
	{:else if shownItems.length === 0}
		<p class="quiet empty-words" role="status">
			No {isRecurring ? 'recurring' : 'one-off'} location matches “{query.trim()}”.
		</p>
	{:else}
		<div class="loc-table-wrap">
			<div class="loc-head" aria-hidden="true">
				<span class="col-head col-loc-head">Location</span>
				<span class="col-head">Ward</span>
				<span class="col-head">Times</span>
				<span class="col-head">Next 7 Days</span>
				<span class="col-head">Signatures</span>
				<span class="col-head">Status</span>
				{#if data.canEdit}
					<span class="col-head">Actions</span>
				{/if}
			</div>

			<ul class="loc-list">
				{#each shownItems as item (item.key)}
					<li class="loc-row">
						<div class="loc-line" class:no-actions={!data.canEdit}>
							<div class="loc-name-cell">
								{#if data.canEdit}
									<span
										class="place-star-wrap"
										class:is-star={item.priority}
										title={item.priority ? `Remove priority from ${item.name}` : `Make ${item.name} a priority`}
									>
										<SaveForm
											save="placePriority"
											quick
											fields={{ place: item.key, on: item.priority ? '0' : '1' }}
											label={item.priority ? '★' : '☆'}
											disabled={!item.canSyncUpdate}
										/>
									</span>
								{:else if item.priority}
									<span class="star-static" aria-label="Priority location">★</span>
								{/if}
								<a class="loc-name" href={item.href}>{item.name}</a>
							</div>

							<div class="loc-area">{item.areaLabel ?? 'No ward set'}</div>

							<div class="loc-times">
								<span>{item.timesSummary}</span>
								{#if item.address}
									<span class="loc-where">{item.address}</span>
								{/if}
							</div>

							<div class="loc-week">
								{#if item.shiftsNext7 === 0}
									<span class="quiet">No shifts</span>
									<span class="quiet loc-week-when">in the next 7 days</span>
								{:else}
									<a class="loc-week-link" href={`${item.href}#loc-going`}>{item.openNext7Words}</a>
									<span class="quiet loc-week-when">in the next 7 days</span>
									<span class="quiet">{item.volunteersNext7Words}</span>
								{/if}
							</div>

							<div class="loc-sigs">
								{#if item.reported > 0}
									<span class="loc-sig-main">{item.reported.toLocaleString('en-US')} reported</span>
									{#if item.perShift !== null}
										<span class="quiet loc-sig-sub">{item.perShift} per shift</span>
									{/if}
								{:else}
									<span class="quiet">No report yet</span>
								{/if}
							</div>

							<div class="loc-vis" class:is-off={item.visibilityOff}>{item.visibilityLabel}</div>

							{#if data.canEdit}
								<div class="loc-actions">
									<details class="row-fold" use:settle>
										<summary class="key next-key row-action-btn">Edit</summary>
										<div class="row-fold-body row-edit-stack">
											<EditTimesForm
												locationKey={item.key}
												kind={item.kind}
												name={item.name}
												today={data.today}
												timeLines={item.timeLines}
												upcomingBookedShifts={item.upcomingBookedShifts}
												timesStatus={item.timesStatus}
												upcomingDays={data.upcomingDays}
											/>
											<EditLocationForm
												locationKey={item.key}
												kind={item.kind}
												name={item.name}
												address={item.address}
												ward={item.ward}
												quadrant={item.quadrant}
												notes={item.notes}
												conflicts={item.conflicts}
												canSyncUpdate={item.canSyncUpdate}
											/>
										</div>
									</details>

									<details class="row-fold" use:settle>
										<summary class="key next-key row-action-btn">More</summary>
										<div class="row-fold-body more-panel">
											<VisibilityToggle
												locationKey={item.key}
												name={item.name}
												shown={item.shown}
												upcomingOpenShiftsCount={item.upcomingOpenShiftsCount}
												hasPinnedPriorityShift={item.hasPinnedPriorityShift}
												upcomingBookedNames={item.upcomingBookedNames}
												canSyncUpdate={item.canSyncUpdate}
											/>
											<a class="more-link" href={item.href}>Open {item.name}</a>
										</div>
									</details>
								</div>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</div>

<style>
	.loc-page {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		font-variant-numeric: tabular-nums;
	}
	.loc-view-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-2) var(--space-4);
	}
	.loc-view-desc {
		margin: 0;
		color: var(--text-muted);
		line-height: var(--control-h);
	}
	.loc-tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	.loc-find-form {
		display: contents;
	}
	.loc-sort-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.sort-lbl {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.sort-links {
		display: inline-flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.sort-link {
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		background: var(--surface-raised);
		color: var(--text);
		border: 1px solid var(--border);
		text-decoration: none;
		font-size: var(--fs-label);
	}
	:global(.next) a.sort-link {
		text-decoration: none;
	}
	:global(.next) a.sort-link:hover {
		border-color: var(--text);
	}
	:global(.next) a.sort-link.is-on {
		background: var(--text);
		color: var(--section-100);
		border-color: var(--text);
	}
	.empty-words {
		margin: 0;
	}
	.loc-table-wrap {
		display: grid;
		gap: 0;
	}
	.loc-head {
		display: none;
	}
	.loc-list {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--border);
	}
	.loc-row {
		border-bottom: 1px solid var(--next-row);
		padding: var(--space-2) 0;
	}
	.loc-line {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-1) var(--space-3);
		align-items: start;
	}
	.loc-name-cell {
		display: flex;
		flex-wrap: nowrap;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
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
		color: var(--next-on-gold);
		border-color: var(--border-strong);
	}
	.star-static {
		color: var(--text);
		font-weight: 600;
	}
	.loc-name {
		font-weight: 600;
		color: var(--text);
		min-width: 0;
		overflow-wrap: break-word;
	}
	.loc-area {
		font-size: var(--fs-label);
		color: var(--text);
	}
	.loc-times {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		font-size: var(--fs-label);
		color: var(--text);
		min-width: 0;
	}
	.loc-where {
		color: var(--text-muted);
	}
	.loc-week {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--space-2);
		font-size: var(--fs-label);
	}
	.loc-week-link {
		font-weight: 600;
	}
	.loc-sigs {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--space-2);
		font-size: var(--fs-label);
	}
	.loc-sig-main {
		font-weight: 600;
		color: var(--text);
	}
	.loc-vis {
		font-size: var(--fs-label);
		color: var(--text);
		white-space: nowrap;
	}
	.loc-vis.is-off {
		color: var(--text-muted);
	}
	.loc-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-2);
		padding-top: var(--space-1);
	}
	details.row-fold {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		max-width: 100%;
	}
	details.row-fold[open] {
		flex: 1 1 100%;
		width: 100%;
	}
	details.row-fold > summary.row-action-btn {
		list-style: none;
		background-image: none;
		box-shadow: none;
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
		text-decoration: none;
	}
	details.row-fold[open] > summary.row-action-btn {
		background: var(--surface-raised);
		color: var(--text);
		border-color: var(--text);
	}
	details.row-fold > summary::-webkit-details-marker {
		display: none;
	}
	details.row-fold > summary::after {
		content: none;
		display: none;
	}
	.row-fold-body {
		margin-top: var(--space-2);
		width: 100%;
	}
	.row-edit-stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.more-panel {
		padding: var(--space-3);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	.more-link {
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.quiet {
		color: var(--text-muted);
	}

	@media (min-width: 1000px) {
		.loc-head {
			display: grid;
			grid-template-columns: minmax(0, 1.3fr) 6.5rem minmax(0, 1.45fr) 9.5rem 7.5rem 5.5rem 9.5rem;
			gap: 0 var(--space-3);
			padding: var(--space-2) 0;
			font-size: var(--fs-label);
			font-weight: 400;
			color: var(--text-muted);
		}
		.col-loc-head {
			padding-inline-start: var(--space-6);
		}
		.loc-line {
			grid-template-columns: minmax(0, 1.3fr) 6.5rem minmax(0, 1.45fr) 9.5rem 7.5rem 5.5rem 9.5rem;
			gap: var(--space-2) var(--space-3);
			align-items: center;
			min-height: var(--control-h);
		}
		.loc-line.no-actions {
			grid-template-columns: minmax(0, 1.3fr) 6.5rem minmax(0, 1.45fr) 9.5rem 7.5rem 5.5rem;
		}
		.loc-week {
			flex-direction: column;
			gap: 0;
		}
		.loc-week-when {
			display: none;
		}
		.loc-sigs {
			flex-direction: column;
			gap: 0;
		}
		.loc-actions {
			padding-top: 0;
			justify-self: start;
		}
		.loc-actions:has(> details[open]) {
			grid-column: 1 / -1;
			width: 100%;
			padding-top: var(--space-2);
		}
	}
</style>
