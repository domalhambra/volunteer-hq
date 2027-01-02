<script lang="ts">
	import type { PageProps } from './$types';
	import AddPerson from '../../../../../../lib/next/AddPerson.svelte';
	import SaveForm from '../../../../../../lib/next/SaveForm.svelte';
	import { settle } from '../../../../../../lib/next/settle';
	import AddShiftsForm from '../../../../../../lib/next/schedule/AddShiftsForm.svelte';
	import EditLocationForm from '../../../../../../lib/next/locations/EditLocationForm.svelte';
	import EditTimesForm from '../../../../../../lib/next/locations/EditTimesForm.svelte';
	import LocationCalendar from '../../../../../../lib/next/locations/LocationCalendar.svelte';
	import VisibilityToggle from '../../../../../../lib/next/locations/VisibilityToggle.svelte';

	let { data }: PageProps = $props();
	const loc = $derived(data.location);
	const openTimesOnLoad = $derived(data.initialOpen === 'times');
	const timesLabel = $derived(loc.kind === 'event' ? 'Date and Times' : 'Weekly Times');
	const notesLine = $derived(loc.notes ? `Notes: ${loc.notes}` : null);
	let timesFoldOpen = $state(false);
	let syncedInitial = false;
	$effect.pre(() => {
		if (!syncedInitial) {
			syncedInitial = true;
			if (openTimesOnLoad) timesFoldOpen = true;
		}
	});
</script>

<svelte:head>
	<title>{loc.name} · Volunteer HQ</title>
</svelte:head>

<main class="wrap lp-page">
	<section class="lp-intro" aria-label={loc.name}>
		<div class="lp-top-bar">
			<p class="lp-back"><a href={loc.allLocationsHref}>All Locations</a></p>
			<AddPerson />
		</div>
		<div class="lp-title-row">
			<h1 class="lp-title">{loc.name}</h1>
			{#if loc.canEdit}
				<div class="lp-star-wrap" class:is-star={loc.priority}>
					<SaveForm
						save="placePriority"
						fields={{ place: loc.key, on: loc.priority ? '0' : '1' }}
						label={loc.priority ? '★ Priority Location' : '☆ Make a Priority'}
						disabled={!loc.canSyncUpdate}
					/>
				</div>
			{:else if loc.priority}
				<span class="lp-star-badge">★ Priority Location</span>
			{/if}
		</div>
		<p class="lp-type-line">
			{loc.kindSummary}
			{#if loc.mapHref}
				<a class="lp-map-link" href={loc.mapHref} target="_blank" rel="noopener noreferrer">Open in Maps</a>
			{/if}
		</p>

		{#snippet setting(label: string, value: string, more: string | null)}
			<span class="lp-set-label">{label}</span>
			<span class="lp-set-value">
				{value}
				{#if more}<span class="lp-set-more">{more}</span>{/if}
			</span>
		{/snippet}

		<div class="lp-settings">
			{#if loc.canEdit}
				<details
					class="lp-set"
					open={timesFoldOpen || openTimesOnLoad}
					ontoggle={(e) => (timesFoldOpen = e.currentTarget.open)}
					use:settle
				>
					<summary class="lp-set-line">
						{@render setting(timesLabel, loc.timesSummary, null)}
						<span class="key next-key lp-set-btn"><span class="when-closed">Edit<span class="sr"> the {timesLabel}</span></span><span class="when-open">Close</span></span>
					</summary>
					<div class="lp-set-body">
						<EditTimesForm
							locationKey={loc.key}
							kind={loc.kind}
							name={loc.name}
							today={loc.today}
							timeLines={loc.timeLines}
							daysOnly={loc.daysOnly}
							upcomingBookedShifts={loc.upcomingBookedShifts}
							timesStatus={loc.timesStatus}
							upcomingDays={loc.upcomingDays}
							open={timesFoldOpen || openTimesOnLoad}
						/>
					</div>
				</details>
			{:else}
				<div class="lp-set lp-set-line">{@render setting(timesLabel, loc.timesSummary, null)}</div>
			{/if}

			{#if loc.timesStatus.tickPending}
				<p class="lp-times-pending" role="status">
					Shifts for {loc.name} are on the way. The spreadsheet adds or updates open shifts within about five minutes.
				</p>
			{/if}
			{#if loc.timesStatus.scriptIssues.length > 0}
				<div class="lp-times-issues" role="status">
					<p class="lp-times-issues-head">Note from the spreadsheet about {loc.name}’s shifts:</p>
					<ul class="lp-times-issues-list">
						{#each loc.timesStatus.scriptIssues as issue (`${issue.label}-${issue.reason}`)}
							<li>
								<strong>{issue.label}:</strong> {issue.reason}
							</li>
						{/each}
					</ul>
				</div>
			{/if}

			{#if loc.canEdit}
				<details class="lp-set" use:settle>
					<summary class="lp-set-line">
						{@render setting('Where to Meet', loc.address ?? 'Not set yet', notesLine)}
						<span class="key next-key lp-set-btn"><span class="when-closed">Edit<span class="sr"> Where to Meet, Ward and Notes</span></span><span class="when-open">Close</span></span>
					</summary>
					<div class="lp-set-body">
						<EditLocationForm
							locationKey={loc.key}
							kind={loc.kind}
							name={loc.name}
							address={loc.address}
							ward={loc.ward}
							quadrant={loc.quadrant}
							notes={loc.notes}
							conflicts={loc.conflicts}
							canSyncUpdate={loc.canSyncUpdate}
						/>
					</div>
				</details>
			{:else}
				<div class="lp-set lp-set-line">{@render setting('Where to Meet', loc.address ?? 'Not set yet', notesLine)}</div>
			{/if}

			<div class="lp-set lp-set-line">
				{@render setting('On the Schedule', loc.visibilityLine, null)}
				{#if loc.canEdit}
					<div class="lp-set-act">
						<VisibilityToggle
							locationKey={loc.key}
							name={loc.name}
							shown={loc.shown}
							upcomingOpenShiftsCount={loc.upcomingOpenShiftsCount}
							hasPinnedPriorityShift={loc.hasPinnedPriorityShift}
							upcomingBookedNames={loc.upcomingBookedNames}
							canSyncUpdate={loc.canSyncUpdate}
						/>
					</div>
				{/if}
			</div>
		</div>
	</section>

	<section class="lp-sec lp-sigs" aria-label={`Signatures from ${loc.name}`}>
		<div class="lp-sec-head">
			<h2>Signatures From {loc.name}</h2>
			<a class="lp-compare-link" href="/next/schedule/locations?tab=results">
				Compare All Locations
			</a>
		</div>

		{#if loc.reported === 0}
			<p class="quiet">No signatures have been reported from {loc.name} yet.</p>
		{:else}
			<div class="lp-sig-hero">
				<div class="lp-sig-big">
					<span class="lp-sig-num">{loc.reported.toLocaleString('en-US')}</span>
					<span class="lp-sig-word">reported</span>
				</div>
				<div class="lp-sig-counted">
					<span class="lp-sig-num-sub">{loc.counted.toLocaleString('en-US')}</span>
					<span class="lp-sig-word-sub">counted</span>
				</div>
				<ul class="lp-sig-facts">
					{#if loc.rankWords}
						<li>{loc.rankWords}</li>
					{/if}
					{#if loc.perShift !== null}
						<li>{loc.perShift.toLocaleString('en-US')} signatures per report</li>
					{/if}
					<li>{loc.reportsCount} {loc.reportsCount === 1 ? 'after-shift report' : 'after-shift reports'}</li>
				</ul>
			</div>

			{#if loc.signaturePieces.length > 0}
				<div class="lp-sig-bar-wrap">
					<div class="lp-sig-bar" role="img" aria-label={`Signature breakdown for ${loc.name}`}>
						{#each loc.signaturePieces as pc (pc.key)}
							<span class={`lp-bar-seg seg-${pc.key}`} style="width: {pc.pct.toFixed(2)}%;"></span>
						{/each}
					</div>
					<ul class="lp-sig-legend">
						{#each loc.signaturePieces as pc (pc.key)}
							<li class="lp-legend-item">
								<span class={`lp-legend-dot seg-${pc.key}`} aria-hidden="true"></span>
								<strong>{pc.count.toLocaleString('en-US')}</strong>
								<span>{pc.label}</span>
							</li>
						{/each}
					</ul>
					{#if loc.signatureExtra > 0}
						<p class="quiet lp-sig-extra">
							{loc.signatureExtra === 1
								? '1 more signature was counted than reported.'
								: `${loc.signatureExtra} more signatures were counted than reported.`}
						</p>
					{/if}
				</div>
			{/if}
		{/if}
	</section>

	<section class="lp-sec lp-going" aria-label={`Who is going to ${loc.name}`}>
		<div class="lp-sec-head">
			<h2 id="loc-going" tabindex="-1">Who’s Going</h2>
			<a class="lp-compare-link" href={`/next/schedule?${new URLSearchParams({ q: loc.name })}`}>See {loc.name} on the Schedule</a>
		</div>
		<p class="lp-going-summary">{loc.openSummary} {loc.volSummary}</p>
		{#if loc.canEdit}
			<AddShiftsForm places={[loc.placeChoice]} upcomingDays={loc.upcomingDays} />
		{/if}
		<LocationCalendar
			locationKey={loc.key}
			locationName={loc.name}
			canEdit={loc.canEdit}
			choices={data.choices}
			weeks={loc.weeks}
			phoneDays={loc.phoneDays}
			calendarRangeEndWords={loc.calendarRangeEndWords}
			initialOpen={data.initialOpen}
		/>
	</section>
</main>

<style>
	.lp-page {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		padding-top: var(--space-3);
		padding-bottom: var(--space-6);
		font-variant-numeric: tabular-nums;
	}
	.lp-intro {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.lp-star-wrap.is-star :global(.key) {
		background: var(--next-gold);
		color: var(--next-on-gold);
		border-color: var(--border-strong);
	}
	.lp-star-badge {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-h);
		padding: 0 var(--space-3);
		background: var(--next-gold);
		color: var(--next-on-gold);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-key);
		font-weight: 600;
	}
	.lp-top-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.lp-back {
		margin: 0;
		font-size: var(--fs-label);
	}
	.lp-title-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	/* Each setting is one row: what it is, what it says now, and its one button. */
	.lp-settings {
		margin-top: var(--space-2);
		border-top: 1px solid var(--next-row);
	}
	.lp-set {
		border-bottom: 1px solid var(--next-row);
	}
	.lp-set-line {
		display: grid;
		grid-template-columns: 8.5rem minmax(0, 28rem) minmax(0, 1fr);
		align-items: center;
		gap: var(--space-1) var(--space-4);
		padding: var(--space-2) 0;
		width: 100%;
		min-height: calc(var(--control-h) + var(--space-2) * 2);
		list-style: none;
	}
	.lp-settings summary.lp-set-line {
		background: none;
		border: 0;
		box-shadow: none;
		color: var(--text);
		font-weight: 400;
	}
	.lp-settings summary.lp-set-line:hover {
		text-decoration: none;
	}
	.lp-settings summary.lp-set-line:hover .lp-set-btn {
		border-color: var(--text);
	}
	.lp-settings summary.lp-set-line::-webkit-details-marker {
		display: none;
	}
	.lp-settings summary.lp-set-line::after {
		content: none;
		display: none;
	}
	.lp-set-label {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.lp-set-more {
		display: block;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.lp-set-btn {
		justify-self: start;
	}
	.lp-set-body {
		padding: var(--space-2) 0 var(--space-4);
	}
	details.lp-set:not([open]) .when-open,
	details.lp-set:global([data-shutting='yes']) .when-open {
		display: none;
	}
	details.lp-set[open]:not([data-shutting='yes']) .when-closed {
		display: none;
	}
	@media (max-width: 700px) {
		.lp-set-line {
			grid-template-columns: minmax(0, 1fr) auto;
		}
		.lp-set-label {
			grid-column: 1 / -1;
		}
		.lp-set-act {
			grid-column: 1 / -1;
		}
	}
	.lp-title {
		margin: 0;
		font-size: var(--fs-title);
		line-height: var(--lh-tight);
		color: var(--text);
	}
	.lp-type-line {
		margin: 0;
		font-weight: 600;
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-3);
	}
	.lp-map-link {
		white-space: nowrap;
		font-weight: 600;
	}

	.lp-sec {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding-top: var(--space-4);
		border-top: 1px solid var(--next-row);
	}
	.lp-sec h2 {
		margin: 0;
		font-size: var(--fs-h2);
	}
	.lp-sec-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2) var(--space-4);
	}
	.lp-compare-link {
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.lp-sig-hero {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-3) var(--space-6);
	}
	.lp-sig-big,
	.lp-sig-counted {
		display: inline-flex;
		align-items: baseline;
		gap: var(--space-2);
	}
	.lp-sig-num {
		font-size: var(--fs-stat);
		font-weight: 600;
		line-height: 1;
		color: var(--next-action-deep);
	}
	.lp-sig-num-sub {
		font-size: var(--fs-h2);
		font-weight: 600;
		line-height: 1;
		color: var(--text);
	}
	.lp-sig-word {
		font-weight: 600;
	}
	.lp-sig-word-sub {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.lp-sig-facts {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		font-size: var(--fs-label);
		color: var(--text-muted);
	}

	.lp-sig-bar-wrap {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		width: 100%;
	}
	.lp-sig-bar {
		display: flex;
		gap: calc(var(--space-1) / 2);
		height: 28px;
		border-radius: var(--radius-key);
		overflow: hidden;
		background: var(--section-100);
	}
	.lp-bar-seg {
		display: block;
		height: 100%;
		border-radius: 3px;
	}
	.seg-counted {
		background: var(--next-s3);
	}
	.seg-toCount {
		background: var(--next-s2);
	}
	.seg-toPickUp {
		background: var(--next-s1);
	}
	.seg-beforeSheetLog {
		background: var(--next-s4);
	}
	.seg-missing {
		background: var(--next-gone);
	}
	.lp-sig-legend {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
		font-size: var(--fs-label);
	}
	.lp-legend-item {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
	}
	.lp-legend-dot {
		display: inline-block;
		width: var(--dot-sm);
		height: var(--dot-sm);
		border-radius: 2px;
		flex: none;
	}
	.lp-sig-extra {
		margin: 0;
		font-size: var(--fs-label);
	}

	.lp-going-summary {
		margin: 0;
		font-weight: 600;
	}
	.lp-times-pending {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		background: var(--next-sand);
		color: var(--next-on-sand);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.lp-times-issues {
		padding: var(--space-3);
		background: var(--limonite-wash);
		border: 1px solid var(--limonite-fill);
		border-radius: var(--radius-key);
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		font-size: var(--fs-label);
	}
	.lp-times-issues-head {
		margin: 0;
		font-weight: 600;
		color: var(--text);
	}
	.lp-times-issues-list {
		margin: 0;
		padding-inline-start: var(--space-4);
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.quiet {
		margin: 0;
		color: var(--text-muted);
	}
</style>
