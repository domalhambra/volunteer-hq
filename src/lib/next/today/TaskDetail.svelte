<script lang="ts">
	import type { Saved } from '../saves';
	import type { HandOff, Task } from '../types';
	import Facts from '../Facts.svelte';
	import Later from '../Later.svelte';
	import TaskFormView from '../forms/TaskFormView.svelte';

	let {
		task,
		jobTitle = '',
		jobSub = '',
		showWhoLink = false,
		onsaved
	}: {
		task: Task;
		jobTitle?: string;
		jobSub?: string;
		showWhoLink?: boolean;
		onsaved?: (done: Saved) => void;
	} = $props();

	const HANDOFF_STATE: Record<HandOff['state'], string> = {
		nobody: 'No hand-off planned yet',
		planned: 'Planned',
		unconfirmed: 'Not confirmed yet',
		done: 'Received'
	};

	const showTitle = $derived(Boolean(jobTitle && task.title && task.title !== jobTitle));
	const showSub = $derived(Boolean(jobTitle && task.sub && task.sub !== jobSub));
</script>

<div class="detail-box">
	{#if showTitle || showSub}
		<div class="detail-head">
			{#if showTitle}<p class="detail-title">{task.title}</p>{/if}
			{#if showSub}<p class="quiet">{task.sub}</p>{/if}
		</div>
	{/if}

	{#if task.who}
		<div class="contact">
			{#if showWhoLink}
				<a class="who-link" href={task.who.href}>{task.who.name}</a>
			{/if}
			{#if task.who.phone}
				<a class="phone" href={`tel:${task.who.phone.replace(/[^+\d]/g, '')}`}>{task.who.phone}</a>
			{:else}
				<span class="quiet">No phone number</span>
			{/if}
			{#if task.who.email}
				<a class="email" href={`mailto:${task.who.email}`}>{task.who.email}</a>
			{:else}
				<span class="quiet">No email address</span>
			{/if}
		</div>
	{/if}

	{#if task.facts.length > 0}
		<Facts facts={task.facts} />
	{/if}

	{#if task.handOff}
		<div class="handoff" class:is-blank={task.handOff.sheets === 'blank'} class:is-completed={task.handOff.sheets === 'completed'}>
			<p class="handoff-head">
				<span class="handoff-names"><b>{task.handOff.from}</b> <span aria-hidden="true">→</span> <b>{task.handOff.to}</b></span>
				<span class="handoff-state">{HANDOFF_STATE[task.handOff.state]}</span>
			</p>
			{#if task.handOff.words}<p>{task.handOff.words}</p>{/if}
		</div>
	{/if}

	{#if task.note}
		<div class="note-box">
			<p class="note-from">{task.note.from}</p>
			<p>{task.note.text}</p>
		</div>
	{/if}

	<div class="detail-act">
		{#if task.form}
			<TaskFormView {task} {onsaved} />
		{:else}
			<Later label={task.action} finishes={task.finishes} />
		{/if}
	</div>
</div>

<style>
	.detail-box {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
		margin: var(--space-2) 0 var(--space-3);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
	}
	.detail-head {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.detail-title {
		font-weight: 700;
		color: var(--text-strong);
	}
	.contact {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-4);
	}
	.who-link {
		font-weight: 700;
	}
	.phone {
		font-variant-numeric: tabular-nums;
	}
	.email {
		overflow-wrap: anywhere;
	}
	.handoff {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-2) var(--space-3);
		background: var(--surface-raised);
		border-radius: var(--radius);
	}
	.handoff.is-blank {
		border: 2px dashed var(--border);
	}
	.handoff.is-completed {
		border: 2px solid var(--next-action-deep);
	}
	.handoff-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-3);
	}
	.handoff-state {
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--text-muted);
	}
	.note-box {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-2) var(--space-3);
		background: var(--section-150);
		border-radius: var(--radius-key);
	}
	.note-from {
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--text-muted);
	}
	.detail-act {
		width: 100%;
	}
	.detail-box:has(:global(.saved)) {
		padding: var(--space-2) 0;
		margin: 0;
		background: transparent;
		border: 0;
	}
	.detail-box:has(:global(.saved)) > :not(.detail-act) {
		display: none;
	}
</style>
