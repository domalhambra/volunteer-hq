<script lang="ts">
	import SaveForm from '../SaveForm.svelte';
	import { settle } from '../settle';

	let {
		locationKey,
		name,
		shown,
		upcomingOpenShiftsCount,
		upcomingBookedNames,
		canSyncUpdate
	}: {
		locationKey: string;
		name: string;
		shown: boolean;
		upcomingOpenShiftsCount: number;
		upcomingBookedNames: string[];
		canSyncUpdate: boolean;
	} = $props();

	function joinNames(names: readonly string[]): string {
		if (names.length === 0) return '';
		if (names.length === 1) return names[0];
		if (names.length === 2) return `${names[0]} and ${names[1]}`;
		return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
	}

	const openShiftsPhrase = $derived(
		upcomingOpenShiftsCount === 0
			? `${name} has no upcoming open shifts right now.`
			: `Volunteers will stop seeing ${upcomingOpenShiftsCount} open ${upcomingOpenShiftsCount === 1 ? 'shift' : 'shifts'} at ${name}.`
	);

	const bookedPhrase = $derived(
		upcomingBookedNames.length === 0
			? 'Everyone booked stays booked.'
			: `Everyone already booked (${joinNames(upcomingBookedNames)}) stays booked.`
	);

	const scriptPhrase = $derived(
		`Within about five minutes, the spreadsheet removes unbooked automatic shifts at ${name}. Putting ${name} back on the schedule does not bring removed automatic shifts back; tick Display Shifts (in Shifts tab) on the Places tab of the spreadsheet to add automatic shifts back.`
	);
</script>

{#if shown}
	<details class="vis-fold" use:settle>
		<summary class="key next-key vis-trigger">Take {name} Off the Schedule</summary>
		<div class="vis-confirm">
			<p class="vis-question">
				{openShiftsPhrase} {bookedPhrase}
			</p>
			<p class="vis-question">
				{scriptPhrase}
			</p>
			{#if !canSyncUpdate}
				<p class="vis-warn">Edit {name} on the Places tab of the spreadsheet for now.</p>
			{/if}
			<SaveForm
				save="showPlace"
				fields={{ place: locationKey, on: '0' }}
				label={`Take ${name} Off the Schedule`}
				disabled={!canSyncUpdate}
			/>
		</div>
	</details>
{:else}
	<div class="vis-restore">
		<p class="vis-question">
			Putting {name} back on the schedule lets volunteers see open shifts at {name} again, and does not bring back automatic shifts the spreadsheet removed. Tick Display Shifts (in Shifts tab) on the Places tab of the spreadsheet to add automatic shifts back.
		</p>
		{#if !canSyncUpdate}
			<p class="vis-warn">Edit {name} on the Places tab of the spreadsheet for now.</p>
		{/if}
		<SaveForm
			save="showPlace"
			fields={{ place: locationKey, on: '1' }}
			label={`Put ${name} Back on the Schedule`}
			primary
			disabled={!canSyncUpdate}
		/>
	</div>
{/if}

<style>
	.vis-fold {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		min-width: 0;
		max-width: 100%;
	}
	details.vis-fold > summary.vis-trigger {
		list-style: none;
		background-image: none;
		box-shadow: none;
		width: fit-content;
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		text-decoration: none;
	}
	details.vis-fold[open] > summary.vis-trigger {
		background: var(--surface-raised);
		color: var(--text);
		border-color: var(--text);
		box-shadow: none;
	}
	details.vis-fold > summary::-webkit-details-marker {
		display: none;
	}
	details.vis-fold > summary::after {
		content: none;
		display: none;
	}
	.vis-confirm {
		margin-top: var(--space-2);
		padding: var(--space-3);
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		width: min(100%, 34rem);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.vis-question {
		margin: 0;
		font-size: var(--fs-body);
		color: var(--text);
	}
	.vis-warn {
		margin: 0;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.vis-restore {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
	}
</style>
