<script lang="ts">
	import type { Saved, TaskForm } from '../saves';
	import type { Part, Profile, Task } from '../types';
	import TaskFormView from '../forms/TaskFormView.svelte';

	let {
		form,
		profile = null,
		part = null,
		onsaved
	}: {
		form: TaskForm;
		profile?: Profile | null;
		part?: Part | null;
		onsaved?: (done: Saved) => void;
	} = $props();

	const ACTION_FOR: Record<TaskForm['kind'], string> = {
		report: 'Save Signature Report',
		contact: 'Email or Book',
		planBlank: 'Choose Pickup or Delivery',
		blankReceived: 'Confirm Blank Sheets Arrived',
		planCompleted: 'Choose Pickup or Hand-Off',
		completedReceived: 'I Have the Sheets',
		count: 'Save the Count',
		checkResult: 'Enter Result',
		fillShift: 'Find Someone'
	};

	const task = $derived.by<Task>(() => {
		const existing = profile?.next.find(
			(t) =>
				t.form &&
				t.form.kind === form.kind &&
				('booking' in t.form && 'booking' in form ? t.form.booking === form.booking : true)
		);
		if (existing) return existing;
		return {
			id: `part_${part?.id ?? form.kind}`,
			who: profile?.who ?? null,
			title: part?.title ?? '',
			sub: part?.summary ?? '',
			step: profile?.step ?? null,
			action: ACTION_FOR[form.kind],
			finishes: form.kind === 'blankReceived' || form.kind === 'completedReceived',
			facts: part?.lines ?? [],
			note: null,
			handOff: null,
			form
		};
	});
</script>

<div class="part-form" data-part-form={form.kind}>
	<TaskFormView {task} {onsaved} />
</div>

<style>
	.part-form {
		padding: var(--space-3);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
	}
	.part-form:has(:global(.saved)) :global(:not(.saved):not(:has(.saved)):not(.saved *)) {
		display: none;
	}
	.part-form:has(:global(.saved)) :global(:has(.saved)) {
		padding: 0;
		margin: 0;
		background: transparent;
		border: 0;
		width: 100%;
	}
</style>
