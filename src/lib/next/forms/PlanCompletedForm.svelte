<script lang="ts">
	import { onMount } from 'svelte';
	import type { Choices, Saved, TaskForm } from '../saves';
	import type { Task } from '../types';
	import { settle } from '../settle';
	import SaveForm from '../SaveForm.svelte';
	import { dayWithWeekday, nextDays } from './dates';
	import { grow } from './motion';

	let {
		task,
		form,
		choices,
		onsaved
	}: {
		task: Task;
		form: Extract<TaskForm, { kind: 'planCompleted' }>;
		choices: Choices;
		onsaved?: (done: Saved) => void;
	} = $props();

	let hydrated = $state(false);
	onMount(() => {
		hydrated = true;
	});

	let way = $state<'runner' | 'dropoff' | null>(null);
	let collectorKind = $state<'choice' | 'other' | null>(null);
	let collectorValue = $state('');
	let collectorLabel = $state('');
	let customCollector = $state('');

	let spotKind = $state<'spot' | 'other' | null>(null);
	let chosenSpot = $state('');
	let customWhere = $state('');

	let day = $state('');

	const name = $derived(task.who?.name ?? 'The Volunteer');
	const uid = $derived(form.booking.replace(/[^a-zA-Z0-9_-]/g, '_'));
	const dayChips = $derived(nextDays(choices.today, 4));
	const defaultDay = $derived(dayChips[0]?.iso ?? choices.today);

	const byValue = $derived(
		way === 'dropoff'
			? 'volunteer'
			: collectorKind === 'other'
				? customCollector.trim()
					? `name:${customCollector.trim()}`
					: ''
				: collectorValue
	);
	const whoDisplay = $derived(collectorKind === 'other' ? customCollector.trim() : collectorLabel);
	const whereValue = $derived(
		way === 'dropoff'
			? spotKind === 'other'
				? customWhere.trim()
				: chosenSpot
			: spotKind === 'spot'
				? chosenSpot
				: customWhere.trim()
	);

	const hasCollector = $derived(way === 'runner' && byValue !== '');
	const hasWhere = $derived(way === 'dropoff' ? whereValue !== '' : hasCollector);
	const readyToSave = $derived(hasWhere && day !== '');

	const actionLabel = $derived(
		way === 'runner'
			? `Have ${whoDisplay} Pick Up Completed Sheets`
			: `Have ${name} Drop Off Completed Sheets`
	);

	function pickWay(next: 'runner' | 'dropoff') {
		way = way === next ? null : next;
	}
</script>

<div class="plan-completed">
	{#if hydrated}
		<div class="step-block">
			<p class="step-q">How Will Completed Sheets Get Back to You?</p>
			<div class="chip-row">
				<button
					type="button"
					class="key next-key"
					aria-pressed={way === 'runner'}
					onclick={() => pickWay('runner')}
				>
					A Runner Picks Up
				</button>
				<button
					type="button"
					class="key next-key"
					aria-pressed={way === 'dropoff'}
					onclick={() => pickWay('dropoff')}
				>
					{name} Drops Off
				</button>
			</div>
		</div>

		{#if way === 'runner'}
			<div class="step-block" transition:grow>
				<p class="step-q">Who Will Pick Up Completed Sheets?</p>
				<div class="chip-row">
					{#each choices.runners as r (r.key)}
						<button
							type="button"
							class="key next-key"
							aria-pressed={collectorKind === 'choice' && collectorValue === `runner:${r.key}`}
							onclick={() => {
								collectorKind = 'choice';
								collectorValue = `runner:${r.key}`;
								collectorLabel = r.name;
							}}
						>
							{r.name}
						</button>
					{/each}
					{#each choices.team as m (m.email)}
						<button
							type="button"
							class="key next-key"
							aria-pressed={collectorKind === 'choice' && collectorValue === `team:${m.email}`}
							onclick={() => {
								collectorKind = 'choice';
								collectorValue = `team:${m.email}`;
								collectorLabel = m.name;
							}}
						>
							{m.name}
						</button>
					{/each}
					<button
						type="button"
						class="key next-key"
						aria-pressed={collectorKind === 'other'}
						onclick={() => {
							collectorKind = 'other';
							collectorValue = '';
							collectorLabel = '';
						}}
					>
						Someone Else
					</button>
				</div>

				{#if collectorKind === 'other'}
					<div class="field-col" transition:grow>
						<label for={`pc-who-${uid}`}>Collector’s Full Name</label>
						<input
							id={`pc-who-${uid}`}
							type="text"
							bind:value={customCollector}
							placeholder="Full name"
							required
						/>
					</div>
				{/if}

				{#if hasCollector}
					<div class="field-col" transition:grow>
						<label for={`pc-pickup-where-${uid}`}>Pickup Location</label>
						<input
							id={`pc-pickup-where-${uid}`}
							type="text"
							bind:value={customWhere}
							placeholder="Address or meeting location"
						/>
					</div>
				{/if}
			</div>
		{:else if way === 'dropoff'}
			<div class="step-block" transition:grow>
				<p class="step-q">Where Will {name} Drop Off Completed Sheets?</p>
				<div class="chip-row">
					{#each choices.spots as spot (spot)}
						<button
							type="button"
							class="key next-key"
							aria-pressed={spotKind === 'spot' && chosenSpot === spot}
							onclick={() => {
								spotKind = 'spot';
								chosenSpot = spot;
							}}
						>
							{spot}
						</button>
					{/each}
					<button
						type="button"
						class="key next-key"
						aria-pressed={spotKind === 'other'}
						onclick={() => {
							spotKind = 'other';
							chosenSpot = '';
						}}
					>
						Another Location
					</button>
				</div>

				{#if spotKind === 'other'}
					<div class="field-col" transition:grow>
						<label for={`pc-drop-where-${uid}`}>Drop-Off Location</label>
						<input
							id={`pc-drop-where-${uid}`}
							type="text"
							bind:value={customWhere}
							placeholder="Location or address"
							required
						/>
					</div>
				{/if}
			</div>
		{/if}

		{#if hasWhere}
			<div class="step-block" transition:grow>
				<p class="step-q">Which Day?</p>
				{#if dayChips.length > 0}
					<div class="chip-row">
						{#each dayChips as chip (chip.iso)}
							<button
								type="button"
								class="key next-key"
								aria-pressed={day === chip.iso}
								onclick={() => {
									day = chip.iso;
								}}
							>
								{chip.label}
							</button>
						{/each}
					</div>
				{/if}
				<div class="field-col">
					<label for={`pc-day-${uid}`}>Collection Date</label>
					<div class="unit-row">
						<input
							id={`pc-day-${uid}`}
							type="date"
							min={choices.today || undefined}
							bind:value={day}
							required
						/>
						{#if day}
							<span class="quiet">{dayWithWeekday(day)}</span>
						{/if}
					</div>
				</div>
			</div>
		{/if}

		{#if readyToSave}
			<div class="step-block" transition:grow>
				<SaveForm
					save="planCompleted"
					fields={{ booking: form.booking, by: byValue, day, where: whereValue }}
					label={actionLabel}
					primary
					finishes
					{onsaved}
				/>
			</div>
		{/if}
	{:else}
		<p class="step-q">How Will Completed Sheets Get Back to You?</p>
		<div class="nojs-pair">
			<details class="way-disclosure" use:settle>
				<summary class="key next-key">A Runner Picks Up</summary>
				<div class="way-body">
					<SaveForm
						save="planCompleted"
						fields={{ booking: form.booking }}
						label="Save Runner Pickup Plan"
						primary
						finishes
						{onsaved}
					>
						<div class="field-col">
							<label for={`pc-run-by-${uid}`}>Who Will Pick Up Completed Sheets?</label>
							<select id={`pc-run-by-${uid}`} name="by" required>
								{#if choices.runners.length > 0}
									<optgroup label="Runners">
										{#each choices.runners as r (r.key)}
											<option value={`runner:${r.key}`}>{r.name}</option>
										{/each}
									</optgroup>
								{/if}
								{#if choices.team.length > 0}
									<optgroup label="Team">
										{#each choices.team as m (m.email)}
											<option value={`team:${m.email}`}>{m.name}</option>
										{/each}
									</optgroup>
								{/if}
							</select>
						</div>
						<div class="field-col">
							<label for={`pc-run-where-${uid}`}>Pickup Location</label>
							<input id={`pc-run-where-${uid}`} type="text" name="where" placeholder="Address or meeting location" />
						</div>
						<div class="field-col">
							<label for={`pc-run-day-${uid}`}>Pickup Date</label>
							<input id={`pc-run-day-${uid}`} type="date" name="day" min={choices.today || undefined} value={defaultDay} required />
						</div>
					</SaveForm>
				</div>
			</details>

			<details class="way-disclosure" use:settle>
				<summary class="key next-key">{name} Drops Off</summary>
				<div class="way-body">
					<SaveForm
						save="planCompleted"
						fields={{ booking: form.booking, by: 'volunteer' }}
						label="Save Drop-Off Plan"
						primary
						finishes
						{onsaved}
					>
						<div class="field-col">
							<label for={`pc-vol-where-${uid}`}>Drop-Off Location</label>
							<input
								id={`pc-vol-where-${uid}`}
								type="text"
								name="where"
								value={choices.spots[0] ?? ''}
								list={`pc-spots-${uid}`}
								required
							/>
							{#if choices.spots.length > 0}
								<datalist id={`pc-spots-${uid}`}>
									{#each choices.spots as spot (spot)}
										<option value={spot}></option>
									{/each}
								</datalist>
							{/if}
						</div>
						<div class="field-col">
							<label for={`pc-vol-day-${uid}`}>Drop-Off Date</label>
							<input id={`pc-vol-day-${uid}`} type="date" name="day" min={choices.today || undefined} value={defaultDay} required />
						</div>
					</SaveForm>
				</div>
			</details>
		</div>
	{/if}
</div>

<style>
	.plan-completed {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		width: 100%;
	}
	.step-block {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
		width: 100%;
	}
	.step-q {
		font-weight: 600;
		color: var(--text-strong);
	}
	.chip-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.chip-row button[aria-pressed='true'] {
		background: var(--next-fill);
		color: var(--next-on-fill);
		border-color: var(--next-fill-edge);
		box-shadow: none;
	}
	.field-col {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-1);
		min-width: 0;
		max-width: 100%;
	}
	.field-col label {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-strong);
	}
	.unit-row {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.nojs-pair {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-2) var(--space-3);
		width: 100%;
	}
	details.way-disclosure {
		min-width: 0;
		max-width: 100%;
	}
	details.way-disclosure[open] {
		flex: 1 1 100%;
		width: 100%;
	}
	details.way-disclosure > summary.key {
		list-style: none;
		width: fit-content;
		background: var(--surface);
		background-image: none;
		box-shadow: none;
	}
	details.way-disclosure > summary.key::-webkit-details-marker {
		display: none;
	}
	details.way-disclosure > summary.key::after {
		content: none;
	}
	.way-body {
		padding-top: var(--space-3);
	}
</style>
