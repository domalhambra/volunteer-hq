<script lang="ts">
	import type { PageProps } from './$types';
	import { watchNewRows } from '../../../lib/next/motion';
	import StepFilter from '../../../lib/next/today/StepFilter.svelte';
	import SectionHead from '../../../lib/next/today/SectionHead.svelte';
	import JobRow from '../../../lib/next/today/JobRow.svelte';
	import MoreRows from '../../../lib/next/today/MoreRows.svelte';
	import OthersList from '../../../lib/next/today/OthersList.svelte';
	import Totals from '../../../lib/next/today/Totals.svelte';

	const SHOW_FIRST = 5;

	let { data }: PageProps = $props();

	const today = $derived(data.today);
	const hasOthers = $derived(Boolean(today.others && today.others.people.length > 0));
	const isEmpty = $derived(today.sections.length === 0 && !hasOthers);
</script>

<svelte:head>
	<title>Today’s Checklist | Volunteer HQ</title>
</svelte:head>

<main class="wrap today-page">
	{#if today.day}
		<p class="today-day quiet">{today.day}</p>
	{/if}

	<div class="today-grid">
		<div class="today-col">
			<StepFilter step={today.step} />

			{#each today.sections as section (section.id)}
				{@const firstJobs = section.jobs.slice(0, SHOW_FIRST)}
				{@const moreJobs = section.jobs.slice(SHOW_FIRST)}
				<section class="sec-block" aria-label={section.title}>
					<SectionHead {section} />
					<ul class="job-list" use:watchNewRows>
						{#each firstJobs as job (job.id)}
							<li data-row-id={job.id}><JobRow {job} /></li>
						{/each}
					</ul>
					{#if moreJobs.length > 0}
						<MoreRows count={moreJobs.length} noun={section.id === 'open_shifts' ? 'Locations' : ''}>
							<ul class="job-list more-list" use:watchNewRows>
								{#each moreJobs as job (job.id)}
									<li data-row-id={job.id}><JobRow {job} /></li>
								{/each}
							</ul>
						</MoreRows>
					{/if}
					{#if section.id === 'open_shifts'}
						<a class="see-page" href="/next/schedule">See Empty Shifts on the Schedule Page</a>
					{/if}
				</section>
			{/each}

			{#if today.others && today.others.people.length > 0}
				<OthersList title={today.others.title} people={today.others.people} />
			{/if}

			{#if isEmpty}
				<p class="empty-note">
					{#if today.step !== null}
						Nobody is at this step.
					{:else}
						{today.day ? `No tasks are left for ${today.day}.` : 'No tasks are left.'}
					{/if}
				</p>
			{/if}
		</div>

		{#if today.totals.length > 0}
			<Totals totals={today.totals} />
		{/if}
	</div>
</main>

<style>
	/* In a wide window the day is beside the page's name */
	.today-day {
		font-variant-numeric: tabular-nums;
	}
	@media (min-width: 1101px) {
		.today-day { display: none; }
	}
	.today-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-6);
		align-items: start;
	}
	@media (min-width: 1000px) {
		.today-grid {
			grid-template-columns: minmax(0, 1fr) 15.75rem;
		}
	}
	.today-col {
		min-width: 0;
		container: tasks / inline-size;
	}
	.sec-block {
		margin-top: var(--space-6);
	}
	.job-list {
		border-top: 1px solid var(--next-row);
	}
	.job-list.more-list {
		border-top: 0;
	}
	.job-list > li {
		border-bottom: 1px solid var(--next-row);
	}
	.see-page {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		margin-top: var(--space-1);
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.empty-note {
		margin-top: var(--space-6);
		font-size: var(--fs-h2);
		font-weight: 600;
		color: var(--text-strong);
	}
</style>
