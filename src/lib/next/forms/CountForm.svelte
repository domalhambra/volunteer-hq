<script lang="ts">
	import type { Saved, TaskForm } from '../saves';
	import type { Task } from '../types';
	import SaveForm from '../SaveForm.svelte';

	let {
		task,
		form,
		onsaved
	}: {
		task: Task;
		form: Extract<TaskForm, { kind: 'count' }>;
		onsaved?: (done: Saved) => void;
	} = $props();

	let signatures = $state('');

	const name = $derived(task.who?.name ?? 'The Volunteer');
	const uid = $derived(form.booking.replace(/[^a-zA-Z0-9_-]/g, '_'));
</script>

<div class="short-form">
	<SaveForm save="count" fields={{ booking: form.booking }} label="Save the Count" primary finishes {onsaved}>
		<div class="field-col">
			<label for={`cnt-${uid}`}>Signatures Counted From {name}</label>
			<div class="unit-row">
				<input
					id={`cnt-${uid}`}
					name="signatures"
					type="number"
					inputmode="numeric"
					min="0"
					max="9999"
					required
					bind:value={signatures}
				/>
				<span class="unit">signatures</span>
			</div>
			{#if form.reported !== null}
				<p class="quiet">{name} reported {form.reported} {form.reported === 1 ? 'signature' : 'signatures'}.</p>
			{/if}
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
	.field-col {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.field-col label {
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--text-strong);
	}
	.unit-row {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}
	.unit {
		color: var(--text-muted);
	}
</style>
