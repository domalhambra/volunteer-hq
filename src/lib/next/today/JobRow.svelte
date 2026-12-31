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
	const singleFinishes = $derived(Boolean(single?.finishes));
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
		<span class="job-btn key" class:next-primary={singleFinishes} class:next-key={!singleFinishes}>
			<span class="when-closed">
				{#if singleFinishes}<span class="box" aria-hidden="true"></span>{/if}{job.button}
			</span>
			<span class="when-open">Close</span>
			{#if !singleFinishes}
				<span class="chev" aria-hidden="true"></span>
			{:else}
				<span class="chev when-open-chev" aria-hidden="true"></span>
			{/if}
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
						<li data-row-id={task.id}><TaskRow {task} jobTitle={job.title} inGroup /></li>
					{/each}
				</ul>
				{#if moreTasks.length > 0}
					<MoreRows count={moreTasks.length}>
						<ul class="task-list more-list" use:watchNewRows>
							{#each moreTasks as task (task.id)}
								<li data-row-id={task.id}><TaskRow {task} jobTitle={job.title} inGroup /></li>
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
		min-width: 7.5rem;
		max-width: 100%;
		white-space: nowrap;
	}
	.when-closed {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}
	.box {
		width: 1em;
		height: 1em;
		border: 2px solid currentColor;
		border-radius: 3px;
		flex: none;
	}
	.job-step {
		min-width: 0;
	}
	details.job-row:not([open]) > summary.job-summary .when-open,
	details.job-row:global([data-shutting='yes']) > summary.job-summary .when-open,
	details.job-row:not([open]) > summary.job-summary .when-open-chev,
	details.job-row:global([data-shutting='yes']) > summary.job-summary .when-open-chev {
		display: none;
	}
	details.job-row[open]:not([data-shutting='yes']) > summary.job-summary .when-closed {
		display: none;
	}
	details.job-row[open]:not([data-shutting='yes']) > summary.job-summary .job-btn.next-primary {
		background: var(--surface-raised);
		color: var(--text);
		border-color: var(--border);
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
	details.job-row.is-single[open]:not([data-shutting='yes']):not(:has(:global(.saved))) {
		margin: var(--space-2) calc(-1 * var(--space-3));
		padding: 0 var(--space-3);
		background: var(--surface);
		border: 2px solid var(--text-strong);
		border-radius: var(--radius);
	}
	@media (max-width: 699px) {
		details.job-row.is-single[open]:not([data-shutting='yes']):not(:has(:global(.saved))) {
			margin: var(--space-2) calc(-1 * var(--space-2));
			padding: 0 var(--space-2);
		}
	}
	@container tasks (min-width: 500px) {
		details.job-row > summary.job-summary {
			grid-template-columns: 56cqi minmax(0, 1fr);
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
			grid-template-columns: 42cqi minmax(7.5rem, max-content) minmax(0, 1fr);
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
		padding-bottom: var(--space-2);
	}
	.job-lines :global(.more-btn) {
		margin-inline-start: var(--space-4);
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
	details.job-row.is-single:has(:global(.saved)) > summary.job-summary {
		display: none;
	}
</style>
