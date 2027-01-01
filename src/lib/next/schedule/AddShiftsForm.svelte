<script lang="ts">
	import { untrack } from 'svelte';
	import SaveForm from '../SaveForm.svelte';
	import { settle } from '../settle';
	import { END_OPTIONS, START_OPTIONS } from './times';
	import type { DayChoice, PlaceChoice } from './types';

	let {
		places,
		upcomingDays
	}: {
		places: PlaceChoice[];
		upcomingDays: DayChoice[];
	} = $props();

	// With one location to choose from, it is chosen. No day is ticked
	// for anyone: a ticked day nobody chose would add a shift nobody asked for.
	const only = untrack(() => (places.length === 1 ? places[0] : null));
	let placeKey = $state(only?.key ?? '');
	let selectedDays = $state<string[]>(only?.kind === 'event' && only.eventDate ? [only.eventDate] : []);
	let start = $state('10:00');
	let end = $state('12:00');
	let spots = $state(2);

	const selectedPlace = $derived(places.find((p) => p.key === placeKey) ?? null);

	// For a one-day event, keep only that event's date selectable.
	const availableDays = $derived.by(() => {
		if (selectedPlace?.kind === 'event' && selectedPlace.eventDate) {
			const match = upcomingDays.find((d) => d.iso === selectedPlace.eventDate);
			return match ? [match] : [{ iso: selectedPlace.eventDate, label: selectedPlace.eventDate, shortLabel: selectedPlace.eventDate }];
		}
		return upcomingDays;
	});

	function onPlaceChange(nextKey: string) {
		const wasEvent = selectedPlace?.kind === 'event';
		placeKey = nextKey;
		const pl = places.find((p) => p.key === nextKey);
		if (pl?.kind === 'event' && pl.eventDate) selectedDays = [pl.eventDate];
		else if (wasEvent) selectedDays = [];
	}

	function toggleDay(iso: string, checked: boolean) {
		if (checked) {
			if (!selectedDays.includes(iso)) selectedDays = [...selectedDays, iso].sort();
		} else {
			selectedDays = selectedDays.filter((d) => d !== iso);
		}
	}

	const submitLabel = $derived.by(() => {
		const count = selectedDays.length;
		const placeName = selectedPlace?.name ?? '';
		if (placeName && count > 0) {
			return `Add ${count} ${count === 1 ? 'Shift' : 'Shifts'} at ${placeName}`;
		}
		if (placeName) return `Add Shifts at ${placeName}`;
		if (count > 0) return `Add ${count} ${count === 1 ? 'Shift' : 'Shifts'}`;
		return 'Add Shifts';
	});
</script>

<details class="add-shifts" use:settle>
	<summary class="key next-key add-trigger">
		<span class="when-closed">Add Shifts</span>
		<span class="when-open">Close Form</span>
	</summary>
	<div class="add-panel">
		<h2 class="add-heading">Add Shifts</h2>
		<SaveForm save="addShift" label={submitLabel} primary>
			<div class="field">
				<label for="add-shift-place">Location</label>
				<select
					id="add-shift-place"
					name="place"
					required
					value={placeKey}
					onchange={(e) => onPlaceChange((e.currentTarget as HTMLSelectElement).value)}
				>
					<option value="">Choose a Location</option>
					{#each places as pl (pl.key)}
						<option value={pl.key}>{pl.name}</option>
					{/each}
				</select>
			</div>

			<fieldset class="days-fieldset">
				<legend>Days</legend>
				<p class="quiet field-hint">Pick one or more days. Each checked day adds a shift at the same time.</p>
				<div class="days-grid">
					{#each availableDays as d (d.iso)}
						{@const isChecked = selectedDays.includes(d.iso)}
						<label class="day-choice" class:is-picked={isChecked}>
							<input
								type="checkbox"
								name="day"
								value={d.iso}
								checked={isChecked}
								onchange={(e) => toggleDay(d.iso, (e.currentTarget as HTMLInputElement).checked)}
							/>
							<span>{d.shortLabel}</span>
						</label>
					{/each}
				</div>
			</fieldset>

			<div class="time-row">
				<div class="field">
					<label for="add-shift-start">Start</label>
					<select id="add-shift-start" name="start" bind:value={start}>
						{#each START_OPTIONS as opt (opt.value)}
							<option value={opt.value}>{opt.label}</option>
						{/each}
					</select>
				</div>
				<div class="field">
					<label for="add-shift-end">End</label>
					<select id="add-shift-end" name="end" bind:value={end}>
						{#each END_OPTIONS as opt (opt.value)}
							<option value={opt.value}>{opt.label}</option>
						{/each}
					</select>
				</div>
				<div class="field spots-field">
					<label for="add-shift-spots">Volunteers Needed</label>
					<input
						id="add-shift-spots"
						name="spots"
						type="number"
						inputmode="numeric"
						min="1"
						max="50"
						bind:value={spots}
					/>
				</div>
			</div>
		</SaveForm>
	</div>
</details>

<style>
	.add-shifts {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		min-width: 0;
		max-width: 100%;
	}
	/* Stretched, so the panel is as wide as the page and not as its longest location name. */
	details.add-shifts[open] {
		flex: 1 1 100%;
		width: 100%;
		align-items: stretch;
	}
	details.add-shifts > summary.add-trigger {
		align-self: flex-start;
	}
	details.add-shifts > summary.add-trigger,
	details.add-shifts[open] > summary.add-trigger {
		list-style: none;
		background: var(--surface-raised);
		background-image: none;
		color: var(--text);
		border: 1px solid var(--border);
		box-shadow: none;
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-4);
		text-decoration: none;
	}
	details.add-shifts > summary.add-trigger:hover,
	details.add-shifts[open] > summary.add-trigger:hover {
		background: var(--surface-raised);
		color: var(--text);
		outline: 2px solid var(--focus-ring);
		outline-offset: 1px;
		text-decoration: none;
	}
	details.add-shifts > summary.add-trigger::-webkit-details-marker {
		display: none;
	}
	details.add-shifts > summary.add-trigger::after {
		content: none;
		display: none;
	}
	details.add-shifts:not([open]) > summary.add-trigger .when-open,
	details.add-shifts:global([data-shutting='yes']) > summary.add-trigger .when-open {
		display: none;
	}
	details.add-shifts[open]:not([data-shutting='yes']) > summary.add-trigger .when-closed {
		display: none;
	}
	.add-panel {
		margin-top: var(--space-3);
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		width: min(100%, 48rem);
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.add-heading {
		margin: 0;
		font-size: var(--fs-h2);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}
	.field label,
	.days-fieldset legend {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
		flex-basis: auto;
	}
	.days-fieldset {
		border: 0;
		padding: 0;
		margin: 0;
		display: grid;
		gap: var(--space-2);
		width: 100%;
	}
	.field-hint {
		font-size: var(--fs-label);
		margin: 0;
	}
	.days-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
		grid-auto-rows: auto;
		align-items: center;
		gap: var(--space-2);
	}
	.day-choice {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-2);
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 400;
		line-height: 1.2;
		cursor: pointer;
	}
	.day-choice.is-picked {
		border-color: var(--next-action);
		background: var(--azurite-wash);
		font-weight: 600;
	}
	.day-choice input {
		margin: 0;
		width: auto;
		height: auto;
		min-height: 0;
		flex: none;
	}
	.time-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: flex-end;
	}
	.spots-field input {
		width: 6rem;
	}
</style>
