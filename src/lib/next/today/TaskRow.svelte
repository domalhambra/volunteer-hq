<script lang="ts">
	import type { Saved } from '../saves';
	import type { Task } from '../types';
	import { settle } from '../settle';
	import { collapseLine } from '../forms/motion';
	import { taskTitleAddsInfo } from './title';
	import TaskDetail from './TaskDetail.svelte';

	let { task, jobTitle }: { task: Task; jobTitle: string } = $props();

	let finished = $state(false);
	const showTitle = $derived(taskTitleAddsInfo(jobTitle, task));

	function handleSaved(done: Saved) {
		if (done.ok) finished = true;
	}
</script>

<details class="task-row" use:settle out:collapseLine|global={{ active: finished }}>
	<summary class="task-summary">
		<span class="line-text">
			{#if task.who}
				<span class="who-line">
					<a class="who-link" href={task.who.href}>{task.who.name}</a>
				</span>
			{/if}
			{#if showTitle}
				<span class="task-title" class:is-primary={!task.who}>{task.title}</span>
			{/if}
			{#if task.sub}
				<span class="sub">{task.sub}</span>
			{/if}
		</span>
		<span class="row-btn key next-key">
			<span class="when-closed">
				{#if task.finishes}<span class="box" aria-hidden="true"></span>{/if}{task.action}
			</span>
			<span class="when-open">Close</span>
			<span class="chev" aria-hidden="true"></span>
		</span>
	</summary>
	<div class="task-body">
		<TaskDetail {task} onsaved={handleSaved} />
	</div>
</details>

<style>
	details.task-row > summary.task-summary {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: center;
		gap: var(--space-2) var(--space-4);
		width: 100%;
		min-height: var(--control-h);
		padding: var(--space-3) 0;
		list-style: none;
		background: transparent;
		background-image: none;
		border: 0;
		border-radius: 0;
		box-shadow: none;
		color: var(--text);
		font-weight: 400;
		text-decoration: none;
	}
	details.task-row > summary.task-summary::-webkit-details-marker {
		display: none;
	}
	details.task-row > summary.task-summary::after {
		content: none;
		display: none;
	}
	details.task-row > summary.task-summary:hover,
	details.task-row > summary.task-summary:active,
	details.task-row[open] > summary.task-summary {
		background: transparent;
		background-image: none;
		box-shadow: none;
		text-decoration: none;
	}
	@container tasks (min-width: 500px) {
		details.task-row > summary.task-summary {
			grid-template-columns: 57% minmax(0, 1fr);
		}
	}
	@container tasks (min-width: 760px) {
		details.task-row > summary.task-summary {
			grid-template-columns: 43% minmax(0, 1fr);
		}
	}
	.line-text {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}
	.who-link {
		font-weight: 700;
		color: var(--text-strong);
	}
	.task-title {
		color: var(--text);
	}
	.task-title.is-primary {
		font-weight: 700;
		color: var(--text-strong);
	}
	.sub {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.row-btn {
		justify-self: start;
		width: max-content;
		max-width: 100%;
	}
	.when-closed {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}
	.box {
		width: 16px;
		height: 16px;
		border: 2px solid currentColor;
		border-radius: 3px;
		flex: none;
	}
	details.task-row:not([open]) > summary.task-summary .when-open,
	details.task-row:global([data-shutting='yes']) > summary.task-summary .when-open {
		display: none;
	}
	details.task-row[open]:not([data-shutting='yes']) > summary.task-summary .when-closed {
		display: none;
	}
	.chev {
		display: inline-block;
		flex: none;
		border: 4px solid transparent;
		border-top: 5px solid currentColor;
		border-bottom: 0;
	}
	details.task-row[open]:not([data-shutting='yes']) > summary.task-summary .chev {
		transform: rotate(180deg);
	}
	details.task-row:has(:global(.saved)) > summary.task-summary {
		display: none;
	}
</style>
