<script lang="ts">
	import AddPerson from '../AddPerson.svelte';
	import LocationFind from './LocationFind.svelte';
	import ScheduleTabs from './ScheduleTabs.svelte';
	import { matchesLocation } from './find';
	import type { LocationListItem, LocationsListData } from './types';

	let { data }: { data: LocationsListData } = $props();

	// What is typed stays until the page itself brings another search or another list.
	let draft = $state<{ base: string; value: string } | null>(null);
	const base = $derived(`${data.tab}|${data.q}`);
	const query = $derived(draft && draft.base === base ? draft.value : data.q);
	const setQuery = (value: string) => {
		draft = { base, value };
	};
	const shownItems = $derived(data.items.filter((item) => matchesLocation(item, query)));

	const byReport = $derived(data.resultsSort === 'perShift');
	const shownValue = (item: LocationListItem) => (byReport ? (item.perShift ?? 0) : item.reported);
	const maxShown = $derived(Math.max(...data.items.map(shownValue), 1));

	function submitOnChange(e: Event) {
		const el = e.currentTarget as HTMLSelectElement;
		el.form?.submit();
	}
</script>

<div class="lp-results">
	<ScheduleTabs
		active="results"
		upcomingShiftsCount={data.upcomingShiftsCount}
		recurringCount={data.recurringCount}
		oneOffCount={data.oneOffCount}
	>
		{#snippet action()}
			<AddPerson />
		{/snippet}
	</ScheduleTabs>

	<form method="GET" action="/next/schedule/locations" class="lp-res-bar">
		<input type="hidden" name="tab" value="results" />
		{#if data.items.length > 0}<LocationFind {query} onQueryChange={setQuery} />{/if}
		<div class="lp-sort-field">
			<label class="lp-sort-lbl" for="lp-results-sort">Sort by</label>
			<select id="lp-results-sort" class="lp-sort-select" name="sort" onchange={submitOnChange}>
				<option value="reported" selected={!byReport}>Most signatures</option>
				<option value="perShift" selected={byReport}>Most signatures per report</option>
			</select>
			<button type="submit" class="key next-key lp-sort-apply">Sort</button>
		</div>
	</form>

	{#if data.items.length === 0}
		<p class="quiet empty-words">No locations yet.</p>
	{:else if shownItems.length === 0}
		<p class="quiet empty-words" role="status">No location matches “{query.trim()}”.</p>
	{:else}
		<table class="lp-res-table">
			<thead>
				<tr>
					<th class="lp-col-rank" scope="col">Rank</th>
					<th class="lp-col-loc" scope="col">Location</th>
					<th class="lp-col-ward" scope="col">Ward, quadrant</th>
					<th class="lp-col-rep" scope="col">{byReport ? 'Signatures per report' : 'Reported'}</th>
					<th class="lp-col-per" scope="col">{byReport ? 'Reported' : 'Per report'}</th>
					<th class="lp-col-sh" scope="col">After-shift reports</th>
				</tr>
			</thead>
			<tbody>
				{#each shownItems as item (item.key)}
					{@const val = shownValue(item)}
					<tr class="lp-res-row" class:is-none={item.reported === 0}>
						<td class="lp-col-rank">
							{#if item.rank !== null}
								{item.rank}
							{:else}
								<span class="sr">Not ranked</span>
							{/if}
						</td>
						<td class="lp-col-loc">
							<a class="lp-res-link" href={item.href}>{item.name}</a>
						</td>
						<td class="lp-col-ward">{item.areaLabel ?? 'No ward set'}</td>
						<td class="lp-col-rep">
							{#if item.reported === 0}
								<span class="quiet">No report yet</span>
							{:else}
								<div class="lp-res-barcell">
									<span class="lp-bar-track" aria-hidden="true">
										<span class="lp-bar-fill" style="width: {((val / maxShown) * 100).toFixed(2)}%;"></span>
									</span>
									<span class="lp-bar-val">{val.toLocaleString('en-US')}</span>
								</div>
							{/if}
						</td>
						<td class="lp-col-per">
							{#if item.perShift !== null}
								<span class="lp-res-num">{(byReport ? item.reported : item.perShift).toLocaleString('en-US')}</span>
								<span class="lp-res-unit">{byReport ? ' reported' : ' per report'}</span>
							{/if}
						</td>
						<td class="lp-col-sh">
							{#if item.reportsCount > 0}
								<span class="lp-res-num">{item.reportsCount}</span>
								<span class="lp-res-unit">{item.reportsCount === 1 ? ' report' : ' reports'}</span>
							{:else}
								<span class="lp-res-num quiet">0</span>
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>

<style>
	.lp-results {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		font-variant-numeric: tabular-nums;
	}
	.lp-res-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	.lp-sort-field {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.lp-sort-lbl {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
	}
	.lp-sort-select {
		width: auto;
		min-width: 14rem;
	}
	:global(.new-look.has-js) .lp-sort-apply {
		display: none;
	}
	.empty-words {
		margin: 0;
	}

	.lp-res-table {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--fs-label);
	}
	.lp-res-table thead th {
		position: sticky;
		top: 0;
		z-index: 3;
		background: var(--section-100);
		border-bottom: 1px solid var(--border);
		padding: var(--space-2) var(--space-3) var(--space-2) 0;
		text-align: start;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
		white-space: nowrap;
	}
	.lp-res-table tbody td {
		padding: var(--space-2) var(--space-3) var(--space-2) 0;
		border-bottom: 1px solid var(--next-row);
		vertical-align: middle;
	}
	.lp-col-rank {
		width: 3.25rem;
		font-weight: 600;
		color: var(--text-muted);
	}
	.lp-col-loc {
		min-width: 10.5rem;
	}
	.lp-res-link {
		font-weight: 600;
	}
	.lp-col-ward {
		width: 7.5rem;
		white-space: nowrap;
		color: var(--text-muted);
	}
	.lp-col-rep {
		width: 34%;
		min-width: 11rem;
	}
	.lp-col-per,
	.lp-col-sh {
		text-align: end;
		white-space: nowrap;
	}
	.lp-res-table thead .lp-col-per,
	.lp-res-table thead .lp-col-sh {
		text-align: end;
	}
	.lp-res-barcell {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 3.25rem;
		align-items: center;
		gap: var(--space-2);
	}
	.lp-bar-track {
		display: block;
		height: var(--space-3);
		background: var(--section-150);
		border-radius: 3px;
		overflow: hidden;
	}
	.lp-bar-fill {
		display: block;
		height: 100%;
		background: var(--next-s3);
		border-radius: 3px;
	}
	.lp-bar-val {
		font-weight: 600;
		text-align: end;
	}
	.lp-res-unit {
		display: none;
	}
	.lp-res-row.is-none td {
		color: var(--text-muted);
	}
	.quiet {
		color: var(--text-muted);
	}

	@media (max-width: 759px) {
		.lp-sort-field {
			width: 100%;
			display: grid;
			gap: var(--space-1);
		}
		.lp-sort-select {
			width: 100%;
			min-width: 0;
		}
		.lp-res-table,
		.lp-res-table tbody {
			display: block;
			width: 100%;
		}
		.lp-res-table thead {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
		.lp-res-row {
			display: grid;
			grid-template-columns: 1.5rem minmax(0, 1fr) 5.5rem 5.25rem;
			grid-template-rows: auto auto;
			gap: var(--space-1) var(--space-2);
			padding: var(--space-2) 0;
			border-bottom: 1px solid var(--next-row);
			align-items: center;
		}
		.lp-res-table tbody td {
			padding: 0;
			border: 0;
		}
		.lp-col-rank {
			grid-column: 1;
			grid-row: 1;
			width: auto;
			min-width: 1.5rem;
		}
		.lp-col-loc {
			grid-column: 2 / 4;
			grid-row: 1;
			min-width: 0;
		}
		.lp-col-ward {
			grid-column: 4;
			grid-row: 1;
			width: auto;
			text-align: end;
		}
		.lp-col-rep {
			grid-column: 1 / 3;
			grid-row: 2;
			width: auto;
			min-width: 0;
		}
		.lp-col-per {
			grid-column: 3;
			grid-row: 2;
			color: var(--text-muted);
			text-align: end;
		}
		.lp-col-sh {
			grid-column: 4;
			grid-row: 2;
			color: var(--text-muted);
			text-align: end;
		}
		.lp-res-unit {
			display: inline;
		}
	}
</style>
