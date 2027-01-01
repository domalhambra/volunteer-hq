<script lang="ts">
	import { onMount } from 'svelte';
	import type { Choices, Saved, TaskForm } from '../saves';
	import type { Task } from '../types';
	import { settle } from '../settle';
	import SaveForm from '../SaveForm.svelte';
	import { daysUpTo, dayWithWeekday } from './dates';
	import { grow } from './motion';

	let {
		task,
		form,
		choices,
		onsaved
	}: {
		task: Task;
		form: Extract<TaskForm, { kind: 'planBlank' }>;
		choices: Choices;
		onsaved?: (done: Saved) => void;
	} = $props();

	let hydrated = $state(false);
	onMount(() => {
		hydrated = true;
	});

	let way = $state<'delivery' | 'pickup' | null>(null);
	let carrierKind = $state<'choice' | 'other' | null>(null);
	let carrierValue = $state('');
	let carrierLabel = $state('');
	let customDeliverer = $state('');

	let spotKind = $state<'spot' | 'other' | null>(null);
	let chosenSpot = $state('');
	let customSpot = $state('');

	let day = $state('');
	let sheets = $state('');

	const name = $derived(task.who?.name ?? 'The Volunteer');
	const uid = $derived(form.booking.replace(/[^a-zA-Z0-9_-]/g, '_'));
	const dayChips = $derived(daysUpTo(choices.today, form.dueDay, 4));
	const minDay = $derived(choices.today && choices.today <= form.dueDay ? choices.today : form.dueDay);
	const defaultDay = $derived(dayChips[0]?.iso ?? form.dueDay);
	const sheetsText = $derived(sheets !== '' ? sheets : String(form.sheets));
	const sheetsCount = $derived(Math.max(1, Number(sheetsText) || form.sheets));

	const byValue = $derived(
		way === 'pickup'
			? 'volunteer'
			: carrierKind === 'other'
				? customDeliverer.trim()
					? `name:${customDeliverer.trim()}`
					: ''
				: carrierValue
	);
	const whoDisplay = $derived(carrierKind === 'other' ? customDeliverer.trim() : carrierLabel);
	const whereValue = $derived(way === 'pickup' ? (spotKind === 'other' ? customSpot.trim() : chosenSpot) : '');

	const step2Done = $derived(way === 'delivery' ? byValue !== '' : way === 'pickup' ? whereValue !== '' : false);
	const step3Done = $derived(step2Done && day !== '');

	const actionLabel = $derived(
		way === 'delivery'
			? `Have ${whoDisplay} Deliver ${sheetsCount} ${sheetsCount === 1 ? 'Blank Sheet' : 'Blank Sheets'}`
			: `Have ${name} Pick Up ${sheetsCount} ${sheetsCount === 1 ? 'Blank Sheet' : 'Blank Sheets'}`
	);

	function pickWay(next: 'delivery' | 'pickup') {
		way = way === next ? null : next;
	}

	function pickCarrier(val: string, label: string) {
		carrierKind = 'choice';
		carrierValue = val;
		carrierLabel = label;
	}

	function pickOtherCarrier() {
		carrierKind = 'other';
		carrierValue = '';
		carrierLabel = '';
	}

	function pickSpot(spot: string) {
		spotKind = 'spot';
		chosenSpot = spot;
	}

	function pickOtherSpot() {
		spotKind = 'other';
		chosenSpot = '';
	}
</script>

<div class="plan-blank">
	{#if hydrated}
		<div class="step-block">
			<p class="step-q">How Will {name} Get Blank Sheets?</p>
			<div class="chip-row">
				<button
					type="button"
					class="key next-key"
					aria-pressed={way === 'delivery'}
					onclick={() => pickWay('delivery')}
				>
					Delivery
				</button>
				<button
					type="button"
					class="key next-key"
					aria-pressed={way === 'pickup'}
					onclick={() => pickWay('pickup')}
				>
					Pickup
				</button>
			</div>
		</div>

		{#if way === 'delivery'}
			<div class="step-block" transition:grow>
				<p class="step-q">Who Will Deliver the Blank Sheets?</p>
				<div class="chip-row">
					{#each choices.runners as r (r.key)}
						<button
							type="button"
							class="key next-key"
							aria-pressed={carrierKind === 'choice' && carrierValue === `runner:${r.key}`}
							onclick={() => pickCarrier(`runner:${r.key}`, r.name)}
						>
							{r.name}
						</button>
					{/each}
					{#each choices.team as m (m.email)}
						<button
							type="button"
							class="key next-key"
							aria-pressed={carrierKind === 'choice' && carrierValue === `team:${m.email}`}
							onclick={() => pickCarrier(`team:${m.email}`, m.name)}
						>
							{m.name}
						</button>
					{/each}
					<button
						type="button"
						class="key next-key"
						aria-pressed={carrierKind === 'other'}
						onclick={pickOtherCarrier}
					>
						Someone Else
					</button>
				</div>

				{#if carrierKind === 'other'}
					<div class="field-col" transition:grow>
						<label for={`pb-who-${uid}`}>Deliverer’s Full Name</label>
						<input
							id={`pb-who-${uid}`}
							type="text"
							bind:value={customDeliverer}
							placeholder="Full name"
							required
						/>
					</div>
				{/if}
			</div>
		{:else if way === 'pickup'}
			<div class="step-block" transition:grow>
				<p class="step-q">Where Will {name} Pick Up Blank Sheets?</p>
				<div class="chip-row">
					{#each choices.spots as spot (spot)}
						<button
							type="button"
							class="key next-key"
							aria-pressed={spotKind === 'spot' && chosenSpot === spot}
							onclick={() => pickSpot(spot)}
						>
							{spot}
						</button>
					{/each}
					<button
						type="button"
						class="key next-key"
						aria-pressed={spotKind === 'other'}
						onclick={pickOtherSpot}
					>
						Another Location
					</button>
				</div>

				{#if spotKind === 'other'}
					<div class="field-col" transition:grow>
						<label for={`pb-where-${uid}`}>Pickup Location</label>
						<input
							id={`pb-where-${uid}`}
							type="text"
							bind:value={customSpot}
							placeholder="Location or address"
							required
						/>
					</div>
				{/if}
			</div>
		{/if}

		{#if step2Done}
			<div class="step-block" transition:grow>
				<p class="step-q">Which Day? (By {dayWithWeekday(form.dueDay)})</p>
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
					<label for={`pb-day-${uid}`}>Handoff Date</label>
					<div class="unit-row">
						<input
							id={`pb-day-${uid}`}
							type="date"
							min={minDay}
							max={form.dueDay}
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

		{#if step3Done}
			<div class="step-block" transition:grow>
				<SaveForm
					save="planBlank"
					fields={{ booking: form.booking, by: byValue, day, where: whereValue }}
					label={actionLabel}
					primary
					finishes
					{onsaved}
				>
					<div class="field-col">
						<label for={`pb-sheets-${uid}`}>How Many Blank Sheets?</label>
						<div class="unit-row">
							<input
								id={`pb-sheets-${uid}`}
								name="sheets"
								type="number"
								inputmode="numeric"
								min="1"
								max="500"
								value={sheetsText}
								oninput={(e) => (sheets = e.currentTarget.value)}
								required
							/>
							<span class="quiet">blank sheets</span>
						</div>
					</div>
				</SaveForm>
			</div>
		{/if}
	{:else}
		<p class="step-q">How Will {name} Get Blank Sheets?</p>
		<div class="nojs-pair">
			<details class="way-disclosure" use:settle>
				<summary class="key next-key">Delivery</summary>
				<div class="way-body">
					<SaveForm
						save="planBlank"
						fields={{ booking: form.booking, where: '' }}
						label="Save Blank Sheets Delivery"
						primary
						finishes
						{onsaved}
					>
						<div class="field-col">
							<label for={`pb-del-by-${uid}`}>Who Will Deliver Blank Sheets?</label>
							<select id={`pb-del-by-${uid}`} name="by" required>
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
							<label for={`pb-del-day-${uid}`}>Delivery Date (By {dayWithWeekday(form.dueDay)})</label>
							<input id={`pb-del-day-${uid}`} type="date" name="day" min={minDay} max={form.dueDay} value={defaultDay} required />
						</div>
						<div class="field-col">
							<label for={`pb-del-sheets-${uid}`}>Blank Sheets</label>
							<input id={`pb-del-sheets-${uid}`} type="number" inputmode="numeric" name="sheets" min="1" max="500" value={form.sheets} required />
						</div>
					</SaveForm>
				</div>
			</details>

			<details class="way-disclosure" use:settle>
				<summary class="key next-key">Pickup</summary>
				<div class="way-body">
					<SaveForm
						save="planBlank"
						fields={{ booking: form.booking, by: 'volunteer' }}
						label="Save Blank Sheets Pickup"
						primary
						finishes
						{onsaved}
					>
						<div class="field-col">
							<label for={`pb-pick-where-${uid}`}>Pickup Location</label>
							<input
								id={`pb-pick-where-${uid}`}
								type="text"
								name="where"
								value={choices.spots[0] ?? ''}
								list={`pb-spots-${uid}`}
								required
							/>
							{#if choices.spots.length > 0}
								<datalist id={`pb-spots-${uid}`}>
									{#each choices.spots as spot (spot)}
										<option value={spot}></option>
									{/each}
								</datalist>
							{/if}
						</div>
						<div class="field-col">
							<label for={`pb-pick-day-${uid}`}>Pickup Date (By {dayWithWeekday(form.dueDay)})</label>
							<input id={`pb-pick-day-${uid}`} type="date" name="day" min={minDay} max={form.dueDay} value={defaultDay} required />
						</div>
						<div class="field-col">
							<label for={`pb-pick-sheets-${uid}`}>Blank Sheets</label>
							<input id={`pb-pick-sheets-${uid}`} type="number" inputmode="numeric" name="sheets" min="1" max="500" value={form.sheets} required />
						</div>
					</SaveForm>
				</div>
			</details>
		</div>
	{/if}
</div>

<style>
	.plan-blank {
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
