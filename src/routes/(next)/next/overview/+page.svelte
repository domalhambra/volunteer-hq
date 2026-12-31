<script lang="ts">
	import type { PageProps } from './$types';
	import Figure from '../../../../lib/next/motion/Figure.svelte';
	import BreakdownBar from '../../../../lib/next/overview/BreakdownBar.svelte';
	import GoalEditor from '../../../../lib/next/overview/GoalEditor.svelte';
	import PaceGraph from '../../../../lib/next/overview/PaceGraph.svelte';
	import WeekCoverage from '../../../../lib/next/overview/WeekCoverage.svelte';

	let { data }: PageProps = $props();

	const ov = $derived(data.overview);
	const num = (n: number) => Math.round(n).toLocaleString('en-US');

	const countedSummary = $derived(
		ov.totals.counted !== null ? `${num(ov.totals.counted)} counted` : ov.totals.countedMissing
	);
	const reportedSummary = $derived(
		ov.totals.reported !== null ? `${num(ov.totals.reported)} reported` : ov.totals.reportedMissing
	);
</script>

<svelte:head>
	<title>Overview | Volunteer HQ</title>
</svelte:head>

<main class="wrap camp-page">
	<p class="camp-for quiet">
		{ov.campaignName}, for the Candidate, the Campaign Manager and field organizers.
	</p>

	<div class="camp-hero">
		<section class="camp-progress" aria-label="Progress to the Goal">
			{#if ov.totals.verified !== null}
				<p class="camp-big">
					<span class="camp-big-num"><Figure value={ov.totals.verified} /></span>
					<small>
						{#if ov.goal.signatures !== null}
							of {num(ov.goal.signatures)} verified
						{:else}
							verified
						{/if}
					</small>
				</p>
			{:else}
				<p class="camp-missing">{ov.totals.verifiedMissing}</p>
				{#if ov.goal.signatures !== null}
					<p class="camp-goal-line">
						Goal: {num(ov.goal.signatures)} verified signatures{#if ov.goal.deadlineWords} by {ov.goal.deadlineWords}{/if}.
					</p>
				{/if}
			{/if}

			{#if ov.pace.statusWords}
				<p class="camp-status">{ov.pace.statusWords}.</p>
			{:else if ov.goal.signatures === null}
				<p class="camp-status quiet">No signature goal is set yet.</p>
			{:else if ov.goal.deadline === null}
				<p class="camp-status quiet">No deadline is set yet.</p>
			{/if}

			<p class="camp-counts quiet">
				{#if ov.totals.counted !== null && ov.totals.reported !== null}
					{countedSummary}, {reportedSummary}.
				{:else}
					{countedSummary} {reportedSummary}
				{/if}
			</p>

			{#if ov.goal.workbookNote}
				<p class="camp-wb-note quiet">{ov.goal.workbookNote}</p>
			{/if}

			<GoalEditor
				goal={ov.goal}
				verified={ov.totals.verified}
				today={ov.today}
				canEdit={ov.canEditGoal}
				readsWorkbook={ov.readsWorkbook}
			/>

			<div class="camp-pace">
				<p>
					{#if ov.pace.neededPerDay !== null && ov.goal.deadlineWords}
						<b><Figure value={ov.pace.neededPerDay} /></b>
						<span>per day needed until {ov.goal.deadlineWords}</span>
					{:else if ov.goal.signatures === null}
						<b class="pace-missing">Not set</b>
						<span>set a signature goal and deadline</span>
					{:else if ov.goal.deadline === null}
						<b class="pace-missing">Not set</b>
						<span>set a deadline to see the daily pace</span>
					{:else}
						<b class="pace-missing">Not set</b>
						<span>waiting for a signature checker’s result</span>
					{/if}
				</p>
				<p>
					{#if ov.pace.perDayLately !== null}
						<b><Figure value={ov.pace.perDayLately} /></b>
						<span>per day over the last seven days</span>
					{:else}
						<b class="pace-missing">No results yet</b>
						<span>per day over the last seven days</span>
					{/if}
				</p>
			</div>
		</section>

		<PaceGraph goal={ov.goal} totals={ov.totals} pace={ov.pace} history={ov.history} />
	</div>

	<div class="camp-cols">
		<BreakdownBar
			id="camp-volunteers"
			headingTotal={ov.volunteers.total}
			headingSuffix={ov.volunteers.total === 1 ? 'Volunteer' : 'Volunteers'}
			emptyText="No volunteers yet."
			pieces={ov.volunteers.pieces}
		/>
		<BreakdownBar
			id="camp-not-verified"
			headingTotal={ov.notVerified.total}
			headingSuffix={ov.notVerified.total === 1 ? 'Signature Not Verified Yet' : 'Signatures Not Verified Yet'}
			emptyText="Every reported signature has been verified."
			pieces={ov.notVerified.pieces}
		/>
	</div>

	<WeekCoverage week={ov.week} />
</main>

<style>
	.camp-page {
		margin-top: var(--space-3);
		font-variant-numeric: tabular-nums;
	}
	.camp-for {
		margin-bottom: var(--space-3);
	}
	.camp-hero {
		display: grid;
		gap: var(--space-4) var(--space-6);
	}
	.camp-progress {
		min-width: 0;
	}
	.camp-big {
		line-height: 0.96;
		font-weight: 600;
		color: var(--next-action-deep);
	}
	.camp-big-num {
		font-size: calc(var(--fs-stat) * 2.5);
		letter-spacing: -0.02em;
	}
	.camp-big small {
		font-size: var(--fs-h2);
		color: var(--text);
		font-weight: 600;
		margin-inline-start: var(--space-2);
	}
	.camp-missing {
		font-size: var(--fs-h2);
		font-weight: 600;
		color: var(--text);
		line-height: 1.25;
	}
	.camp-goal-line {
		margin-top: var(--space-2);
		font-weight: 600;
		color: var(--text);
	}
	.camp-status {
		margin-top: var(--space-2);
		font-weight: 600;
		color: var(--text);
	}
	.camp-counts,
	.camp-wb-note {
		margin-top: var(--space-1);
		font-size: var(--fs-label);
	}
	.camp-pace {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-3);
		margin-top: var(--space-4);
		padding-top: var(--space-3);
		border-top: 1px solid var(--border);
	}
	.camp-pace b {
		display: block;
		font-size: var(--fs-stat);
		font-weight: 600;
		line-height: 1.1;
	}
	.camp-pace b.pace-missing {
		font-size: var(--fs-h2);
		color: var(--text-muted);
	}
	.camp-pace p > span {
		display: block;
		margin-top: var(--space-1);
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.camp-cols {
		display: grid;
		gap: var(--space-6);
		margin-top: var(--space-6);
	}

	@media (min-width: 900px) {
		.camp-hero {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
			align-items: start;
		}
		.camp-cols {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@media (max-width: 759px) {
		.camp-big-num {
			font-size: calc(var(--fs-stat) * 2.1);
		}
	}
</style>
