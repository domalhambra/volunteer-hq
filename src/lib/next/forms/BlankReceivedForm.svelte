<script lang="ts">
	import type { Choices, Saved, TaskForm } from '../saves';
	import type { Task } from '../types';
	import SaveForm from '../SaveForm.svelte';
	import { dayWithWeekday } from './dates';

	let {
		task,
		form,
		choices,
		onsaved
	}: {
		task: Task;
		form: Extract<TaskForm, { kind: 'blankReceived' }>;
		choices: Choices;
		onsaved?: (done: Saved) => void;
	} = $props();

	let day = $state('');
	$effect(() => {
		if (!day && choices.today) day = choices.today;
	});

	const uid = $derived(form.booking.replace(/[^a-zA-Z0-9_-]/g, '_'));
	const dayValue = $derived(day || choices.today);
</script>

<div class="short-form">
	<SaveForm
		save="blankReceived"
		fields={{ booking: form.booking }}
		label={task.action || 'Confirm Blank Sheets Arrived'}
		primary
		finishes
		{onsaved}
	>
		<div class="date-col">
			<label for={`blank-rec-${uid}`}>Date Blank Sheets Arrived</label>
			<div class="date-row">
				<input id={`blank-rec-${uid}`} type="date" name="day" value={dayValue} oninput={(e) => (day = e.currentTarget.value)} required />
				{#if dayValue}
					<span class="quiet">{dayWithWeekday(dayValue)}</span>
				{/if}
			</div>
		</div>
	</SaveForm>
</div>

<style>
	.short-form {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
	}
	.date-col {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.date-col label {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-strong);
	}
	.date-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
</style>
