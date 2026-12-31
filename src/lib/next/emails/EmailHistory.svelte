<script lang="ts">
	/**
	 * Email History table: one row per recorded email and volunteer from People
	 * `Email Status` and Shifts `Emails sent`. Works both with JavaScript (live
	 * filtering and sorting) and without JavaScript (plain GET form).
	 */
	import type { EmailHistoryData, EmailHistoryRow } from './types';

	let { data }: { data: EmailHistoryData } = $props();

	const FIRST = 50;
	type SortCol = 'name' | 'email' | 'about' | 'record' | 'source';

	// svelte-ignore state_referenced_locally
	let emailFilter = $state(data.initialEmail);
	// svelte-ignore state_referenced_locally
	let query = $state(data.initialQuery);
	let sortBy = $state<SortCol>('about');
	let sortDesc = $state(true);
	let showAll = $state(false);

	$effect(() => {
		emailFilter = data.initialEmail;
		query = data.initialQuery;
	});

	const filtered = $derived.by(() => {
		const q = query.trim().toLowerCase();
		const list = data.rows.filter((r) => {
			if (emailFilter && r.emailKey !== emailFilter) return false;
			if (q) {
				const inName = r.personName.toLowerCase().includes(q);
				const inEmail = (r.personEmail ?? '').toLowerCase().includes(q);
				const inAbout = r.about.toLowerCase().includes(q);
				if (!inName && !inEmail && !inAbout) return false;
			}
			return true;
		});
		const flip = sortDesc ? -1 : 1;
		return [...list].sort((a, b) => {
			if (sortBy === 'about') {
				const blank = (a.sortDate ? 0 : 1) - (b.sortDate ? 0 : 1);
				if (blank !== 0) return blank;
				return flip * (a.sortDate.localeCompare(b.sortDate) || a.about.localeCompare(b.about)) || a.personName.localeCompare(b.personName);
			}
			let cmp = 0;
			if (sortBy === 'name') cmp = a.personName.localeCompare(b.personName);
			else if (sortBy === 'email') cmp = a.emailName.localeCompare(b.emailName);
			else if (sortBy === 'record') cmp = a.record.localeCompare(b.record);
			else if (sortBy === 'source') cmp = a.source.localeCompare(b.source);
			return flip * cmp || b.sortDate.localeCompare(a.sortDate) || a.personName.localeCompare(b.personName);
		});
	});

	const hasFilters = $derived(Boolean(emailFilter || query.trim()));
	const shown = $derived<EmailHistoryRow[]>(
		showAll || filtered.length <= FIRST + 3 ? filtered : filtered.slice(0, FIRST)
	);

	function toggleSort(col: SortCol) {
		if (sortBy === col) sortDesc = !sortDesc;
		else {
			sortBy = col;
			sortDesc = false;
		}
	}

	function clearFilters() {
		emailFilter = '';
		query = '';
		showAll = false;
	}

	function markOf(tone: EmailHistoryRow['tone']): string {
		if (tone === 'error') return '×';
		if (tone === 'draft') return '•';
		return '✓';
	}
</script>

<p class="role-help">
	<span class="role-help-mark" aria-hidden="true">?</span>
	<span>
		Records come from Email Status on People and Emails sent on Shifts. The date, time, and words of a sent email are not on record.
	</span>
</p>

{#if data.total === 0}
	<p class="muted-note">No sent emails are on record in People Email Status or Shifts Emails sent yet.</p>
{:else}
	<form class="sent-tools" method="GET" action="/next/emails/history">
		<div class="tool-group" class:is-on={Boolean(emailFilter)}>
			<label for="sent-email">Email</label>
			<select id="sent-email" name="email" bind:value={emailFilter}>
				<option value="">Every Email</option>
				{#each data.emailOptions as opt (opt.key)}
					<option value={opt.key}>{opt.name}</option>
				{/each}
			</select>
		</div>

		<div class="tool-group" class:is-on={Boolean(query.trim())}>
			<label for="sent-find">Find a Volunteer</label>
			<input
				id="sent-find"
				name="q"
				type="search"
				placeholder="Name or email address"
				bind:value={query}
			/>
		</div>

		<button type="submit" class="key next-key nojs-submit">Apply Filters</button>

		<p class="role-count" aria-live="polite">
			{#if hasFilters}
				Showing {shown.length} of {filtered.length} matching {filtered.length === 1 ? 'email' : 'emails'}, out of {data.total}
			{:else}
				Showing {shown.length} of {data.total} {data.total === 1 ? 'email' : 'emails'}
			{/if}
		</p>

		{#if hasFilters}
			<a
				class="next-link"
				href="/next/emails/history"
				onclick={(e) => {
					e.preventDefault();
					clearFilters();
				}}
			>
				Clear Filters
			</a>
		{/if}
	</form>

	<table class="sent-table">
		<caption class="sr">Recorded emails from People Email Status and Shifts Emails sent</caption>
		<thead>
			<tr>
				{#each [
					['name', 'Volunteer'],
					['email', 'Email'],
					['about', 'Shift'],
					['record', 'Record'],
					['source', 'Tab']
				] as [col, label] (col)}
					{@const active = sortBy === col}
					<th
						scope="col"
						class="sent-{col}"
						class:is-down={active && sortDesc}
						class:is-up={active && !sortDesc}
						aria-sort={active ? (sortDesc ? 'descending' : 'ascending') : undefined}
					>
						<button type="button" class="sent-sort" onclick={() => toggleSort(col as SortCol)}>
							{label}<span class="sent-arrow" aria-hidden="true"></span>
						</button>
					</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#if shown.length === 0}
				<tr class="sent-none">
					<td colspan="5">No recorded email matches the current filters.</td>
				</tr>
			{:else}
				{#each shown as row (row.id)}
					<tr class="sent-row">
						<td class="sent-name">
							<a href={row.personHref}>{row.personName}</a>
						</td>
						<td class="sent-email">
							{#if row.emailHref}
								<a href={row.emailHref}>{row.emailName}</a>
							{:else}
								{row.emailName}
							{/if}
						</td>
						<td class="sent-about">{row.about || 'Not tied to a shift'}</td>
						<td class="sent-record">
							<span class="sent-mark" class:is-err={row.tone === 'error'} aria-hidden="true">
								{markOf(row.tone)}
							</span>
							<span class:is-err={row.tone === 'error'}>{row.record}</span>
						</td>
						<td class="sent-source">{row.source}</td>
					</tr>
				{/each}
			{/if}
		</tbody>
	</table>

	{#if shown.length < filtered.length}
		<div class="sent-more">
			<button type="button" class="key next-key" onclick={() => (showAll = true)}>
				Show All {filtered.length}
			</button>
		</div>
	{/if}
{/if}

<style>
	.role-help {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		margin: var(--space-2) 0 var(--space-4);
		max-width: 82ch;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.role-help-mark {
		flex: none;
		display: grid;
		place-items: center;
		width: calc(var(--space-4) + var(--space-1));
		height: calc(var(--space-4) + var(--space-1));
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1;
	}
	.muted-note {
		color: var(--text-muted);
	}
	.sent-tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3) var(--space-4);
		margin: var(--space-3) 0 var(--space-4);
	}
	.tool-group {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.tool-group label {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.tool-group select,
	.tool-group input {
		font-size: var(--fs-label);
	}
	.tool-group.is-on select,
	.tool-group.is-on input {
		border-color: var(--text);
		box-shadow: inset 0 0 0 1px var(--text);
		font-weight: 600;
	}
	:global(.next.has-js) .nojs-submit {
		display: none;
	}
	.nojs-submit {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
	}
	.role-count {
		margin: 0;
		font-size: var(--fs-label);
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	.sent-table {
		width: 100%;
		border-collapse: separate;
		border-spacing: 0;
		background: transparent;
		font-size: var(--fs-label);
		font-variant-numeric: tabular-nums;
	}
	.sent-table th,
	.sent-table td {
		padding: var(--space-2) var(--space-4) var(--space-2) 0;
		text-align: start;
		vertical-align: top;
		font-weight: 400;
		background: transparent;
		border-bottom: 1px solid var(--next-row);
	}
	.sent-table .sent-source {
		padding-inline-end: 0;
	}
	.sent-table thead th {
		border-bottom-color: var(--border);
	}
	.sent-sort {
		min-height: var(--control-min);
		padding: 0;
		background: none;
		border: 0;
		color: var(--text);
		font-size: var(--fs-label);
		font-weight: 600;
		white-space: nowrap;
		cursor: pointer;
	}
	.sent-sort:hover {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.sent-arrow {
		display: inline-block;
		width: 0;
		height: 0;
		margin-inline-start: var(--space-2);
		vertical-align: middle;
		border: 4px solid transparent;
	}
	.is-up .sent-arrow {
		border-top: 0;
		border-bottom: 6px solid currentColor;
	}
	.is-down .sent-arrow {
		border-bottom: 0;
		border-top: 6px solid currentColor;
	}
	@media (hover: hover) {
		.sent-row:hover > td {
			background: color-mix(in srgb, var(--text) 5%, transparent);
		}
	}
	.sent-mark {
		display: inline-block;
		width: 1.2em;
		font-weight: 600;
	}
	.is-err {
		color: var(--danger);
		font-weight: 600;
	}
	.sent-none td {
		padding-block: var(--space-4);
		color: var(--text-muted);
	}
	.sent-more {
		margin-top: var(--space-4);
	}
	.sent-more .key {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}

	@media (max-width: 759px) {
		.sent-tools {
			align-items: stretch;
		}
		.tool-group {
			flex: 1 1 100%;
		}
		.tool-group select,
		.tool-group input {
			flex: 1 1 auto;
		}
		.sent-table,
		.sent-table thead,
		.sent-table tbody,
		.sent-none,
		.sent-none td {
			display: block;
		}
		.sent-table th,
		.sent-table .sent-row > td {
			padding: 0;
			border: 0;
		}
		.sent-table thead tr {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 0 var(--space-3);
			padding-bottom: var(--space-2);
			border-bottom: 1px solid var(--border);
		}
		.sent-table thead tr::before {
			content: 'Sort by';
			color: var(--text-muted);
		}
		.sent-row {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-3);
			padding-block: var(--space-2);
			border-bottom: 1px solid var(--next-row);
		}
		.sent-row > .sent-name {
			font-weight: 600;
		}
		.sent-row > .sent-about {
			flex: 1 1 100%;
			color: var(--text-muted);
		}
	}
</style>
