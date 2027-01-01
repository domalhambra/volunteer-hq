<script lang="ts">
	import type { Choices, Saved, TaskForm } from '../saves';
	import SaveForm from '../SaveForm.svelte';
	import { dayWithWeekday } from './dates';

	let {
		form,
		choices,
		onsaved,
		onsettled
	}: {
		form: Extract<TaskForm, { kind: 'checkResult' }>;
		choices: Choices;
		onsaved?: (done: Saved) => void;
		onsettled?: () => void;
	} = $props();

	let checked = $state('');
	let verified = $state('');
	let day = $state('');

	$effect(() => {
		if (checked === '' && form.waiting > 0) checked = String(form.waiting);
		if (!day && choices.today) day = choices.today;
	});

	const checkedValue = $derived(checked !== '' ? checked : form.waiting > 0 ? String(form.waiting) : '');
	const dayValue = $derived(day || choices.today);
	const checkedNum = $derived(String(checkedValue).trim() === '' ? null : Number(checkedValue));
	const verifiedNum = $derived(String(verified).trim() === '' ? null : Number(verified));
	const overChecked = $derived(
		checkedNum !== null && verifiedNum !== null && Number.isFinite(checkedNum) && Number.isFinite(verifiedNum) && verifiedNum > checkedNum
	);
</script>

<div class="check-form">
	<SaveForm save="checkResult" label="Save Result" primary finishes disabled={overChecked} {onsaved} {onsettled}>
		<div class="field-row">
			<div class="field-col">
				<label for="chk-checked">Counted Signatures Checked</label>
				<div class="unit-row">
					<input
						id="chk-checked"
						name="checked"
						type="number"
						inputmode="numeric"
						min="1"
						required
						value={checkedValue}
						oninput={(e) => (checked = e.currentTarget.value)}
					/>
					<span class="unit">checked</span>
				</div>
				{#if form.waiting > 0}
					<p class="field-note quiet">
						Filled in with {form.waiting.toLocaleString('en-US')} counted {form.waiting === 1 ? 'signature' : 'signatures'} with no result yet.
					</p>
				{/if}
			</div>

			<div class="field-col">
				<label for="chk-verified">Signatures Verified</label>
				<div class="unit-row">
					<input
						id="chk-verified"
						name="verified"
						type="number"
						inputmode="numeric"
						min="0"
						max={checkedNum !== null && Number.isFinite(checkedNum) ? checkedNum : undefined}
						required
						value={verified}
						oninput={(e) => (verified = e.currentTarget.value)}
					/>
					<span class="unit">verified</span>
				</div>
				<p class="field-note quiet">Only valid signatures are added to Verified.</p>
			</div>

			<div class="field-col">
				<label for="chk-day">Result Date</label>
				<div class="unit-row">
					<input
						id="chk-day"
						name="day"
						type="date"
						value={dayValue}
						oninput={(e) => (day = e.currentTarget.value)}
						required
					/>
					{#if dayValue}
						<span class="quiet">{dayWithWeekday(dayValue)}</span>
					{/if}
				</div>
			</div>
		</div>

		{#if overChecked}
			<p class="err" role="alert">Verified signatures cannot be more than checked signatures.</p>
		{/if}
	</SaveForm>
</div>

<style>
	.check-form {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		width: 100%;
	}
	.field-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3) var(--space-4);
		align-items: flex-start;
	}
	.field-col {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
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
		gap: var(--space-2);
	}
	.unit {
		color: var(--text-muted);
	}
	.field-note {
		font-size: var(--fs-label);
		max-width: 24rem;
	}
	.err {
		font-weight: 600;
		color: var(--danger);
	}
</style>
