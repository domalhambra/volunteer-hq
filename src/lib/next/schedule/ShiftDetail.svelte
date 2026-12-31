<script lang="ts">
	import SaveForm from '../SaveForm.svelte';
	import TaskFormView from '../forms/TaskFormView.svelte';
	import { settle } from '../settle';
	import type { Choices, Saved } from '../saves';
	import type { Task } from '../types';
	import { END_OPTIONS, START_OPTIONS } from './times';
	import type { ScheduleShift } from './types';

	let {
		shift,
		canEdit,
		choices,
		onclose
	}: {
		shift: ScheduleShift;
		canEdit: boolean;
		choices?: Choices;
		onclose?: () => void;
	} = $props();

	let editStart = $state('');
	let editEnd = $state('');
	let confirmTimeTell = $state(false);
	let lastShiftKey = $state('');

	$effect(() => {
		if (shift.key !== lastShiftKey) {
			lastShiftKey = shift.key;
			editStart = shift.start;
			editEnd = shift.end;
			confirmTimeTell = false;
		}
	});

	function possessive(name: string): string {
		return /s$/i.test(name) ? `${name}’` : `${name}’s`;
	}

	function joinNames(names: readonly string[]): string {
		if (names.length === 0) return '';
		if (names.length === 1) return names[0];
		if (names.length === 2) return `${names[0]} and ${names[1]}`;
		return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
	}

	const bookedNames = $derived(shift.bookings.map((b) => b.name));
	const bookedList = $derived(joinNames(bookedNames));
	const timeChanged = $derived(editStart !== shift.start || editEnd !== shift.end);
	const needsTimeConfirm = $derived(bookedNames.length > 0 && timeChanged);

	// Minimal Task object so `TaskFormView` renders the shared `FillShiftForm`.
	const fillTask = $derived<Task>({
		id: `schedule_fill_${shift.key}`,
		who: null,
		title: `Find someone for ${shift.dateWords}, ${shift.timeWords}`,
		sub: `${shift.placeName}`,
		step: null,
		action: 'Find Someone',
		finishes: false,
		facts: [],
		note: null,
		handOff: null,
		form: shift.fillShiftForm
	});

	function handleSaved(_done: Saved) {
		confirmTimeTell = false;
	}
</script>

<div class="shift-detail">
	<div class="detail-head">
		<div class="detail-title">
			{#if shift.isPriority}
				<span class="pri-badge"><span aria-hidden="true">★</span> Priority Shift</span>
			{/if}
			<a class="place-head-link" href={shift.placeHref}>{shift.placeName}</a>
			<span class="detail-when">{shift.dateWords}, {shift.timeWords}</span>
			<span class="quiet detail-spots">{shift.bookedRatioWords} ({shift.openSpotsWords})</span>
		</div>
		{#if onclose}
			<button type="button" class="key next-key close-btn" onclick={onclose}>Close Shift</button>
		{/if}
	</div>

	{#if !shift.placeBookable}
		<p class="quiet detail-note">
			{shift.placeName} is off the schedule, so volunteers cannot see open spots.
		</p>
	{/if}

	<section class="detail-block" aria-label="Volunteers Going">
		<h4 class="block-heading">Who Is Going</h4>
		{#if shift.bookings.length === 0}
			<p class="quiet detail-note">
				{shift.leftEmpty ? 'Shift left empty on purpose.' : 'Nobody is booked yet.'}
			</p>
		{:else}
			<ul class="going-list">
				{#each shift.bookings as b (b.bookingKey)}
					<li class="going-row">
						<div class="going-info">
							<a class="going-name" href={b.href}>{b.name}</a>
							<p class="going-meta quiet">{b.stepWords}</p>
							<p class="going-meta" class:needs-sheets={!b.hasSheets && !shift.isPast}>
								{b.sheetsSummary}
								{#if b.taskTitle}
									<span class="quiet"> · Next Task: {b.taskTitle}</span>
								{/if}
							</p>
						</div>
						{#if !shift.isPast && canEdit}
							<details class="confirm-fold" use:settle>
								<summary class="key next-key cancel-trigger">Cancel the Shift</summary>
								<div class="confirm-box">
									<p class="confirm-words">
										No email goes out, so tell {b.name} yourself.
									</p>
									<SaveForm
										save="cancelBooking"
										fields={{ booking: b.bookingKey }}
										label={`Cancel ${possessive(b.name)} Shift`}
										onsaved={handleSaved}
									/>
								</div>
							</details>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	{#if !shift.isPast && canEdit && shift.openSpots > 0}
		<section class="detail-block" aria-label="Find Someone">
			<details class="find-fold" use:settle>
				<summary class="key next-primary find-trigger">
					<span class="when-closed">Find Someone</span>
					<span class="when-open">Close Volunteer List</span>
				</summary>
				<div class="find-body">
					<TaskFormView task={fillTask} {choices} onsaved={handleSaved} />
				</div>
			</details>
		</section>
	{/if}

	{#if !shift.isPast && canEdit}
		<section class="detail-block edits-block" aria-label="Edit the Shift">
			<h4 class="block-heading">Edit the Shift</h4>

			<div class="edits-row">
				<div class="edit-group">
					<span class="edit-lbl">Spots</span>
					<div class="spots-controls">
						<SaveForm
							save="shiftSpots"
							fields={{ shift: shift.key, spots: String(Math.max(1, shift.spots - 1)) }}
							label="− Spot"
							disabled={shift.spots <= Math.max(1, shift.bookedCount)}
							onsaved={handleSaved}
						/>
						<span class="spots-readout">{shift.bookedRatioWords}</span>
						<SaveForm
							save="shiftSpots"
							fields={{ shift: shift.key, spots: String(Math.min(50, shift.spots + 1)) }}
							label="+ Spot"
							disabled={shift.spots >= 50}
							onsaved={handleSaved}
						/>
					</div>
				</div>

				<div class="edit-group">
					<span class="edit-lbl">Priority</span>
					<SaveForm
						save="shiftPriority"
						fields={{ shift: shift.key, on: shift.shiftPriority ? '0' : '1' }}
						label={shift.shiftPriority ? '★ Remove Priority Star' : '☆ Make Priority Shift'}
						onsaved={handleSaved}
					/>
					{#if shift.placePriority && !shift.shiftPriority}
						<p class="quiet edit-hint">{shift.placeName} is a priority location.</p>
					{/if}
				</div>

				{#if shift.bookedCount === 0}
					<div class="edit-group">
						<span class="edit-lbl">Empty Shift</span>
						<SaveForm
							save="leaveEmpty"
							fields={{ shift: shift.key, on: shift.leftEmpty ? '0' : '1' }}
							label={shift.leftEmpty ? 'Show Open Shift Again' : 'Leave Shift Empty'}
							onsaved={handleSaved}
						/>
					</div>
				{/if}
			</div>

			<details class="time-fold" use:settle>
				<summary class="key next-key time-trigger">Edit Time ({shift.timeWords})</summary>
				<div class="time-panel">
					<SaveForm
						save="shiftTime"
						fields={{ shift: shift.key }}
						label="Save Time"
						primary
						disabled={!timeChanged || editEnd <= editStart || (needsTimeConfirm && !confirmTimeTell)}
						onsaved={handleSaved}
					>
						<div class="time-pickers">
							<div class="time-field">
								<label for={`start-${shift.key}`}>Start</label>
								<select id={`start-${shift.key}`} name="start" bind:value={editStart}>
									{#each START_OPTIONS as opt (opt.value)}
										<option value={opt.value}>{opt.label}</option>
									{/each}
								</select>
							</div>
							<div class="time-field">
								<label for={`end-${shift.key}`}>End</label>
								<select id={`end-${shift.key}`} name="end" bind:value={editEnd}>
									{#each END_OPTIONS as opt (opt.value)}
										<option value={opt.value}>{opt.label}</option>
									{/each}
								</select>
							</div>
						</div>

						{#if editEnd <= editStart}
							<p class="time-err" role="alert">The end time must be after the start time.</p>
						{/if}

						{#if bookedNames.length > 0}
							<div class="tell-warn">
								<p>
									{bookedList}
									{bookedNames.length === 1 ? 'is' : 'are'} booked for {shift.timeWords}. Saving sends no email,
									so tell {bookedList} yourself.
								</p>
								{#if timeChanged}
									<label class="tell-check">
										<input type="checkbox" bind:checked={confirmTimeTell} />
										<span>I will tell {bookedList} about the new time</span>
									</label>
								{/if}
							</div>
						{:else}
							<p class="quiet edit-hint">Nobody is booked for the shift yet. Saving sends no email.</p>
						{/if}
					</SaveForm>
				</div>
			</details>
		</section>
	{/if}
</div>

<style>
	.shift-detail {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding: var(--space-3) var(--space-4);
		background: var(--surface);
		border-radius: var(--radius);
	}
	.detail-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.detail-title {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-3);
	}
	.place-head-link {
		font-weight: 600;
		font-size: var(--fs-body);
	}
	.detail-when {
		font-weight: 600;
	}
	.detail-spots {
		font-size: var(--fs-label);
	}
	.pri-badge {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		padding: 0 var(--space-2);
		background: var(--next-gold);
		color: var(--next-on-gold);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.close-btn {
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
	}
	.detail-note {
		margin: 0;
		font-size: var(--fs-label);
	}
	.detail-block {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding-top: var(--space-3);
		border-top: 1px solid var(--next-row);
	}
	.block-heading {
		margin: 0;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.going-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.going-row {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-2) var(--space-4);
	}
	.going-info {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		flex: 0 1 26rem;
		min-width: 0;
	}
	.going-name {
		font-weight: 600;
	}
	.going-meta {
		margin: 0;
		font-size: var(--fs-label);
	}
	.needs-sheets {
		font-weight: 600;
		color: var(--text);
	}
	details.confirm-fold > summary.cancel-trigger,
	details.find-fold > summary.find-trigger,
	details.time-fold > summary.time-trigger {
		list-style: none;
		background-image: none;
		box-shadow: none;
		width: fit-content;
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		text-decoration: none;
	}
	details.find-fold[open] > summary.find-trigger {
		background: var(--next-action);
		color: var(--next-on-action);
		border-color: var(--next-action);
		box-shadow: none;
	}
	details.confirm-fold[open] > summary.cancel-trigger,
	details.time-fold[open] > summary.time-trigger {
		background: var(--surface-raised);
		color: var(--text);
		border-color: var(--text);
		box-shadow: none;
	}
	details.confirm-fold > summary::-webkit-details-marker,
	details.find-fold > summary::-webkit-details-marker,
	details.time-fold > summary::-webkit-details-marker {
		display: none;
	}
	details.confirm-fold > summary::after,
	details.find-fold > summary::after,
	details.time-fold > summary::after {
		content: none;
		display: none;
	}
	details.find-fold:not([open]) > summary .when-open,
	details.find-fold:global([data-shutting='yes']) > summary .when-open {
		display: none;
	}
	details.find-fold[open]:not([data-shutting='yes']) > summary .when-closed {
		display: none;
	}
	.confirm-box {
		margin-top: var(--space-2);
		padding: var(--space-3);
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
		max-width: 24rem;
	}
	.confirm-words {
		margin: 0;
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.find-body {
		margin-top: var(--space-2);
		padding: var(--space-3);
		background: var(--surface-raised);
		border: 1px solid var(--next-row);
		border-radius: var(--radius-key);
	}
	.edits-row {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-3) var(--space-6);
	}
	.edit-group {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-1);
	}
	.edit-lbl {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.spots-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.spots-readout {
		font-size: var(--fs-label);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.edit-hint {
		margin: 0;
		font-size: var(--fs-label);
	}
	.time-panel {
		margin-top: var(--space-2);
		padding: var(--space-3);
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		max-width: 34rem;
	}
	.time-pickers {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: flex-end;
	}
	.time-field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.time-field label {
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.time-err {
		margin: 0;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--danger);
	}
	.tell-warn {
		padding: var(--space-2) var(--space-3);
		background: var(--next-sand);
		border-radius: var(--radius-key);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		font-size: var(--fs-label);
	}
	.tell-warn p {
		margin: 0;
		font-weight: 600;
	}
	.tell-check {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		cursor: pointer;
	}
</style>
