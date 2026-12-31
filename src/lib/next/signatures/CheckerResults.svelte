<script lang="ts">
	/**
	 * Results From the Signature Checker (`#sigs-checks`): campaign-wide
	 * verification results listed by day with no volunteer names, plus
	 * Enter Result when counted signatures still have no result.
	 */
	import type { Choices } from '../saves';
	import type { CheckerResultsData } from './types';
	import { settle } from '../settle';
	import MoreRows from '../today/MoreRows.svelte';
	import CheckResultForm from '../forms/CheckResultForm.svelte';

	const RESULTS_FIRST = 10;

	let {
		checker,
		canChange,
		choices,
		highlightVerified = false
	}: {
		checker: CheckerResultsData;
		canChange: boolean;
		choices: Choices;
		highlightVerified?: boolean;
	} = $props();

	let enterDetailsEl = $state<HTMLDetailsElement | null>(null);

	const long = $derived(checker.rows.length > RESULTS_FIRST + 2);
	const firstRows = $derived(long ? checker.rows.slice(0, RESULTS_FIRST) : checker.rows);
	const moreRows = $derived(long ? checker.rows.slice(RESULTS_FIRST) : []);
	const num = (n: number) => Math.round(n).toLocaleString('en-US');
</script>

<section id="sigs-checks" class="sigs-checks" aria-labelledby="sigs-checks-head">
	<div class="sec-head-line">
		<h2 id="sigs-checks-head" tabindex="-1">Results From the Signature Checker</h2>
		<p>{checker.why}</p>
	</div>

	<div class="check-left">
		<p>{checker.uncheckedWords}</p>
		{#if canChange && checker.unchecked > 0}
			<details class="check-open" bind:this={enterDetailsEl} use:settle>
				<summary class="key next-key enter-btn">
					<span class="when-closed">Enter Result</span>
					<span class="when-open">Close</span>
					<span class="chev" aria-hidden="true"></span>
				</summary>
				<div class="check-card">
					<CheckResultForm
						form={{ kind: 'checkResult', waiting: checker.unchecked }}
						{choices}
						onsaved={() => {
							if (enterDetailsEl) enterDetailsEl.open = false;
						}}
					/>
				</div>
			</details>
		{/if}
	</div>

	{#if checker.rows.length === 0 && !checker.other}
		<p class="empty-note">No signature checker results have been entered yet.</p>
	{:else}
		<table class="sigs-table checks-table">
			<thead>
				<tr>
					<th scope="col">Result Date</th>
					<th scope="col" class="r">Checked</th>
					<th scope="col" class="r" class:is-asked={highlightVerified}>Verified</th>
					<th scope="col" class="r">Not Valid</th>
				</tr>
			</thead>
			<tbody>
				{#each firstRows as row (row.id)}
					<tr>
						<th scope="row">
							<span class="day-label">{row.dayWords}</span>
							<span class="rec-meta">Recorded by {row.recordedBy}</span>
						</th>
						<td class="r" data-label="Checked">{num(row.checked)}</td>
						<td class="r" class:is-asked={highlightVerified} data-label="Verified">{num(row.verified)}</td>
						<td class="r" data-label="Not Valid">{num(row.notValid)}</td>
					</tr>
				{/each}
			</tbody>
			<tfoot>
				{#if checker.other}
					<tr>
						<th scope="row">{checker.other.label}</th>
						<td class="r" data-label="Checked">{num(checker.other.checked)}</td>
						<td class="r" class:is-asked={highlightVerified} data-label="Verified">{num(checker.other.verified)}</td>
						<td class="r" data-label="Not Valid">{num(checker.other.notValid)}</td>
					</tr>
				{/if}
				<tr class="is-total">
					<th scope="row">Total</th>
					<td class="r" data-label="Checked">{num(checker.totals.checked)}</td>
					<td class="r" class:is-asked={highlightVerified} data-label="Verified">{num(checker.totals.verified)}</td>
					<td class="r" data-label="Not Valid">{num(checker.totals.notValid)}</td>
				</tr>
			</tfoot>
		</table>

		{#if moreRows.length > 0}
			<MoreRows count={moreRows.length} noun="Results">
				<table class="sigs-table checks-table more-table">
					<tbody>
						{#each moreRows as row (row.id)}
							<tr>
								<th scope="row">
									<span class="day-label">{row.dayWords}</span>
									<span class="rec-meta">Recorded by {row.recordedBy}</span>
								</th>
								<td class="r" data-label="Checked">{num(row.checked)}</td>
								<td class="r" class:is-asked={highlightVerified} data-label="Verified">{num(row.verified)}</td>
								<td class="r" data-label="Not Valid">{num(row.notValid)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</MoreRows>
		{/if}
	{/if}
</section>

<style>
	.sigs-checks {
		margin-top: var(--space-6);
		font-variant-numeric: tabular-nums;
	}
	.sec-head-line {
		padding-bottom: var(--space-2);
		border-bottom: 1px solid var(--border);
	}
	.sec-head-line h2 {
		margin: 0;
		font-size: var(--fs-h2);
		color: var(--text-strong);
	}
	.sec-head-line p {
		margin-top: var(--space-1);
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.check-left {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
		margin-top: var(--space-3);
		margin-bottom: var(--space-2);
	}
	.check-open > summary.enter-btn {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		list-style: none;
		width: fit-content;
	}
	.check-open > summary.enter-btn::-webkit-details-marker,
	.check-open > summary.enter-btn::after {
		display: none;
		content: none;
	}
	.check-open:not([open]) .when-open {
		display: none;
	}
	.check-open[open] .when-closed {
		display: none;
	}
	.chev {
		display: inline-block;
		border: 4px solid transparent;
		border-top: 5px solid currentColor;
		border-bottom: 0;
	}
	.check-open[open] .chev {
		transform: rotate(180deg);
	}
	.check-card {
		margin-top: var(--space-3);
		padding: var(--space-4);
		background: var(--surface);
		border: 2px solid var(--text-strong);
		border-radius: var(--radius);
		max-width: 36em;
	}
	.empty-note {
		margin-top: var(--space-3);
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.sigs-table {
		width: 100%;
		max-width: 46em;
		border-collapse: collapse;
		margin-top: var(--space-2);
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
	.sigs-table .is-asked {
		background: var(--surface);
		font-weight: 600;
	}
	.sigs-table tfoot th {
		font-weight: 400;
		color: var(--text-muted);
	}
	.sigs-table tfoot .is-total th,
	.sigs-table tfoot .is-total td {
		font-weight: 600;
		color: var(--text-strong);
		border-top: 2px solid var(--text-strong);
		border-bottom: 0;
	}
	.day-label {
		display: block;
	}
	.rec-meta {
		display: block;
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
	}

	@media (max-width: 699px) {
		.checks-table thead {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
		.checks-table tr {
			display: grid;
			grid-template-columns: repeat(3, minmax(0, 1fr));
			padding: var(--space-2) 0;
			border-bottom: 1px solid var(--next-row);
		}
		.checks-table th,
		.checks-table td {
			border: 0;
			padding: 0;
		}
		.checks-table tbody th,
		.checks-table tfoot th {
			grid-column: 1 / -1;
		}
		.checks-table .r {
			padding-top: var(--space-2);
			padding-inline: 0;
			text-align: start;
			white-space: normal;
		}
		.checks-table .r::before {
			content: attr(data-label);
			display: block;
			font-size: var(--fs-label);
			font-weight: 400;
			color: var(--text-muted);
		}
		.checks-table tfoot .is-total th,
		.checks-table tfoot .is-total td {
			border-top: 0;
		}
	}
</style>
