<script lang="ts">
	/**
	 * Opens directly under the bar when a piece is pressed (`#sigs-behind`).
	 * Lists the volunteers behind missing / toCount / toPickUp (with carrier
	 * breakdown for missing), or the campaign-wide signature checker results
	 * (by day, no names) behind verified / notValid, or the unchecked summary
	 * and Enter Result form behind toCheck.
	 */
	import { onDestroy, onMount } from 'svelte';
	import type { Choices } from '../saves';
	import type {
		BehindPieceData,
		CheckerResultsData,
		SignatureBarPiece
	} from './types';
	import { settle, settlePanel } from '../motion';
	import MoreRows from '../today/MoreRows.svelte';
	import TaskDetail from '../today/TaskDetail.svelte';
	import CheckResultForm from '../forms/CheckResultForm.svelte';

	const SHOW_FIRST = 8;

	let {
		piece,
		behind,
		checker,
		canChange,
		choices,
		onClose
	}: {
		piece: SignatureBarPiece;
		behind: BehindPieceData | null;
		checker: CheckerResultsData;
		canChange: boolean;
		choices: Choices;
		onClose: () => void;
	} = $props();

	let sectionEl = $state<HTMLElement | null>(null);
	let stopSettle: (() => void) | null = null;
	let enterDetailsEl = $state<HTMLDetailsElement | null>(null);

	onMount(() => {
		if (!sectionEl) return;
		const trigger = document.querySelector<HTMLElement>(
			`[data-bar-id="sigs-where"] .bar-label-btn[data-bar-piece="${CSS.escape(piece.key)}"]`
		);
		stopSettle = settlePanel(sectionEl, trigger);
	});

	onDestroy(() => {
		stopSettle?.();
		stopSettle = null;
	});

	const rows = $derived(behind?.rows ?? []);
	const firstRows = $derived(rows.length > SHOW_FIRST + 1 ? rows.slice(0, SHOW_FIRST) : rows);
	const moreRows = $derived(rows.length > SHOW_FIRST + 1 ? rows.slice(SHOW_FIRST) : []);
	const isMissing = $derived(piece.key === 'missing');
	const num = (n: number) => Math.round(n).toLocaleString('en-US');

	function handleClose(e: MouseEvent) {
		e.preventDefault();
		onClose();
	}
</script>

<section id="sigs-behind" class="sigs-behind" aria-labelledby="sigs-behind-head" bind:this={sectionEl}>
	<div class="behind-head">
		<h2 id="sigs-behind-head">{num(piece.n)} {piece.heading}</h2>
		<p class="behind-why">{piece.why}</p>
		<a class="key next-key close-btn" href="/next/signatures" onclick={handleClose}>Close</a>
	</div>

	{#if piece.kind === 'unchecked'}
		<div class="check-left">
			<p>
				The signature checker looks at all the sheets together, so nobody can say which volunteer collected the {num(piece.n)} {piece.n === 1 ? 'signature' : 'signatures'} without a result.
			</p>
			{#if canChange && checker.unchecked > 0}
				<details class="inline-check" bind:this={enterDetailsEl} use:settle>
					<summary class="key next-key">
						<span class="when-closed">Enter Result</span>
						<span class="when-open">Close</span>
					</summary>
					<div class="inline-check-card">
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
	{:else if piece.kind === 'checker'}
		<p class="check-why">{checker.why}</p>
		{#if checker.rows.length > 0 || checker.other}
			<table class="sigs-table behind-checks">
				<thead>
					<tr>
						<th scope="col">Result Date</th>
						<th scope="col" class="r">Checked</th>
						<th scope="col" class="r" class:is-asked={piece.key === 'verified'}>Verified</th>
						<th scope="col" class="r" class:is-asked={piece.key === 'notValid'}>Not Valid</th>
					</tr>
				</thead>
				<tbody>
					{#each checker.rows as row (row.id)}
						<tr>
							<th scope="row">
								<span class="row-day">{row.dayWords}</span>
								<span class="row-meta">Recorded by {row.recordedBy}</span>
							</th>
							<td class="r" data-label="Checked">{num(row.checked)}</td>
							<td class="r" class:is-asked={piece.key === 'verified'} data-label="Verified">{num(row.verified)}</td>
							<td class="r" class:is-asked={piece.key === 'notValid'} data-label="Not Valid">{num(row.notValid)}</td>
						</tr>
					{/each}
				</tbody>
				<tfoot>
					{#if checker.other}
						<tr>
							<th scope="row">{checker.other.label}</th>
							<td class="r" data-label="Checked">{num(checker.other.checked)}</td>
							<td class="r" class:is-asked={piece.key === 'verified'} data-label="Verified">{num(checker.other.verified)}</td>
							<td class="r" class:is-asked={piece.key === 'notValid'} data-label="Not Valid">{num(checker.other.notValid)}</td>
						</tr>
					{/if}
					<tr class="is-total">
						<th scope="row">Total</th>
						<td class="r" data-label="Checked">{num(checker.totals.checked)}</td>
						<td class="r" class:is-asked={piece.key === 'verified'} data-label="Verified">{num(checker.totals.verified)}</td>
						<td class="r" class:is-asked={piece.key === 'notValid'} data-label="Not Valid">{num(checker.totals.notValid)}</td>
					</tr>
				</tfoot>
			</table>
		{:else}
			<p class="quiet">No signature checker results have been entered yet.</p>
		{/if}
	{:else}
		{#if behind?.byCarrierNote}
			<p class="sigs-by">{behind.byCarrierNote}</p>
		{/if}

		{#if firstRows.length > 0}
			<table class="sigs-table behind-table">
				<thead>
					<tr>
						<th scope="col">Volunteer</th>
						<th scope="col">Shift</th>
						<th scope="col">Who Has or Brought Completed Sheets</th>
						{#if isMissing}
							<th scope="col" class="r">Reported</th>
							<th scope="col" class="r">Counted</th>
							<th scope="col" class="r">Missing</th>
						{:else}
							<th scope="col" class="r">Signatures</th>
						{/if}
					</tr>
				</thead>
				<tbody>
					{#each firstRows as r (r.id)}
						<tr>
							<th scope="row">
								{#if r.task}
									<details class="who-task" use:settle>
										<summary class="who-summary">{r.who.name} <span class="who-chev" aria-hidden="true"></span></summary>
										<div class="who-task-body">
											<TaskDetail task={r.task} showWhoLink />
										</div>
									</details>
								{:else}
									<a class="who-link" href={r.who.href}>{r.who.name}</a>
								{/if}
							</th>
							<td>{r.shift}</td>
							<td>{r.way}</td>
							{#if isMissing}
								<td class="r" data-label="Reported">{r.reported !== null ? num(r.reported) : 'Not reported'}</td>
								<td class="r" data-label="Counted">{r.counted !== null ? num(r.counted) : 'Not counted'}</td>
								<td class="r" data-label="Missing"><b>{num(r.n)}</b></td>
							{:else}
								<td class="r" data-label="Signatures"><b>{num(r.n)}</b></td>
							{/if}
						</tr>
					{/each}
				</tbody>
			</table>

			{#if moreRows.length > 0}
				<MoreRows count={moreRows.length} noun="Volunteers">
					<table class="sigs-table behind-table more-table">
						<tbody>
							{#each moreRows as r (r.id)}
								<tr>
									<th scope="row">
										{#if r.task}
											<details class="who-task" use:settle>
												<summary class="who-summary">{r.who.name} <span class="who-chev" aria-hidden="true"></span></summary>
												<div class="who-task-body">
													<TaskDetail task={r.task} showWhoLink />
												</div>
											</details>
										{:else}
											<a class="who-link" href={r.who.href}>{r.who.name}</a>
										{/if}
									</th>
									<td>{r.shift}</td>
									<td>{r.way}</td>
									{#if isMissing}
										<td class="r" data-label="Reported">{r.reported !== null ? num(r.reported) : 'Not reported'}</td>
										<td class="r" data-label="Counted">{r.counted !== null ? num(r.counted) : 'Not counted'}</td>
										<td class="r" data-label="Missing"><b>{num(r.n)}</b></td>
									{:else}
										<td class="r" data-label="Signatures"><b>{num(r.n)}</b></td>
									{/if}
								</tr>
							{/each}
						</tbody>
					</table>
				</MoreRows>
			{/if}
		{/if}

		{#if behind && behind.before > 0}
			<p class="quiet before-note">
				{#if rows.length > 0}
					{num(behind.before)} more {behind.before === 1 ? 'signature comes' : 'signatures come'} from other campaign records with no volunteer names.
				{:else}
					All {num(behind.before)} {behind.before === 1 ? 'signature comes' : 'signatures come'} from other campaign records with no volunteer names.
				{/if}
			</p>
		{/if}
	{/if}
</section>

<style>
	.sigs-behind {
		margin-top: var(--space-4);
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.behind-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
		padding-bottom: var(--space-2);
		border-bottom: 1px solid var(--border);
	}
	.behind-head h2 {
		margin: 0;
		font-size: var(--fs-h2);
		color: var(--text-strong);
	}
	.behind-why {
		flex: 1 1 16em;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.close-btn {
		white-space: nowrap;
	}
	.check-left {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-3) var(--space-4);
		margin-top: var(--space-3);
	}
	.check-left > p {
		flex: 1 1 20em;
		max-width: 44em;
	}
	.inline-check > summary {
		list-style: none;
		width: fit-content;
	}
	.inline-check > summary::-webkit-details-marker,
	.inline-check > summary::after {
		display: none;
		content: none;
	}
	.inline-check:not([open]) .when-open {
		display: none;
	}
	.inline-check[open] .when-closed {
		display: none;
	}
	.inline-check-card {
		margin-top: var(--space-3);
		padding: var(--space-4);
		background: var(--section-100);
		border: 2px solid var(--text-strong);
		border-radius: var(--radius);
	}
	.check-why {
		margin-top: var(--space-3);
		max-width: 46em;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.sigs-by {
		margin-top: var(--space-3);
		font-weight: 600;
		color: var(--text-strong);
	}
	.before-note {
		margin-top: var(--space-3);
		font-size: var(--fs-label);
	}
	.sigs-table {
		width: 100%;
		border-collapse: collapse;
		margin-top: var(--space-2);
		font-variant-numeric: tabular-nums;
	}
	.behind-checks {
		max-width: 44em;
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
		padding-inline-end: 0;
		padding-inline-start: var(--space-3);
		white-space: nowrap;
	}
	.sigs-table .is-asked {
		background: var(--section-100);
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
	.row-day {
		display: block;
	}
	.row-meta {
		display: block;
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
	}
	.who-link {
		font-weight: 600;
		white-space: nowrap;
	}
	details.who-task > summary.who-summary {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		width: fit-content;
		min-height: 0;
		padding: 0;
		list-style: none;
		background: transparent;
		background-image: none;
		border: 0;
		border-radius: 0;
		box-shadow: none;
		font-weight: 600;
		color: var(--text-strong);
		white-space: nowrap;
		text-decoration: underline 1px;
		text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
		text-underline-offset: 0.22em;
	}
	details.who-task > summary.who-summary:hover,
	details.who-task > summary.who-summary:active,
	details.who-task[open] > summary.who-summary {
		background: transparent;
		background-image: none;
		box-shadow: none;
		text-decoration-color: currentColor;
	}
	details.who-task > summary.who-summary::-webkit-details-marker,
	details.who-task > summary.who-summary::after {
		display: none;
		content: none;
	}
	.who-chev {
		display: inline-block;
		border: 4px solid transparent;
		border-top: 5px solid currentColor;
		border-bottom: 0;
	}
	.who-task[open] .who-chev {
		transform: rotate(180deg);
	}
	.who-task-body {
		margin-top: var(--space-2);
		padding: var(--space-3);
		background: var(--section-100);
		border: 2px solid var(--text-strong);
		border-radius: var(--radius);
		font-weight: 400;
		white-space: normal;
	}

	@media (max-width: 720px) {
		.behind-table,
		.behind-table tbody {
			display: block;
			width: 100%;
		}
		.behind-table thead {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
		.behind-table tr {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-4);
			padding: var(--space-2) 0;
			border-bottom: 1px solid var(--next-row);
		}
		.behind-table tbody th,
		.behind-table td {
			flex: 1 1 100%;
			min-width: 0;
			max-width: 100%;
			padding: 0;
			border: 0;
			text-align: start;
		}
		.behind-table td.r {
			flex: 0 0 auto;
			padding: 0;
			text-align: start;
		}
		.behind-table td.r::before {
			content: attr(data-label) ' ';
			font-size: var(--fs-label);
			color: var(--text-muted);
		}
	}
</style>
