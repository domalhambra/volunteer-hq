<script lang="ts">
	import { onMount } from 'svelte';
	import type { Saved } from '../saves';
	import type { GoalInfo } from './types';
	import { dateWords, daysBetween } from '../../schedule/dates';
	import { closeSettle, settle } from '../settle';
	import SaveForm from '../SaveForm.svelte';

	const MAX_GOAL = 1_000_000;
	const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

	let {
		goal,
		collected,
		today,
		canEdit,
		goalFromSpreadsheet,
		readsWorkbook
	}: {
		goal: GoalInfo;
		collected: number | null;
		today: string;
		canEdit: boolean;
		goalFromSpreadsheet: boolean;
		readsWorkbook: boolean;
	} = $props();

	let detailsEl = $state<HTMLDetailsElement | null>(null);
	let goalInput = $state<string | null>(null);
	let deadlineInput = $state<string | null>(null);
	let justSaved = $state(false);
	let jsReady = $state(false);

	onMount(() => {
		jsReady = true;
	});

	const num = (n: number) => Math.round(n).toLocaleString('en-US');

	const currentGoalText = $derived(goal.signatures !== null ? num(goal.signatures) : '');
	const currentDeadlineText = $derived(goal.deadline ?? '');

	const goalText = $derived(goalInput !== null ? goalInput : currentGoalText);
	const deadlineText = $derived(deadlineInput !== null ? deadlineInput : currentDeadlineText);

	const parsedGoal = $derived.by(() => {
		const cleaned = goalText.replace(/[,\s]/g, '').trim();
		if (!/^\d+$/.test(cleaned)) return null;
		const n = Number(cleaned);
		return Number.isInteger(n) && n >= 1 && n <= MAX_GOAL ? n : null;
	});

	const validDeadline = $derived.by(() => {
		const s = deadlineText.trim();
		if (!s) return { ok: true as const, value: null as string | null };
		if (!ISO_DATE.test(s)) return { ok: false as const, value: null as string | null };
		const d = new Date(`${s}T00:00:00Z`);
		if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
			return { ok: false as const, value: null as string | null };
		}
		if (s < today) return { ok: false as const, value: null as string | null };
		return { ok: true as const, value: s };
	});

	const deadlineLabel = $derived(
		validDeadline.ok && validDeadline.value ? dateWords(validDeadline.value) : null
	);

	const unchanged = $derived(
		parsedGoal !== null &&
			parsedGoal === goal.signatures &&
			validDeadline.ok &&
			validDeadline.value === goal.deadline
	);

	const previewNote = $derived.by(() => {
		if (goalText.trim() === '') return 'Type a whole number for the signature goal.';
		if (parsedGoal === null) return `Type a whole number from 1 to ${num(MAX_GOAL)}.`;
		if (!validDeadline.ok) return `Pick a deadline on or after ${dateWords(today)}, or leave the deadline blank.`;
		const sigWords = `${num(parsedGoal)} ${parsedGoal === 1 ? 'signature' : 'signatures'}`;
		const byWords = validDeadline.value ? ` by ${dateWords(validDeadline.value)}` : '';
		if (unchanged) {
			return `The goal is ${sigWords}${byWords}.`;
		}
		if (collected !== null && validDeadline.value) {
			const daysLeft = Math.max(0, daysBetween(today, validDeadline.value));
			const toGo = Math.max(0, parsedGoal - collected);
			if (toGo === 0) return 'The campaign has already collected enough signatures (unverified).';
			const nextNeeded = daysLeft > 0 ? Math.ceil(toGo / daysLeft) : toGo;
			let prevNeeded: number | null = null;
			if (goal.signatures !== null && goal.deadline !== null) {
				const prevDays = Math.max(0, daysBetween(today, goal.deadline));
				const prevToGo = Math.max(0, goal.signatures - collected);
				prevNeeded = prevDays > 0 ? Math.ceil(prevToGo / prevDays) : prevToGo;
			}
			const instead =
				prevNeeded !== null && prevNeeded !== nextNeeded ? `, instead of ${num(prevNeeded)}` : '';
			return `That takes ${num(nextNeeded)} per day from now on${instead}.`;
		}
		return `The goal would be ${sigWords}${byWords}.`;
	});

	const canSubmit = $derived(parsedGoal !== null && validDeadline.ok && !unchanged);

	function handleToggle() {
		if (detailsEl && !detailsEl.open) {
			goalInput = null;
			deadlineInput = null;
			justSaved = false;
		}
	}

	function handleClose() {
		goalInput = null;
		deadlineInput = null;
		justSaved = false;
		if (detailsEl) closeSettle(detailsEl);
	}

	function handleSaved(done: Saved) {
		if (done.ok) {
			justSaved = true;
			goalInput = null;
			deadlineInput = null;
		}
	}
</script>

{#if canEdit}
	<div class="goal-edit">
		<details class="goal-details" bind:this={detailsEl} use:settle ontoggle={handleToggle}>
			<summary class="goal-open next-link">Edit the Goal</summary>
			<div class="goal-panel">
				<div class="goal-form">
					<SaveForm
						save="goal"
						label="Save the Goal"
						primary
						disabled={jsReady && !canSubmit}
						onsaved={handleSaved}
					>
						<div class="goal-fields">
							<div class="goal-field">
								<label for="ov-goal">Signature Goal</label>
								<input
									id="ov-goal"
									name="goal"
									type="text"
									inputmode="numeric"
									autocomplete="off"
									required
									value={goalText}
									aria-describedby="ov-goal-note"
									oninput={(e) => (goalInput = e.currentTarget.value)}
								/>
							</div>
							<div class="goal-field">
								<label for="ov-deadline">Deadline</label>
								<div class="deadline-row">
									<input
										id="ov-deadline"
										name="deadline"
										type="date"
										min={today}
										value={deadlineText}
										oninput={(e) => (deadlineInput = e.currentTarget.value)}
									/>
									{#if deadlineLabel}
										<span class="deadline-words quiet">{deadlineLabel}</span>
									{/if}
								</div>
							</div>
						</div>
						<p id="ov-goal-note" class="goal-note quiet">{previewNote}</p>
					</SaveForm>
					{#if !justSaved}
						<button type="button" class="key next-key goal-close" onclick={handleClose}>Not Yet</button>
					{/if}
				</div>
			</div>
		</details>
	</div>
{:else if goalFromSpreadsheet}
	<p class="goal-readonly quiet">The goal and deadline come from the Home tab of the spreadsheet.</p>
{:else if readsWorkbook}
	<p class="goal-readonly quiet">Edit the signature goal and deadline in the spreadsheet while the group is read-only.</p>
{/if}

<style>
	.goal-edit {
		margin-top: var(--space-2);
	}
	.goal-details {
		display: block;
	}
	.goal-open {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		padding: 0;
		font-weight: 600;
		list-style: none;
		background: transparent;
		background-image: none;
		border: 0;
		border-radius: 0;
		box-shadow: none;
		color: var(--text);
	}
	.goal-open::-webkit-details-marker {
		display: none;
	}
	.goal-open::after {
		content: none;
		display: none;
	}
	.goal-open:hover,
	.goal-open:active,
	.goal-details[open] > .goal-open {
		background: transparent;
		background-image: none;
		box-shadow: none;
	}
	.goal-panel {
		padding-top: var(--space-2);
	}
	.goal-form {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		width: min(34rem, 100%);
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.goal-form :global(.save) {
		display: contents;
	}
	.goal-form :global(.saved),
	.goal-form :global(.why) {
		flex: 1 0 100%;
	}
	.goal-fields {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3) var(--space-4);
		align-items: flex-start;
		flex: 1 0 100%;
		width: 100%;
	}
	.goal-field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}
	.goal-field label {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
	}
	.goal-field input[type='text'] {
		width: 10rem;
		max-width: 100%;
	}
	.deadline-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.deadline-words,
	.goal-note,
	.goal-readonly {
		font-size: var(--fs-label);
	}
	.goal-note {
		flex: 1 0 100%;
	}
	.goal-readonly {
		margin-top: var(--space-2);
	}
	:global(.new-look:not(.has-js)) .goal-close {
		display: none;
	}
</style>
