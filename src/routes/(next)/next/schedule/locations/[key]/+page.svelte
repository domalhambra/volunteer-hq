<script lang="ts">
	import type { PageProps } from './$types';
	import SaveForm from '../../../../../../lib/next/SaveForm.svelte';
	import { settle } from '../../../../../../lib/next/settle';
	import AddShiftsForm from '../../../../../../lib/next/schedule/AddShiftsForm.svelte';
	import EditLocationForm from '../../../../../../lib/next/locations/EditLocationForm.svelte';
	import LocationCalendar from '../../../../../../lib/next/locations/LocationCalendar.svelte';
	import LocationTimeGrid from '../../../../../../lib/next/locations/LocationTimeGrid.svelte';
	import VisibilityToggle from '../../../../../../lib/next/locations/VisibilityToggle.svelte';

	let { data }: PageProps = $props();
	const loc = $derived(data.location);
</script>

<svelte:head>
	<title>{loc.name} · Volunteer HQ</title>
</svelte:head>

<main class="wrap lp-page">
	<section class="lp-intro" aria-label={loc.name}>
		<h1 class="lp-title">{loc.name}</h1>

		<div class="lp-top-bar">
			<a class="key next-key" href={loc.allLocationsHref}>All Locations</a>
			{#if loc.canEdit}
				<div class="lp-star-wrap" class:is-star={loc.priority}>
					<SaveForm
						save="placePriority"
						fields={{ place: loc.key, on: loc.priority ? '0' : '1' }}
						label={loc.priority ? '★ Priority Location' : `☆ Make ${loc.name} a Priority`}
						disabled={!loc.canSyncUpdate}
					/>
				</div>
			{:else if loc.priority}
				<span class="lp-star-badge">★ Priority Location</span>
			{/if}
		</div>

		<div class="lp-meta">
			<p class="lp-type-line">{loc.kindSummary}</p>

			{#if loc.address}
				<p class="lp-where-line">
					Where to meet: {loc.address}
					{#if loc.mapHref}
						<a
							class="lp-map-link"
							href={loc.mapHref}
							target="_blank"
							rel="noopener noreferrer"
						>
							Open in Maps
						</a>
					{/if}
				</p>
			{/if}

			{#if loc.notes}
				<p class="lp-notes-line">Notes: {loc.notes}</p>
			{/if}

			<p class="lp-vis-line quiet">{loc.visibilityLine}</p>
		</div>

		{#if loc.canEdit}
			<div class="lp-intro-actions">
				<details class="lp-edit-fold" use:settle>
					<summary class="key next-key lp-fold-btn">Edit {loc.name}</summary>
					<div class="lp-fold-body">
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

				<VisibilityToggle
					locationKey={loc.key}
					name={loc.name}
					shown={loc.shown}
					upcomingOpenShiftsCount={loc.upcomingOpenShiftsCount}
					upcomingBookedNames={loc.upcomingBookedNames}
					canSyncUpdate={loc.canSyncUpdate}
				/>
			</div>
		{/if}
	</section>

	<section class="lp-sec lp-sigs" aria-label={`Signatures from ${loc.name}`}>
		<div class="lp-sec-head">
			<h2>Signatures from {loc.name}</h2>
			<a class="lp-compare-link" href={`${loc.allLocationsHref}${loc.allLocationsHref.includes('?') ? '&' : '?'}sort=signatures`}>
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
						<li>{loc.perShift.toLocaleString('en-US')} signatures per shift</li>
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
		<h2 id="loc-going" tabindex="-1">Who’s Going</h2>
		<p class="lp-going-summary">{loc.openSummary} {loc.volSummary}</p>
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

	<section class="lp-sec lp-times" aria-label={loc.timeGrid.heading}>
		<h2>{loc.timeGrid.heading}</h2>
		<LocationTimeGrid grid={loc.timeGrid} locationName={loc.name} />
		{#if loc.canEdit}
			<div class="lp-times-actions">
				<AddShiftsForm
					places={[loc.placeChoice]}
					upcomingDays={loc.upcomingDays}
					defaultDay={loc.placeChoice.eventDate ?? loc.today}
				/>
			</div>
		{/if}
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
	.lp-top-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-2) var(--space-3);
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
	.lp-title {
		margin: 0;
		font-size: var(--fs-title);
		line-height: var(--lh-tight);
		color: var(--text);
	}
	.lp-meta {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.lp-type-line {
		margin: 0;
		font-weight: 600;
	}
	.lp-where-line,
	.lp-notes-line,
	.lp-vis-line {
		margin: 0;
	}
	.lp-map-link {
		margin-inline-start: var(--space-2);
		font-weight: 600;
	}
	.lp-vis-line {
		font-size: var(--fs-label);
	}
	.lp-intro-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-2) var(--space-3);
	}
	details.lp-edit-fold {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		max-width: 100%;
	}
	details.lp-edit-fold[open] {
		flex: 1 1 100%;
		width: 100%;
	}
	details.lp-edit-fold > summary.lp-fold-btn {
		list-style: none;
		background-image: none;
		box-shadow: none;
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		text-decoration: none;
	}
	details.lp-edit-fold[open] > summary.lp-fold-btn {
		background: var(--surface-raised);
		color: var(--text);
		border-color: var(--text);
	}
	details.lp-edit-fold > summary::-webkit-details-marker {
		display: none;
	}
	details.lp-edit-fold > summary::after {
		content: none;
		display: none;
	}
	.lp-fold-body {
		margin-top: var(--space-2);
		width: 100%;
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
		max-width: 44rem;
	}
	.lp-sig-bar {
		display: flex;
		height: var(--space-3);
		border-radius: var(--radius-key);
		overflow: hidden;
		background: var(--section-150);
	}
	.lp-bar-seg {
		display: block;
		height: 100%;
	}
	.seg-counted {
		background: var(--next-action);
	}
	.seg-toCount {
		background: var(--accent-fill);
	}
	.seg-toPickUp {
		background: var(--next-gold);
	}
	.seg-missing {
		background: var(--danger-fill);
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
	.lp-times-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-2) var(--space-3);
	}
	.quiet {
		margin: 0;
		color: var(--text-muted);
	}
</style>
