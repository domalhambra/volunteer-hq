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
		inProfile = false,
		onsaved
	}: {
		task: Task;
		jobTitle?: string;
		jobSub?: string;
		showWhoLink?: boolean;
		inProfile?: boolean;
		onsaved?: (done: Saved) => void;
	} = $props();

	const HANDOFF_STATE: Record<HandOff['state'], string> = {
		nobody: 'No hand-off planned yet',
		planned: 'Planned',
		unconfirmed: 'Not confirmed yet',
		done: 'Received'
	};

	const isSendBooked = $derived(task.id === 'send_booked');
	const isReceiveRow = $derived(task.id.startsWith('receive_') && task.handOff?.sheets === 'completed');
	const showTitle = $derived(Boolean(jobTitle && task.title && task.title !== jobTitle));
	const showSub = $derived(Boolean(jobTitle && task.sub && task.sub !== jobSub));

	// Avoid repeating what the hand-off box, the row subtitle, or the profile left card already says.
	const shownFacts = $derived.by(() => {
		if (isSendBooked) return [];
		const subLower = (task.sub ?? '').toLowerCase();
		return task.facts.filter((f) => {
			if (task.handOff?.sheets === 'blank' && f.label === 'Blank sheets') return false;
			if (task.handOff?.sheets === 'completed' && f.label === 'Completed sheets') return false;
			if (subLower && f.value && subLower.includes(f.value.toLowerCase())) return false;
			return true;
		});
	});

	// When a form asks to choose pickup or delivery (state === 'nobody'), do not repeat "not chosen" above it.
	const showHandOffBox = $derived(
		Boolean(
			task.handOff &&
				!(task.handOff.state === 'nobody' && task.form) &&
				!(isReceiveRow && task.form)
		)
	);
</script>

<div class="detail-box">
	{#if showTitle || showSub}
		<div class="detail-head">
			{#if showTitle}<p class="detail-title">{task.title}</p>{/if}
			{#if showSub}<p class="quiet">{task.sub}</p>{/if}
		</div>
	{/if}

	{#if isSendBooked}
		<div class="send-booked">
			{#if task.facts.length > 0}
				<ul class="booked-who">
					{#each task.facts as f, i (i)}
						<li>
							{#if f.href}
								<a class="who-link" href={f.href}>{f.value}</a>
							{:else}
								<b>{f.value}</b>
							{/if}
							<span class="quiet">{f.label}</span>
						</li>
					{/each}
				</ul>
			{/if}
			<p class="send-note">
				The spreadsheet’s script sends the “You’re booked” email automatically if that email is switched on.
			</p>
		</div>
	{:else}
		{#if task.who && !inProfile}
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

		{#if shownFacts.length > 0 && !inProfile}
			<Facts facts={shownFacts} />
		{/if}

		{#if showHandOffBox && task.handOff}
			<div class="handoff" class:is-blank={task.handOff.sheets === 'blank'} class:is-completed={task.handOff.sheets === 'completed'}>
				<p class="handoff-head">
					<span class="handoff-names"><b>{task.handOff.from}</b> <span aria-hidden="true">→</span> <b>{task.handOff.to}</b></span>
					<span class="handoff-state">{HANDOFF_STATE[task.handOff.state]}</span>
				</p>
				{#if task.handOff.words}<p>{task.handOff.words}</p>{/if}
			</div>
		{/if}

		{#if task.note && !inProfile}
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
	{/if}
</div>

<style>
	.detail-box {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-2) 0 var(--space-4);
	}
	.detail-head {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.detail-title {
		font-weight: 600;
		color: var(--text-strong);
	}
	.send-booked {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.booked-who {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.booked-who li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-3);
	}
	.send-note {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.contact {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-4);
	}
	.who-link {
		font-weight: 600;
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
		font-weight: 600;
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
		font-weight: 600;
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
	.detail-box:has(:global(.saved)) > :global(:not(.detail-act)) {
		display: none;
	}
	.detail-act:has(:global(.saved)) :global(:not(.saved):not(:has(.saved)):not(.saved *)) {
		display: none;
	}
	.detail-act:has(:global(.saved)) :global(:has(.saved)) {
		padding: 0;
		margin: 0;
		background: transparent;
		border: 0;
		width: 100%;
	}
	.detail-act :global(.saved) {
		width: 100%;
		justify-content: space-between;
		padding: var(--space-3) var(--space-4);
	}
	.detail-act :global(.saved .said) {
		font-weight: 600;
	}
</style>
