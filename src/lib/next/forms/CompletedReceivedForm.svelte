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
		form: Extract<TaskForm, { kind: 'completedReceived' }>;
		choices: Choices;
		onsaved?: (done: Saved) => void;
	} = $props();

	let day = $state('');
	$effect(() => {
		if (!day && choices.today) day = choices.today;
	});

	const uid = $derived(form.booking.replace(/[^a-zA-Z0-9_-]/g, '_'));
	const dayValue = $derived(day || choices.today);

	const runnerName = $derived(
		task.handOff &&
			task.handOff.sheets === 'completed' &&
			task.handOff.state !== 'done' &&
			task.handOff.to &&
			task.handOff.to !== 'You' &&
			task.handOff.to !== task.who?.name &&
			!/\b(has|picked up)\b/i.test(task.handOff.words)
			? task.handOff.to
			: null
	);
</script>

<div class="short-form">
	<SaveForm
		save="completedReceived"
		fields={{ booking: form.booking }}
		label={task.action || 'I Have the Sheets'}
		primary
		finishes
		{onsaved}
	>
		<div class="date-col">
			<label for={`comp-rec-${uid}`}>Date Completed Sheets Arrived</label>
			<div class="date-row">
				<input id={`comp-rec-${uid}`} type="date" name="day" value={dayValue} oninput={(e) => (day = e.currentTarget.value)} required />
				{#if dayValue}
					<span class="quiet">{dayWithWeekday(dayValue)}</span>
				{/if}
			</div>
		</div>
	</SaveForm>

	{#if runnerName}
		<div class="runner-alt">
			<SaveForm
				save="runnerHas"
				fields={{ booking: form.booking, day: dayValue }}
				label={`${runnerName} Has the Completed Sheets`}
				{onsaved}
			/>
		</div>
	{/if}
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
	.runner-alt {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
</style>
