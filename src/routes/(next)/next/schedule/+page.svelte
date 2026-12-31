<script lang="ts">
	import type { PageProps } from './$types';
	import AddPerson from '../../../../lib/next/AddPerson.svelte';
	import ScheduleTabs from '../../../../lib/next/locations/ScheduleTabs.svelte';
	import AddShiftsForm from '../../../../lib/next/schedule/AddShiftsForm.svelte';
	import CalendarView from '../../../../lib/next/schedule/CalendarView.svelte';
	import ListView from '../../../../lib/next/schedule/ListView.svelte';

	let { data }: PageProps = $props();

	const schedule = $derived(data.schedule);
</script>

<svelte:head>
	<title>Schedule · Volunteer HQ</title>
</svelte:head>

<main class="wrap sched-main">
	<div class="sched-top">
		<ScheduleTabs
			active="shifts"
			upcomingShiftsCount={schedule.upcomingCount}
			recurringCount={data.recurringCount}
			oneOffCount={data.oneOffCount}
		>
			{#snippet action()}
				<div class="sched-actions">
					{#if schedule.canEdit}
						<AddShiftsForm
							places={schedule.places}
							upcomingDays={schedule.upcomingDays}
						/>
					{/if}
					<AddPerson />
				</div>
			{/snippet}
		</ScheduleTabs>

		<div class="view-switch" role="group" aria-label="View Shifts As">
			<span class="switch-lbl">View shifts as</span>
			<div class="switch-btns">
				<a
					class="key switch-btn"
					class:is-on={schedule.params.view === 'calendar'}
					href={schedule.calendarViewHref}
					aria-current={schedule.params.view === 'calendar' ? 'true' : undefined}
				>
					Calendar
				</a>
				<a
					class="key switch-btn"
					class:is-on={schedule.params.view === 'list'}
					href={schedule.listViewHref}
					aria-current={schedule.params.view === 'list' ? 'true' : undefined}
				>
					List
				</a>
			</div>
		</div>
	</div>

	{#if schedule.params.view === 'list'}
		<ListView data={schedule} choices={data.choices} />
	{:else}
		<CalendarView data={schedule} choices={data.choices} initialOpen={data.initialOpen} />
	{/if}
</main>

<style>
	.sched-main {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding-top: var(--space-3);
		padding-bottom: var(--space-6);
	}
	.sched-top {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.sched-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.view-switch {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.switch-lbl {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.switch-btns {
		display: inline-flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.switch-btn {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		background: var(--surface-raised);
		color: var(--text);
		border: 1px solid var(--border);
		text-decoration: none;
	}
	.switch-btn:hover {
		border-color: var(--text);
	}
	.switch-btn.is-on {
		background: var(--text);
		color: var(--section-100);
		border-color: var(--text);
	}
</style>
