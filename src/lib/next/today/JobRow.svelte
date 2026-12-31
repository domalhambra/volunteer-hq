<script lang="ts">
	import type { Saved } from '../saves';
	import type { Job } from '../types';
	import { settle } from '../settle';
	import { watchNewRows } from '../motion';
	import { collapseLine } from '../forms/motion';
	import StepTrack from '../StepTrack.svelte';
	import TaskDetail from './TaskDetail.svelte';
	import TaskRow from './TaskRow.svelte';
	import MoreRows from './MoreRows.svelte';

	const SHOW_FIRST = 5;

	let { job }: { job: Job } = $props();

	let finished = $state(false);
	const single = $derived(job.tasks.length === 1 ? job.tasks[0] : null);
	const firstTasks = $derived(job.tasks.slice(0, SHOW_FIRST));
	const moreTasks = $derived(job.tasks.slice(SHOW_FIRST));

	function handleSaved(done: Saved) {
		if (done.ok) finished = true;
	}
</script>

<details class="job-row" class:is-single={Boolean(single)} use:settle out:collapseLine|global={{ active: Boolean(single && finished) }}>
	<summary class="job-summary">
		<span class="line-text">
			<b class="job-title">{job.title}</b>
			{#if job.sub}<span class="sub">{job.sub}</span>{/if}
		</span>
		<span class="job-btn key next-key">
			<span class="when-closed">{job.button}</span>
			<span class="when-open">Close</span>
			<span class="chev" aria-hidden="true"></span>
		</span>
		{#if job.step}
			<span class="job-step"><StepTrack step={job.step} /></span>
		{/if}
	</summary>
	<div class="job-body">
		{#if single}
			<div class="single-task">
				<TaskDetail task={single} jobTitle={job.title} jobSub={job.sub} showWhoLink onsaved={handleSaved} />
			</div>
		{:else if job.tasks.length > 0}
			<div class="job-lines">
				<ul class="task-list" use:watchNewRows>
					{#each firstTasks as task (task.id)}
						<li><TaskRow {task} jobTitle={job.title} /></li>
					{/each}
				</ul>
				{#if moreTasks.length > 0}
					<MoreRows count={moreTasks.length}>
						<ul class="task-list more-list" use:watchNewRows>
							{#each moreTasks as task (task.id)}
								<li><TaskRow {task} jobTitle={job.title} /></li>
							{/each}
						</ul>
					</MoreRows>
				{/if}
			</div>
		{/if}
	</div>
</details>

<style>
	details.job-row > summary.job-summary {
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
	details.job-row > summary.job-summary::-webkit-details-marker {
		display: none;
	}
	details.job-row > summary.job-summary::after {
		content: none;
		display: none;
	}
	details.job-row > summary.job-summary:hover,
	details.job-row > summary.job-summary:active,
	details.job-row[open] > summary.job-summary {
		background: transparent;
		background-image: none;
		box-shadow: none;
		text-decoration: none;
	}
	details.job-row > summary.job-summary:hover .job-title {
		text-decoration: underline 1px;
		text-underline-offset: 4px;
	}
	.line-text {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}
	.job-title {
		color: var(--text-strong);
		line-height: var(--lh-tight);
	}
	.sub {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.job-btn {
		justify-self: start;
		min-width: 8rem;
		max-width: 100%;
		white-space: nowrap;
	}
	.job-step {
		min-width: 0;
	}
	details.job-row:not([open]) > summary.job-summary .when-open,
	details.job-row:global([data-shutting='yes']) > summary.job-summary .when-open {
		display: none;
	}
	details.job-row[open]:not([data-shutting='yes']) > summary.job-summary .when-closed {
		display: none;
	}
	.chev {
		display: inline-block;
		flex: none;
		border: 4px solid transparent;
		border-top: 5px solid currentColor;
		border-bottom: 0;
	}
	details.job-row[open]:not([data-shutting='yes']) > summary.job-summary .chev {
		transform: rotate(180deg);
	}
	@container tasks (min-width: 500px) {
		details.job-row > summary.job-summary {
			grid-template-columns: 58% minmax(0, 1fr);
		}
		.line-text {
			grid-column: 1;
			grid-row: 1;
		}
		.job-step {
			grid-column: 1;
			grid-row: 2;
		}
		.job-btn {
			grid-column: 2;
			grid-row: 1 / span 2;
			align-self: start;
		}
	}
	@container tasks (min-width: 760px) {
		details.job-row > summary.job-summary {
			grid-template-columns: 41% minmax(8rem, max-content) minmax(0, 1fr);
		}
		.line-text {
			grid-column: 1;
			grid-row: 1;
		}
		.job-btn {
			grid-column: 2;
			grid-row: 1;
			align-self: center;
		}
		.job-step {
			grid-column: 3;
			grid-row: 1;
		}
	}
	.job-lines {
		padding-inline-start: var(--space-3);
		padding-bottom: var(--space-2);
	}
	@container tasks (min-width: 500px) {
		.job-lines {
			padding-inline-start: var(--space-4);
		}
	}
	.task-list {
		border-top: 1px solid var(--next-row);
	}
	.task-list.more-list {
		border-top: 0;
	}
	.task-list > li {
		border-bottom: 1px solid var(--next-row);
	}
	.task-list > li:last-child {
		border-bottom: 0;
	}
	@keyframes row-rise {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}
	details.job-row[open]:not([data-shutting='yes']) .job-lines > .task-list > li {
		animation: row-rise 160ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
	}
	details.job-row[open]:not([data-shutting='yes']) .job-lines > .task-list > li:nth-child(1) { animation-delay: 0ms; }
	details.job-row[open]:not([data-shutting='yes']) .job-lines > .task-list > li:nth-child(2) { animation-delay: 40ms; }
	details.job-row[open]:not([data-shutting='yes']) .job-lines > .task-list > li:nth-child(3) { animation-delay: 80ms; }
	details.job-row[open]:not([data-shutting='yes']) .job-lines > .task-list > li:nth-child(4) { animation-delay: 120ms; }
	details.job-row[open]:not([data-shutting='yes']) .job-lines > .task-list > li:nth-child(5) { animation-delay: 160ms; }
	details.job-row[open]:not([data-shutting='yes']) .job-lines > .task-list > li:nth-child(6) { animation-delay: 200ms; }
	details.job-row[open]:not([data-shutting='yes']) .job-lines > .task-list > li:nth-child(7) { animation-delay: 240ms; }
	details.job-row[open]:not([data-shutting='yes']) .job-lines > .task-list > li:nth-child(8) { animation-delay: 280ms; }
	details.job-row[open]:not([data-shutting='yes']) .job-lines > .task-list > li:nth-child(n + 9) { animation: none; }
	@media (prefers-reduced-motion: reduce) {
		details.job-row[open]:not([data-shutting='yes']) .job-lines > .task-list > li {
			animation: none;
		}
	}
	details.job-row.is-single:has(:global(.saved)) > summary.job-summary {
		display: none;
	}
</style>
