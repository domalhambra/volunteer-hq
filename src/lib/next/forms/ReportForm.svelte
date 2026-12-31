<script lang="ts">
	import type { Saved, TaskForm } from '../saves';
	import type { Task } from '../types';
	import { answers } from '../settle';
	import SaveForm from '../SaveForm.svelte';
	import { grow } from './motion';

	let {
		task,
		form,
		onsaved
	}: {
		task: Task;
		form: Extract<TaskForm, { kind: 'report' }>;
		onsaved?: (done: Saved) => void;
	} = $props();

	let signatures = $state('');
	let sheets = $state('');
	let asking = $state(false);
	let sigInput: HTMLInputElement | undefined = $state();

	const name = $derived(task.who?.name ?? 'The Volunteer');
	const parseWhole = (v: string | number | null | undefined): number | null => {
		const s = v == null ? '' : String(v).trim();
		if (s === '') return null;
		const n = Number(s);
		return Number.isInteger(n) ? n : null;
	};
	const sigNum = $derived(parseWhole(signatures));
	const sheetsNum = $derived(parseWhole(sheets));
	const needsConfirm = $derived(
		sigNum !== null &&
			sigNum > 0 &&
			(sigNum < 10 || (sheetsNum !== null && sigNum === sheetsNum))
	);
	const uid = $derived(form.booking.replace(/[^a-zA-Z0-9_-]/g, '_'));

	function interceptSubmit(e: SubmitEvent) {
		if (!needsConfirm || asking) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		asking = true;
	}

	function editNumber() {
		asking = false;
		requestAnimationFrame(() => {
			sigInput?.focus();
			sigInput?.select();
		});
	}
</script>

{#snippet numberFields()}
	<div class="field-row">
		<div class="field-col">
			<label for={`rep-sig-${uid}`}>Signatures Reported</label>
			<div class="unit-row">
				<input
					bind:this={sigInput}
					id={`rep-sig-${uid}`}
					name="signatures"
					type="number"
					inputmode="numeric"
					min="0"
					max="999"
					required
					value={signatures}
					oninput={(e) => {
						signatures = e.currentTarget.value;
						asking = false;
					}}
				/>
				<span class="unit">signatures</span>
			</div>
		</div>
		<div class="field-col">
			<label for={`rep-sheets-${uid}`}>Completed Sheets</label>
			<div class="unit-row">
				<input
					id={`rep-sheets-${uid}`}
					name="sheets"
					type="number"
					inputmode="numeric"
					min="0"
					max="99"
					value={sheets}
					oninput={(e) => {
						sheets = e.currentTarget.value;
						asking = false;
					}}
				/>
				<span class="unit">completed sheets</span>
			</div>
		</div>
	</div>
{/snippet}

<div class="report-form">
	{#if asking && sigNum !== null}
		{@render numberFields()}
		<div class="confirm-box" role="group" aria-label="Confirm Signature Count" transition:grow>
			<p class="confirm-q">
				Did {name} mean {sigNum} {sigNum === 1 ? 'signature' : 'signatures'}, or {sigNum} {sigNum === 1 ? 'sheet' : 'sheets'}?
			</p>
			<div class="confirm-actions">
				<SaveForm
					save="report"
					fields={{ booking: form.booking, signatures: signatures.trim(), sheets: sheets.trim() }}
					label={`${sigNum} ${sigNum === 1 ? 'Signature' : 'Signatures'}`}
					primary
					finishes
					{onsaved}
				/>
				<button type="button" class="key next-key" onclick={editNumber}>Edit the Number</button>
			</div>
		</div>
	{:else}
		<div onsubmitcapture={interceptSubmit}>
			<SaveForm save="report" fields={{ booking: form.booking }} label="Save Signature Report" primary finishes {onsaved}>
				{@render numberFields()}
			</SaveForm>
		</div>
	{/if}

	<details class="no-show" use:answers>
		<summary class="key next-key">{name} Didn’t Go</summary>
		<div class="no-show-body">
			<p class="ask-note">Record that {name} did not go to the shift?</p>
			<div class="answers">
				<SaveForm save="noShow" fields={{ booking: form.booking }} label={`Record ${name} Didn’t Go`} primary finishes {onsaved} />
				<button type="button" class="key next-key">Not Yet</button>
			</div>
		</div>
	</details>
</div>

<style>
	.report-form {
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
		align-items: flex-end;
	}
	.field-col {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.field-col label {
		font-size: var(--fs-label);
		font-weight: 600;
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
	.confirm-box {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
		padding: var(--space-3);
		background: var(--next-sand);
		border-radius: var(--radius);
	}
	.confirm-q {
		font-weight: 600;
		color: var(--text-strong);
	}
	.confirm-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	details.no-show > summary.key {
		list-style: none;
		width: fit-content;
		background: var(--surface);
		background-image: none;
		box-shadow: none;
	}
	details.no-show > summary.key::-webkit-details-marker {
		display: none;
	}
	details.no-show > summary.key::after {
		content: none;
	}
	.no-show-body {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
		padding-top: var(--space-3);
	}
	.ask-note {
		color: var(--text);
	}
	.answers {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
</style>
