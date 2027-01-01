<script lang="ts">
	import SaveForm from '../SaveForm.svelte';
	import { settle } from '../settle';
	import type { DayChoice } from '../schedule/types';
	import { findSimilarPlaces, type PlaceNameEntry } from './match';
	import TimesRowsEditor from './TimesRowsEditor.svelte';
	import WeekAfterPreview from './WeekAfterPreview.svelte';
	import { findDraftOverlap, type TimeLineDraft } from './times';

	const WARDS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;
	const QUADRANTS = ['NW', 'NE', 'SE', 'SW'] as const;

	let {
		existingLocations,
		kind = 'place',
		today = '',
		upcomingDays = []
	}: {
		existingLocations: PlaceNameEntry[];
		kind?: 'place' | 'event';
		today?: string;
		upcomingDays?: readonly DayChoice[];
	} = $props();

	const mode = $derived<'weekly' | 'once'>(kind === 'event' ? 'once' : 'weekly');

	function initialLines(): TimeLineDraft[] {
		return [{ sheetId: null, weekdays: [], date: '', start: '', end: '', spots: '2' }];
	}

	let nameValue = $state('');
	let addressValue = $state('');
	let wardValue = $state('');
	let quadrantValue = $state('');
	let notesValue = $state('');
	let confirmDifferent = $state(false);
	let timeLines = $state<TimeLineDraft[]>(initialLines());
	let activeTime = $state<number | null>(0);
	let resetSignal = $state(0);

	const trimmedName = $derived(nameValue.trim());
	const matches = $derived(findSimilarPlaces(nameValue, existingLocations));
	const exactMatch = $derived(matches.find((m) => m.exact) ?? null);
	const similarMatches = $derived(matches.filter((m) => !m.exact));
	const overlapMessage = $derived(findDraftOverlap(mode, timeLines, trimmedName || 'the location'));
	const hasAnyTimeDraft = $derived(
		timeLines.some((l) => Boolean(l.start || l.end || l.weekdays.length > 0 || l.date))
	);

	$effect(() => {
		// Reset the near-match confirmation whenever the typed name changes.
		void trimmedName;
		confirmDifferent = false;
	});

	const submitDisabled = $derived(
		!trimmedName ||
			Boolean(exactMatch) ||
			(similarMatches.length > 0 && !confirmDifferent) ||
			Boolean(overlapMessage)
	);
	const submitLabel = $derived(trimmedName ? `Add ${trimmedName}` : 'Add Location');

	function handleSaved() {
		nameValue = '';
		addressValue = '';
		wardValue = '';
		quadrantValue = '';
		notesValue = '';
		confirmDifferent = false;
		timeLines = initialLines();
		resetSignal += 1;
	}
</script>

<details
	class="add-loc"
	ontoggle={(e) => {
		if (!e.currentTarget.open) resetSignal += 1;
	}}
	use:settle
>
	<summary class="key next-key add-trigger">
		<span class="when-closed">Add a Location</span>
		<span class="when-open">Close Form</span>
	</summary>
	<div class="add-panel" class:has-preview={Boolean(today)}>
		<h2 class="add-heading">{kind === 'event' ? 'Add a One-Off Location' : 'Add a Location'}</h2>
		<div class="add-grid" class:with-preview={Boolean(today)}>
			<div class="add-form-col">
				<SaveForm
					save="addPlace"
					fields={{ kind: kind === 'event' ? 'oneoff' : 'recurring' }}
					label={submitLabel}
					primary
					disabled={submitDisabled}
					onsaved={handleSaved}
				>
					<div class="field">
						<label for="add-place-name">Location Name</label>
						<input
							id="add-place-name"
							name="name"
							type="text"
							autocomplete="off"
							required
							placeholder={kind === 'event' ? 'For example, Winter Fair at Union Square' : 'For example, Elm Street Library'}
							bind:value={nameValue}
						/>
					</div>

					{#if exactMatch}
						<div class="dup-box is-exact" role="alert">
							<p class="dup-title">{exactMatch.name} is already on the schedule.</p>
							<p class="dup-words">
								Open the existing location instead of adding a duplicate.
								<a href={exactMatch.href}>Open {exactMatch.name}</a>
							</p>
						</div>
					{:else if similarMatches.length > 0}
						<div class="dup-box" role="status">
							<p class="dup-title">A location with a similar name is already on the schedule:</p>
							<ul class="dup-list">
								{#each similarMatches as m (m.key)}
									<li>
										<a href={m.href}>{m.name}</a>{#if m.areaLabel}{' '}<span class="quiet">({m.areaLabel})</span>{/if}
									</li>
								{/each}
							</ul>
							<label class="dup-confirm">
								<input type="checkbox" bind:checked={confirmDifferent} />
								<span>Add {trimmedName} as a separate location</span>
							</label>
						</div>
					{/if}

					<div class="field">
						<label for="add-place-address">Address or Where to Meet</label>
						<input
							id="add-place-address"
							name="address"
							type="text"
							autocomplete="off"
							placeholder="For example, By the front steps on Elm Street"
							bind:value={addressValue}
						/>
						<span class="quiet field-hint">One line, shown to volunteers.</span>
					</div>

					<div class="area-row" class:single-col={kind === 'event'}>
						<div class="field">
							<label for="add-place-ward">Ward</label>
							<select id="add-place-ward" name="ward" bind:value={wardValue}>
								<option value="">Choose a Ward</option>
								{#each WARDS as w (w)}
									<option value={`Ward ${w}`}>Ward {w}</option>
								{/each}
							</select>
						</div>
						{#if kind !== 'event'}
							<div class="field">
								<label for="add-place-quadrant">Quadrant</label>
								<select id="add-place-quadrant" name="quadrant" bind:value={quadrantValue}>
									<option value="">Choose a Quadrant</option>
									{#each QUADRANTS as q (q)}
										<option value={q}>{q}</option>
									{/each}
								</select>
							</div>
						{/if}
					</div>

					<div class="field">
						<label for="add-place-notes">Notes</label>
						<textarea
							id="add-place-notes"
							name="notes"
							rows="2"
							placeholder="Parking, foot traffic, or setup notes"
							bind:value={notesValue}
						></textarea>
					</div>

					<div class="add-times-sec">
						<p class="add-times-head">
							{kind === 'event' ? 'Date and Times' : 'Weekly Times (Optional)'}
						</p>
						<TimesRowsEditor
							{mode}
							locationName={trimmedName || 'the location'}
							idPrefix="add-place-times"
							bind:lines={timeLines}
							bind:active={activeTime}
							{upcomingDays}
							{resetSignal}
							optional={kind !== 'event'}
							allowNoJsSpare
						/>
						{#if hasAnyTimeDraft}
							<p class="quiet field-hint">
								Longer times are split into shifts of at most two and a half hours.
							</p>
						{/if}
					</div>
				</SaveForm>
			</div>

			{#if today}
				<WeekAfterPreview
					{mode}
					lines={timeLines}
					{today}
					active={activeTime}
					onpick={(idx) => (activeTime = idx)}
					onlines={(next) => (timeLines = next)}
				/>
			{/if}
		</div>
	</div>
</details>

<style>
	.add-loc {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		min-width: 0;
		max-width: 100%;
	}
	details.add-loc[open] {
		flex: 1 1 100%;
		width: 100%;
	}
	details.add-loc > summary.add-trigger,
	details.add-loc[open] > summary.add-trigger {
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
	details.add-loc > summary.add-trigger:hover,
	details.add-loc[open] > summary.add-trigger:hover {
		background: var(--surface-raised);
		color: var(--text);
		outline: 2px solid var(--focus-ring);
		outline-offset: 1px;
		text-decoration: none;
	}
	details.add-loc > summary.add-trigger::-webkit-details-marker {
		display: none;
	}
	details.add-loc > summary.add-trigger::after {
		content: none;
		display: none;
	}
	details.add-loc:not([open]) > summary.add-trigger .when-open,
	details.add-loc:global([data-shutting='yes']) > summary.add-trigger .when-open {
		display: none;
	}
	details.add-loc[open]:not([data-shutting='yes']) > summary.add-trigger .when-closed {
		display: none;
	}
	.add-panel {
		margin-top: var(--space-3);
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		width: min(100%, 40rem);
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.add-panel.has-preview {
		width: 100%;
	}
	.add-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-4);
		align-items: start;
	}
	@media (min-width: 960px) {
		.add-grid.with-preview {
			grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
			gap: var(--space-6);
		}
	}
	.add-form-col {
		min-width: 0;
	}
	.add-heading {
		margin: 0;
		font-size: var(--fs-h2);
	}
	.add-times-sec {
		width: 100%;
		padding-top: var(--space-2);
		border-top: 1px solid var(--next-row);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.add-times-head {
		margin: 0;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		width: 100%;
		min-width: 0;
	}
	.field label {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
	}
	.field input,
	.field select,
	.field textarea {
		width: 100%;
	}
	.field-hint {
		margin: 0;
		font-size: var(--fs-label);
	}
	.area-row {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-3);
		width: 100%;
	}
	.area-row.single-col {
		grid-template-columns: minmax(0, 1fr);
	}
	.dup-box {
		width: 100%;
		padding: var(--space-3);
		background: var(--limonite-wash);
		border: 1px solid var(--limonite-fill);
		border-radius: var(--radius-key);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.dup-box.is-exact {
		background: var(--danger-wash);
		border-color: var(--danger);
	}
	.dup-title {
		margin: 0;
		font-weight: 600;
		color: var(--text);
	}
	.dup-words {
		margin: 0;
		font-size: var(--fs-label);
	}
	.dup-list {
		margin: 0;
		padding-inline-start: var(--space-4);
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		font-size: var(--fs-label);
	}
	.dup-confirm {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-min);
		font-size: var(--fs-label);
		font-weight: 600;
		cursor: pointer;
	}
	.quiet {
		color: var(--text-muted);
	}
	@media (max-width: 520px) {
		.area-row {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
