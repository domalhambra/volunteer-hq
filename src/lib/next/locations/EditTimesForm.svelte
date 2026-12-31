<script lang="ts">
	import { untrack } from 'svelte';
	import SaveForm from '../SaveForm.svelte';
	import type { DayChoice } from '../schedule/types';
	import TimesRowsEditor from './TimesRowsEditor.svelte';
	import WeekAfterPreview from './WeekAfterPreview.svelte';
	import {
		displacedBookedShifts,
		findDraftOverlap,
		type BookedShiftCheck,
		type TimeLineDraft
	} from './times';
	import type { LocationTimeLine, PlaceTimesStatus } from './types';

	let {
		locationKey,
		kind,
		name,
		today,
		timeLines,
		daysOnly = null,
		upcomingBookedShifts,
		timesStatus,
		upcomingDays = [],
		open = true
	}: {
		locationKey: string;
		kind: 'place' | 'event';
		name: string;
		today: string;
		timeLines: readonly LocationTimeLine[];
		daysOnly?: string | null;
		upcomingBookedShifts: readonly BookedShiftCheck[];
		timesStatus: PlaceTimesStatus;
		upcomingDays?: readonly DayChoice[];
		open?: boolean;
	} = $props();

	const mode = $derived<'weekly' | 'once'>(kind === 'event' ? 'once' : 'weekly');
	const safeId = $derived(locationKey.replace(/[^a-zA-Z0-9_-]/g, '_'));
	const heading = $derived(
		kind === 'event' ? `Edit the Date and Times for ${name}` : `Edit the Weekly Times for ${name}`
	);
	const saveLabel = $derived(
		kind === 'event' ? 'Save the Date and Times' : 'Save the Weekly Times'
	);

	function toDrafts(source: readonly LocationTimeLine[]): TimeLineDraft[] {
		return source.map((l) => ({
			sheetId: l.sheetId,
			weekdays: [...l.weekdays],
			date: l.date ?? '',
			start: l.start,
			end: l.end,
			spots: String(l.spots)
		}));
	}

	// Keep edited draft lines until the server sends a different baseline for this location.
	const baselineKey = $derived(
		JSON.stringify(
			timeLines.map((l) => [l.sheetId, l.weekdays, l.date, l.start, l.end, l.spots])
		)
	);
	let edited = $state<{ key: string; lines: TimeLineDraft[] } | null>(null);
	const lines = $derived(edited && edited.key === baselineKey ? edited.lines : toDrafts(timeLines));

	function updateLines(next: TimeLineDraft[]) {
		edited = { key: baselineKey, lines: next };
	}

	let active = $state<number | null>(null);
	let resetSignal = $state(0);

	$effect(() => {
		if (!open) untrack(() => (resetSignal += 1));
	});

	const overlap = $derived(findDraftOverlap(mode, lines, name));
	const displaced = $derived(displacedBookedShifts(mode, lines, upcomingBookedShifts));
	const submitDisabled = $derived(!timesStatus.canEditTimes || Boolean(overlap));

	function joinList(items: readonly string[]): string {
		if (items.length === 0) return '';
		if (items.length === 1) return items[0];
		if (items.length === 2) return `${items[0]} and ${items[1]}`;
		return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
	}
</script>

<div class="times-editor-box">
	<h3 class="sr">{heading}</h3>

	{#if !timesStatus.canEditTimes && timesStatus.cannotEditWhy}
		<p class="times-note" role="status">{timesStatus.cannotEditWhy}</p>
	{/if}

	<div class="times-grid">
		<WeekAfterPreview
			{mode}
			{lines}
			{today}
			{active}
			onpick={(idx) => (active = idx)}
			onlines={timesStatus.canEditTimes ? updateLines : undefined}
		/>
		<div class="times-form-col">
			<SaveForm
				save="placeTimes"
				fields={{ place: locationKey }}
				label={saveLabel}
				primary
				disabled={submitDisabled}
				onsaved={() => {
					edited = null;
					active = null;
					resetSignal += 1;
				}}
			>
				<TimesRowsEditor
					{mode}
					locationName={name}
					{daysOnly}
					idPrefix={`times-${safeId}`}
					bind:lines={() => lines, updateLines}
					bind:active
					{upcomingDays}
					{resetSignal}
					disabled={!timesStatus.canEditTimes}
				/>

				{#if displaced.length > 0}
					<div class="booked-warn" role="status">
						<p class="booked-warn-title">
							Booked shifts at {name} that no longer fit the new times stay booked:
						</p>
						<ul class="booked-warn-list">
							{#each displaced as sh (sh.shiftKey)}
								<li>
									{joinList(sh.volunteers)} on {sh.dateWords}, {sh.timeWords}
									{sh.volunteers.length === 1 ? ' stays booked.' : ' stay booked.'}
								</li>
							{/each}
						</ul>
					</div>
				{:else if upcomingBookedShifts.length > 0}
					<div class="booked-nojs-note">
						<p class="booked-warn-title">
							Volunteers already booked at {name} keep their shifts if times change or are removed:
						</p>
						<ul class="booked-warn-list">
							{#each upcomingBookedShifts as sh (sh.shiftKey)}
								<li>
									{joinList(sh.volunteers)} on {sh.dateWords}, {sh.timeWords}
									{sh.volunteers.length === 1 ? ' stays booked.' : ' stay booked.'}
								</li>
							{/each}
						</ul>
					</div>
				{/if}
			</SaveForm>
		</div>
	</div>
</div>

<style>
	.times-editor-box {
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.times-note {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		background: var(--next-sand);
		color: var(--next-on-sand);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.times-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-4);
		align-items: start;
	}
	@media (min-width: 960px) {
		.times-grid {
			grid-template-columns: minmax(0, 1fr) minmax(0, 27rem);
			gap: var(--space-6);
		}
	}
	.times-form-col {
		min-width: 0;
	}
	.booked-warn,
	.booked-nojs-note {
		width: 100%;
		padding: var(--space-3);
		background: var(--limonite-wash);
		border: 1px solid var(--limonite-fill);
		border-radius: var(--radius-key);
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		font-size: var(--fs-label);
	}
	:global(.new-look.has-js) .booked-nojs-note {
		display: none;
	}
	.booked-warn-title {
		margin: 0;
		font-weight: 600;
		color: var(--text);
	}
	.booked-warn-list {
		margin: 0;
		padding-inline-start: var(--space-4);
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
</style>
