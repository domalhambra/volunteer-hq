<script lang="ts">
	/**
	 * Signatures From Each Shift (`#sigs-records`): every reported or counted
	 * shift, filterable by search, status, and ward (works both without JS via
	 * GET form and live with JS). Shows volunteer, shift, location, reported,
	 * counted, and who recorded each number. Reached directly via "See the List"
	 * on Today's Checklist (`/next/signatures?list=reported|counted`).
	 */
	import { untrack } from 'svelte';
	import type { RecordFilterId, ShiftRecordRow, ShiftRecordsData } from './types';
	import MoreRows from '../today/MoreRows.svelte';

	const RECORDS_FIRST = 10;

	const FILTER_OPTIONS: readonly { id: RecordFilterId; label: string }[] = [
		{ id: 'reported', label: 'Every Report' },
		{ id: 'counted', label: 'Counted' },
		{ id: 'uncounted', label: 'Not Counted Yet' },
		{ id: 'lower', label: 'Counted Lower Than Reported' }
	];

	let {
		records,
		initialFilter = 'reported',
		initialWard = '',
		initialQuery = '',
		askedColumn = null
	}: {
		records: ShiftRecordsData;
		initialFilter?: RecordFilterId;
		initialWard?: string;
		initialQuery?: string;
		askedColumn?: 'reported' | 'counted' | null;
	} = $props();

	let filter = $state<RecordFilterId>(untrack(() => initialFilter));
	let ward = $state(untrack(() => initialWard));
	let query = $state(untrack(() => initialQuery));

	$effect(() => {
		filter = initialFilter;
		ward = initialWard;
		query = initialQuery;
	});

	function matchesFilter(row: ShiftRecordRow, active: RecordFilterId): boolean {
		if (active === 'counted') return row.isCounted;
		if (active === 'uncounted') return !row.isCounted && !row.earlierNote;
		if (active === 'lower') {
			return row.counted !== null && row.reported !== null && row.counted < row.reported;
		}
		return true;
	}

	const filtered = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return records.rows.filter((r) => {
			if (!matchesFilter(r, filter)) return false;
			if (ward && !r.wards.includes(ward)) return false;
			if (q && !r.who.name.toLowerCase().includes(q) && !r.placeName.toLowerCase().includes(q)) {
				return false;
			}
			return true;
		});
	});

	const long = $derived(filtered.length > RECORDS_FIRST + 2);
	const firstRows = $derived(long ? filtered.slice(0, RECORDS_FIRST) : filtered);
	const moreRows = $derived(long ? filtered.slice(RECORDS_FIRST) : []);

	/** Sums reported and deduplicated counted across a list of rows (shared stacks counted once). */
	function sumRows(list: readonly ShiftRecordRow[]): { reported: number; counted: number } {
		let reported = 0;
		let counted = 0;
		const seenStacks = new Set<string>();
		for (const r of list) {
			if (r.reported !== null) reported += r.reported;
			if (r.countedStackKey && r.countedStackTotal !== null && !seenStacks.has(r.countedStackKey)) {
				seenStacks.add(r.countedStackKey);
				counted += r.countedStackTotal;
			}
		}
		return { reported, counted };
	}

	const isFullUnfiltered = $derived(
		!ward && !query.trim() && (filter === 'reported' || filter === 'counted')
	);
	const filteredSums = $derived(sumRows(filtered));
	const footerTotals = $derived(
		isFullUnfiltered
			? {
					reported:
						filter === 'reported'
							? records.totalReported
							: filteredSums.reported + (records.other?.reported ?? 0),
					counted: records.totalCounted
				}
			: filteredSums
	);

	const highlightCol = $derived(
		askedColumn ?? (filter === 'counted' ? 'counted' : filter === 'reported' ? 'reported' : null)
	);

	const num = (n: number) => Math.round(n).toLocaleString('en-US');

	function whoLabel(by: string | null): string | null {
		if (!by) return null;
		if (by === 'From the spreadsheet' || by === 'Workbook') return 'From the spreadsheet';
		return `Recorded by ${by}`;
	}

	function countedMeta(r: ShiftRecordRow): string | null {
		const parts: string[] = [];
		if (r.fewer > 0) parts.push(`${num(r.fewer)} fewer`);
		if (r.sharedStackNote) parts.push(r.sharedStackNote);
		const who = whoLabel(r.countedBy);
		if (who) parts.push(who);
		return parts.length > 0 ? parts.join(' · ') : null;
	}
</script>

<section id="sigs-records" class="sigs-records" aria-labelledby="sigs-records-head">
	<div class="sec-head-line">
		<h2 id="sigs-records-head" tabindex="-1">Signatures From Each Shift</h2>
		<a class="compare-link" href="/next/schedule">View Schedule</a>
	</div>

	<form class="record-filters" method="get" action="/next/signatures#sigs-records">
		<label class="sr" for="record-find">Find a volunteer or location</label>
		<input
			id="record-find"
			class="record-search"
			type="search"
			name="q"
			placeholder="Find a volunteer or location"
			bind:value={query}
		/>

		<label class="sr" for="record-filter">Filter shifts</label>
		<select id="record-filter" name="filter" bind:value={filter}>
			{#each FILTER_OPTIONS as opt (opt.id)}
				<option value={opt.id}>{opt.label}</option>
			{/each}
		</select>

		{#if records.wards.length > 0}
			<label class="sr" for="record-ward">Filter by ward</label>
			<select id="record-ward" name="ward" bind:value={ward}>
				<option value="">Every Ward</option>
				{#each records.wards as w (w)}
					<option value={w}>Ward {w}</option>
				{/each}
			</select>
		{/if}

		<noscript><button class="key next-key" type="submit">Show</button></noscript>
	</form>

	{#if records.rows.length === 0}
		<p class="sigs-empty">No signatures have been reported or counted from a shift yet.</p>
	{:else if filtered.length === 0}
		<p class="sigs-empty">No shift matches the selected filter.</p>
	{:else}
		<table class="sigs-table records-table">
			<thead>
				<tr>
					<th scope="col">Shift</th>
					<th scope="col">Volunteer</th>
					<th scope="col">Location</th>
					<th scope="col" class="r" class:is-asked={highlightCol === 'reported'}>Reported</th>
					<th scope="col" class="r" class:is-asked={highlightCol === 'counted'}>Counted</th>
				</tr>
			</thead>
			<tbody>
				{#each firstRows as r (r.bookingKey)}
					<tr>
						<th scope="row">{r.shiftWhen}</th>
						<td><a class="who-link" href={r.who.href}>{r.who.name}</a></td>
						<td>{r.placeName}</td>
						<td
							class="r"
							class:is-asked={highlightCol === 'reported'}
							class:quiet={r.reported === null}
							data-label="Reported"
						>
							{#if r.reported !== null}
								{@const repWho = whoLabel(r.reportedBy)}
								<span class="cell-num">{num(r.reported)}</span>
								{#if repWho}
									<span class="rec-meta">{repWho}</span>
								{/if}
							{:else}
								Not reported
							{/if}
						</td>
						<td
							class="r"
							class:is-asked={highlightCol === 'counted'}
							class:quiet={!r.isCounted}
							data-label="Counted"
						>
							{#if r.counted !== null}
								{@const meta = countedMeta(r)}
								<span class="cell-num">{num(r.counted)}</span>
								{#if meta}
									<span class="rec-meta">{meta}</span>
								{/if}
							{:else if r.sharedStackNote}
								<span class="rec-meta">{r.sharedStackNote}</span>
							{:else if r.earlierNote}
								<span class="rec-meta">{r.earlierNote}</span>
							{:else}
								Not yet
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
			<tfoot>
				{#if isFullUnfiltered && records.other}
					<tr>
						<th scope="row" colspan="3">{records.other.label}</th>
						<td class="r" data-label="Reported">{num(records.other.reported)}</td>
						<td class="r" data-label="Counted">{num(records.other.counted)}</td>
					</tr>
				{/if}
				<tr class="is-total">
					<th scope="row" colspan="3">
						{#if !isFullUnfiltered}
							Total of {filtered.length} {filtered.length === 1 ? 'Shift' : 'Shifts'} Listed
						{:else if filter === 'counted'}
							Total of Counted Shifts
						{:else}
							Total
						{/if}
					</th>
					<td class="r" data-label="Reported">{num(footerTotals.reported)}</td>
					<td class="r" data-label="Counted">{num(footerTotals.counted)}</td>
				</tr>
			</tfoot>
		</table>

		{#if moreRows.length > 0}
			<MoreRows count={moreRows.length} noun="Shifts">
				<table class="sigs-table records-table more-table">
					<tbody>
						{#each moreRows as r (r.bookingKey)}
							<tr>
								<th scope="row">{r.shiftWhen}</th>
								<td><a class="who-link" href={r.who.href}>{r.who.name}</a></td>
								<td>{r.placeName}</td>
								<td
									class="r"
									class:is-asked={highlightCol === 'reported'}
									class:quiet={r.reported === null}
									data-label="Reported"
								>
									{#if r.reported !== null}
										{@const repWho = whoLabel(r.reportedBy)}
										<span class="cell-num">{num(r.reported)}</span>
										{#if repWho}
											<span class="rec-meta">{repWho}</span>
										{/if}
									{:else}
										Not reported
									{/if}
								</td>
								<td
									class="r"
									class:is-asked={highlightCol === 'counted'}
									class:quiet={!r.isCounted}
									data-label="Counted"
								>
									{#if r.counted !== null}
										{@const meta = countedMeta(r)}
										<span class="cell-num">{num(r.counted)}</span>
										{#if meta}
											<span class="rec-meta">{meta}</span>
										{/if}
									{:else if r.sharedStackNote}
										<span class="rec-meta">{r.sharedStackNote}</span>
									{:else if r.earlierNote}
										<span class="rec-meta">{r.earlierNote}</span>
									{:else}
										Not yet
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</MoreRows>
		{/if}
	{/if}
</section>

<style>
	.sigs-records {
		margin-top: var(--space-6);
		font-variant-numeric: tabular-nums;
	}
	.sec-head-line {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: flex-start;
		gap: var(--space-1) var(--space-4);
		padding-bottom: var(--space-2);
		border-bottom: 1px solid var(--border);
	}
	.sec-head-line h2 {
		margin: 0;
		font-size: var(--fs-h2);
		color: var(--text-strong);
	}
	.compare-link {
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.record-filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		margin-top: var(--space-3);
		margin-bottom: var(--space-3);
	}
	.record-search {
		flex: 1 1 14em;
		max-width: 22em;
	}
	.sigs-empty {
		padding: var(--space-3) 0;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.sigs-table {
		width: 100%;
		border-collapse: collapse;
	}
	.more-table {
		margin-top: 0;
	}
	.sigs-table th,
	.sigs-table td {
		text-align: start;
		vertical-align: baseline;
		padding: var(--space-2) var(--space-3) var(--space-2) 0;
		border-bottom: 1px solid var(--next-row);
	}
	.sigs-table thead th {
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
	}
	.sigs-table tbody th {
		font-weight: 600;
	}
	.sigs-table .r {
		text-align: end;
		padding-inline: var(--space-3);
		white-space: nowrap;
	}
	.sigs-table .r:last-child {
		padding-inline-end: 0;
	}
	.records-table .is-asked {
		background: var(--surface);
		font-weight: 600;
	}
	.records-table tfoot th {
		font-weight: 400;
		color: var(--text-muted);
	}
	.records-table tfoot .is-total th,
	.records-table tfoot .is-total td {
		font-weight: 600;
		color: var(--text-strong);
		border-top: 2px solid var(--text-strong);
		border-bottom: 0;
	}
	.cell-num {
		display: inline;
	}
	.rec-meta {
		display: block;
		font-size: var(--fs-label);
		font-weight: 400;
		line-height: 1.25;
		color: var(--text-muted);
		white-space: nowrap;
	}
	.who-link {
		font-weight: 600;
		white-space: nowrap;
	}

	@media (max-width: 699px) {
		.records-table thead {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
		.records-table tr {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			padding: var(--space-2) 0;
			border-bottom: 1px solid var(--next-row);
		}
		.records-table th,
		.records-table td {
			border: 0;
			padding: 0;
		}
		.records-table tbody th,
		.records-table tbody td:not(.r),
		.records-table tfoot th {
			grid-column: 1 / -1;
		}
		.records-table .r {
			padding-top: var(--space-2);
			padding-inline: 0;
			text-align: start;
			white-space: normal;
		}
		.rec-meta {
			white-space: normal;
		}
		.records-table .r::before {
			content: attr(data-label);
			display: block;
			font-size: var(--fs-label);
			font-weight: 400;
			color: var(--text-muted);
		}
		.records-table tfoot .is-total th,
		.records-table tfoot .is-total td {
			border-top: 0;
		}
	}
</style>
