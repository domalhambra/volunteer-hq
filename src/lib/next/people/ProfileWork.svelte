<script lang="ts">
	import type { Saved } from '../saves';
	import type { Profile } from '../types';
	import { settle } from '../settle';
	import Facts from '../Facts.svelte';
	import Later from '../Later.svelte';
	import TaskFormView from '../forms/TaskFormView.svelte';
	import { collapseLine } from '../forms/motion';
	import { sortFacts } from './filter';

	let { profile }: { profile: Profile } = $props();

	let finishedIds = $state<Record<string, boolean>>({});

	function markSaved(taskId: string, done: Saved) {
		if (done.ok) finishedIds = { ...finishedIds, [taskId]: true };
	}
</script>

<div class="work-col">
	<section class="next-section">
		<h2>What’s Next</h2>

		{#if profile.next.length > 0}
			<ul class="next-tasks">
				{#each profile.next as task (task.id)}
					<li class="task-panel" out:collapseLine|global={{ active: Boolean(finishedIds[task.id]) }}>
						<div class="task-head">
							<h3 class="task-title">{task.title}</h3>
							{#if task.sub}
								<p class="task-sub">{task.sub}</p>
							{/if}
						</div>

						{#if task.facts.length > 0}
							<Facts facts={sortFacts(task.facts)} />
						{/if}

						{#if task.handOff}
							<p
								class="task-handoff"
								class:needs-check={task.handOff.state === 'unconfirmed' || task.handOff.state === 'nobody'}
							>
								{task.handOff.words}
							</p>
						{/if}

						{#if task.note}
							<div class="task-note">
								<p class="task-note-from">{task.note.from}</p>
								<p class="task-note-text">{task.note.text}</p>
							</div>
						{/if}

						<div class="task-action">
							{#if task.form}
								<TaskFormView {task} onsaved={(done) => markSaved(task.id, done)} />
							{:else}
								<Later label={task.action} finishes={task.finishes} primary={task.finishes} />
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{:else}
			<div class="waiting-panel">
				<p>{profile.waiting ?? 'Nothing for you to do right now.'}</p>
			</div>
		{/if}
	</section>

	<section class="parts" aria-label="Profile Details">
		{#each profile.parts as part (part.id)}
			{#if part.lines.length > 0}
				<details class="part" use:settle>
					<summary class="part-head">
						<span class="part-title">{part.title}</span>
						<span class="part-summary">
							<span>{part.summary}</span><span class="part-arrow" aria-hidden="true"></span>
						</span>
					</summary>
					<div class="part-body">
						<dl class="part-lines">
							{#each part.lines as line, i (i)}
								<div class="part-line">
									<dt>{line.label}</dt>
									<dd class:open={line.open}>
										{#if line.href}
											<a href={line.href}>{line.value}</a>
										{:else}
											{line.value}
										{/if}
									</dd>
								</div>
							{/each}
						</dl>
					</div>
				</details>
			{:else}
				<div class="part part-plain">
					<span class="part-title">{part.title}</span>
					<span class="part-summary">{part.summary}</span>
				</div>
			{/if}
		{/each}
	</section>
</div>

<style>
	.work-col {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		min-width: 0;
	}
	.next-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.next-tasks {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.task-panel,
	.waiting-panel {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
	}
	.task-panel {
		border-color: var(--border);
	}
	.task-head {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.task-title {
		font-size: var(--fs-h2);
		line-height: var(--lh-tight);
		color: var(--text-strong);
	}
	.task-sub {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.task-handoff {
		padding-left: var(--space-3);
		border-left: 3px solid var(--next-action);
		color: var(--text);
	}
	.task-handoff.needs-check {
		border-left-color: var(--limonite-fill);
		font-weight: 700;
	}
	.task-note {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-2) var(--space-3);
		background: var(--surface-raised);
		border: 1px solid var(--next-row);
		border-radius: var(--radius-key);
	}
	.task-note-from {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.task-note-text {
		font-size: var(--fs-body);
		color: var(--text);
	}
	.task-action {
		display: flex;
		align-items: flex-start;
		width: 100%;
	}
	.task-panel:has(:global(.saved)) > :not(.task-action) {
		display: none;
	}

	/* The eight parts */
	.parts {
		border-top: 1px solid var(--next-row);
	}
	.part {
		border-bottom: 1px solid var(--next-row);
	}
	details.part > summary.part-head,
	.part-plain {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-1) var(--space-4);
		align-items: baseline;
		width: 100%;
		min-height: var(--control-h);
		padding: var(--space-3) var(--space-1);
	}
	details.part > summary.part-head {
		list-style: none;
		border: 0;
		border-radius: 0;
		background: none;
		background-image: none;
		box-shadow: none;
		color: var(--text);
		font-weight: 400;
	}
	details.part > summary.part-head::-webkit-details-marker {
		display: none;
	}
	details.part > summary.part-head::after {
		content: none;
	}
	details.part > summary.part-head:hover {
		background: var(--surface);
		background-image: none;
		box-shadow: none;
		text-decoration: none;
	}
	details.part[open] > summary.part-head {
		background: none;
		background-image: none;
		box-shadow: none;
	}
	details.part > summary.part-head .part-title {
		font-size: var(--fs-body);
		font-weight: 700;
		color: var(--text-strong);
		text-decoration: underline 1px;
		text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
		text-underline-offset: 5px;
	}
	details.part > summary.part-head:hover .part-title {
		text-decoration-color: currentColor;
	}
	.part-plain .part-title {
		font-size: var(--fs-body);
		font-weight: 400;
		color: var(--text-muted);
	}
	.part-summary {
		font-size: var(--fs-body);
		color: var(--text-muted);
		overflow-wrap: anywhere;
	}
	details.part[open] > summary.part-head .part-summary {
		color: var(--text);
	}
	.part-arrow {
		display: inline-block;
		vertical-align: middle;
		margin-left: var(--space-2);
		width: 0;
		height: 0;
		border-left: 5px solid transparent;
		border-right: 5px solid transparent;
		border-top: 6px solid currentColor;
	}
	details.part[open] > summary.part-head .part-arrow {
		transform: rotate(180deg);
	}
	.part-body {
		padding: 0 var(--space-1) var(--space-4);
	}
	.part-lines {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
	}
	.part-line {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--space-3);
	}
	.part-line dt {
		font-size: var(--fs-label);
		color: var(--text-muted);
		min-width: 9rem;
	}
	.part-line dd {
		font-size: var(--fs-body);
		color: var(--text);
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.part-line dd.open {
		font-weight: 700;
	}

	@media (min-width: 600px) {
		details.part > summary.part-head,
		.part-plain {
			grid-template-columns: minmax(8.5rem, 10.5rem) minmax(0, 1fr);
		}
	}
</style>
