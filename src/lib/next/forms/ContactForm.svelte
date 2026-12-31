<script lang="ts">
	import { onMount } from 'svelte';
	import type { Choices, Saved, TaskForm } from '../saves';
	import type { Task } from '../types';
	import { settle } from '../settle';
	import SaveForm from '../SaveForm.svelte';
	import BookPanel from './BookPanel.svelte';
	import { dayWithWeekday, nextWorkingDays } from './dates';
	import { grow } from './motion';

	let {
		task,
		form,
		choices,
		onsaved
	}: {
		task: Task;
		form: Extract<TaskForm, { kind: 'contact' }>;
		choices: Choices;
		onsaved?: (done: Saved) => void;
	} = $props();

	let hydrated = $state(false);
	onMount(() => {
		hydrated = true;
	});

	let open = $state<'book' | 'followup' | null>(null);
	let how = $state<'call' | 'email' | 'text'>('call');
	let howTouched = $state(false);
	let due = $state('');
	let note = $state('');

	const name = $derived(task.who?.name ?? 'The Volunteer');
	const hasPhone = $derived(Boolean(task.who?.phone));
	const hasEmail = $derived(Boolean(task.who?.email));
	const defaultHow = $derived<'call' | 'email' | 'text'>(!hasPhone && hasEmail ? 'email' : 'call');
	const activeHow = $derived(howTouched ? how : defaultHow);
	const workingDays = $derived(nextWorkingDays(choices.today, 4));
	const dueValue = $derived(due || workingDays[0]?.iso || choices.today);
	const uid = $derived(form.person.replace(/[^a-zA-Z0-9_-]/g, '_'));
	const bookHref = $derived(`/next/people/${encodeURIComponent(form.person)}/book`);

	function pickHow(next: 'call' | 'email' | 'text') {
		howTouched = true;
		how = next;
	}
</script>

{#snippet followUpForm()}
	<SaveForm save="followUp" fields={{ person: form.person }} label="Save Follow-Up" primary finishes {onsaved}>
		<fieldset class="how-group">
			<legend>How Will You Contact {name}?</legend>
			<label class="how-opt" class:is-picked={activeHow === 'call'}>
				<input
					type="radio"
					name="how"
					value="call"
					checked={activeHow === 'call'}
					onchange={() => pickHow('call')}
				/>
				<span>Call</span>
			</label>
			<label class="how-opt" class:is-picked={activeHow === 'email'}>
				<input
					type="radio"
					name="how"
					value="email"
					checked={activeHow === 'email'}
					onchange={() => pickHow('email')}
				/>
				<span>Email</span>
			</label>
			<label class="how-opt" class:is-picked={activeHow === 'text'}>
				<input
					type="radio"
					name="how"
					value="text"
					checked={activeHow === 'text'}
					onchange={() => pickHow('text')}
				/>
				<span>Text</span>
			</label>
		</fieldset>

		<div class="field-col">
			<p class="field-title">Follow-Up Day</p>
			{#if workingDays.length > 0}
				<div class="chip-row">
					{#each workingDays as d (d.iso)}
						<button
							type="button"
							class="key next-key"
							aria-pressed={dueValue === d.iso}
							onclick={() => {
								due = d.iso;
							}}
						>
							{d.label}
						</button>
					{/each}
				</div>
			{/if}
			<label for={`fu-due-${uid}`}>Follow-Up Date</label>
			<div class="unit-row">
				<input
					id={`fu-due-${uid}`}
					type="date"
					name="due"
					min={choices.today || undefined}
					value={dueValue}
					oninput={(e) => (due = e.currentTarget.value)}
					required
				/>
				{#if dueValue}
					<span class="quiet">{dayWithWeekday(dueValue)}</span>
				{/if}
			</div>
		</div>

		<div class="field-col note-col">
			<label for={`fu-note-${uid}`}>Note</label>
			<input
				id={`fu-note-${uid}`}
				type="text"
				name="text"
				bind:value={note}
				placeholder="Reason for follow-up"
			/>
		</div>
	</SaveForm>
{/snippet}

<div class="contact-form">
	{#if hydrated}
		<div class="choice-pair">
			<a
				class="key next-primary"
				href={bookHref}
				aria-expanded={open === 'book'}
				onclick={(e) => {
					e.preventDefault();
					open = open === 'book' ? null : 'book';
				}}
			>
				Book a Shift
			</a>
			<button
				type="button"
				class="key next-key"
				aria-expanded={open === 'followup'}
				onclick={() => {
					open = open === 'followup' ? null : 'followup';
				}}
			>
				Follow Up Later
			</button>
		</div>

		{#if open === 'book'}
			<div class="panel-drop" transition:grow>
				<BookPanel personKey={form.person} personName={name} {onsaved} />
			</div>
		{:else if open === 'followup'}
			<div class="panel-drop" transition:grow>
				{@render followUpForm()}
			</div>
		{/if}
	{:else}
		<div class="choice-pair">
			<a class="key next-primary" href={bookHref}>Book a Shift</a>
			<details class="fu-disclosure" use:settle>
				<summary class="key next-key">Follow Up Later</summary>
				<div class="panel-drop">
					{@render followUpForm()}
				</div>
			</details>
		</div>
	{/if}

	{#if form.first}
		<div class="quiet-row" aria-label={`Quick First-Contact Results for ${name}`}>
			<SaveForm
				save="contacted"
				fields={{ person: form.person, how: 'left-message' }}
				label="Left a Message"
				finishes
				{onsaved}
			/>
			<SaveForm
				save="contacted"
				fields={{ person: form.person, how: 'no-answer' }}
				label="No Answer"
				finishes
				{onsaved}
			/>
		</div>
	{/if}
</div>

<style>
	.contact-form {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		width: 100%;
	}
	.choice-pair {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-2) var(--space-3);
		width: 100%;
	}
	.panel-drop {
		width: 100%;
		padding-top: var(--space-2);
	}
	details.fu-disclosure > summary.key {
		list-style: none;
		width: fit-content;
		background: var(--surface);
		background-image: none;
		box-shadow: none;
	}
	details.fu-disclosure > summary.key::-webkit-details-marker {
		display: none;
	}
	details.fu-disclosure > summary.key::after {
		content: none;
	}
	.how-group {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}
	.how-group legend {
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--text-strong);
		margin-bottom: var(--space-1);
	}
	.how-opt {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-h);
		padding: 0 var(--space-3);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		font-weight: 700;
	}
	.how-opt.is-picked {
		background: var(--next-action);
		color: var(--next-on-action);
		border-color: var(--next-action);
	}
	.how-opt input {
		accent-color: var(--next-action);
	}
	.field-col {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
	}
	.field-title,
	.field-col label {
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--text-strong);
	}
	.chip-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.chip-row button[aria-pressed='true'] {
		background: var(--next-action);
		color: var(--next-on-action);
		border-color: var(--next-action);
		box-shadow: none;
	}
	.unit-row {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.note-col {
		width: 100%;
		max-width: 28rem;
	}
	.note-col input {
		width: 100%;
	}
	.quiet-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		padding-top: var(--space-1);
	}
</style>
