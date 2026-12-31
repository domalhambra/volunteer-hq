<script lang="ts">
	import type { Saved } from '../saves';
	import type { Task } from '../types';
	import { settle } from '../settle';
	import { collapseLine } from '../forms/motion';
	import TaskDetail from './TaskDetail.svelte';

	let {
		task,
		jobTitle = '',
		inGroup = false,
		inProfile = false
	}: {
		task: Task;
		jobTitle?: string;
		inGroup?: boolean;
		inProfile?: boolean;
	} = $props();

	let finished = $state(false);

	const possessive = (n: string) => (/s$/i.test(n) ? `${n}’` : `${n}’s`);

	const isHandOffRow = $derived(
		Boolean(task.handOff && task.handOff.sheets === 'completed' && task.id.startsWith('receive_'))
	);

	const handOffLine = $derived.by(() => {
		if (!isHandOffRow || !task.handOff) return '';
		const prefix = `${task.handOff.from} `;
		if (task.title.startsWith(prefix)) return task.title.slice(prefix.length);
		return task.title;
	});

	function handleSaved(done: Saved) {
		if (done.ok) finished = true;
	}
</script>

<details
	class="task-row"
	class:in-group={inGroup}
	class:is-handoff={isHandOffRow}
	use:settle
	out:collapseLine|global={{ active: finished }}
>
	<summary class="task-summary">
		<span class="line-text">
			{#if isHandOffRow && task.handOff}
				<span class="hand-who">
					<b>{task.handOff.from}</b>
					<span class="hand-arrow" aria-hidden="true">→</span>
					<b>{task.handOff.to}</b>
				</span>
				<span class="hand-what">{handOffLine}</span>
				{#if task.sub}<span class="sub">{task.sub}</span>{/if}
			{:else}
				<b class="task-title">{task.title}</b>
				{#if task.sub}<span class="sub">{task.sub}</span>{/if}
			{/if}
		</span>
		<span class="row-btn key" class:next-primary={task.finishes} class:next-key={!task.finishes}>
			<span class="when-closed">
				{#if task.finishes}<span class="box" aria-hidden="true"></span>{/if}{task.action}
			</span>
			<span class="when-open">Close</span>
			{#if !task.finishes}
				<span class="chev" aria-hidden="true"></span>
			{:else}
				<span class="chev when-open-chev" aria-hidden="true"></span>
			{/if}
		</span>
	</summary>
	<div class="task-body">
		<TaskDetail {task} showWhoLink={!inProfile} {inProfile} onsaved={handleSaved} />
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
	details.task-row > summary.task-summary:hover .task-title {
		text-decoration: underline 1px;
		text-underline-offset: 4px;
	}
	details.task-row.in-group > summary.task-summary > .line-text {
		padding-inline-start: var(--space-4);
	}
	details.task-row.in-group > .task-body {
		padding-inline-start: var(--space-4);
	}
	details.task-row[open]:not([data-shutting='yes']):not(:has(:global(.saved))) {
		margin: var(--space-2) calc(-1 * var(--space-3));
		padding: 0 var(--space-3);
		background: var(--surface);
		border: 2px solid var(--text-strong);
		border-radius: var(--radius);
	}
	@media (max-width: 699px) {
		details.task-row[open]:not([data-shutting='yes']):not(:has(:global(.saved))) {
			margin: var(--space-2) calc(-1 * var(--space-2));
			padding: 0 var(--space-2);
		}
		details.task-row.in-group > summary.task-summary > .line-text,
		details.task-row.in-group > .task-body {
			padding-inline-start: var(--space-3);
		}
	}
	@container tasks (min-width: 500px) {
		details.task-row > summary.task-summary {
			grid-template-columns: 56cqi minmax(0, 1fr);
		}
	}
	@container tasks (min-width: 760px) {
		details.task-row > summary.task-summary {
			grid-template-columns: 42cqi minmax(0, 1fr);
		}
	}
	.line-text {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}
	.task-title {
		color: var(--text-strong);
		font-weight: 600;
		line-height: var(--lh-tight);
	}
	.hand-who {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2);
		font-size: var(--fs-h2);
		font-weight: 600;
		line-height: var(--lh-tight);
		color: var(--text-strong);
	}
	.hand-arrow {
		color: var(--text-muted);
		font-weight: 400;
	}
	.hand-what {
		font-size: var(--fs-label);
		color: var(--text-muted);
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
		width: 1em;
		height: 1em;
		border: 2px solid currentColor;
		border-radius: 3px;
		flex: none;
	}
	details.task-row:not([open]) > summary.task-summary .when-open,
	details.task-row:global([data-shutting='yes']) > summary.task-summary .when-open,
	details.task-row:not([open]) > summary.task-summary .when-open-chev,
	details.task-row:global([data-shutting='yes']) > summary.task-summary .when-open-chev {
		display: none;
	}
	details.task-row[open]:not([data-shutting='yes']) > summary.task-summary .when-closed {
		display: none;
	}
	details.task-row[open]:not([data-shutting='yes']) > summary.task-summary .row-btn.next-primary {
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
	details.task-row[open]:not([data-shutting='yes']) > summary.task-summary .chev {
		transform: rotate(180deg);
	}
	details.task-row:has(:global(.saved)) > summary.task-summary {
		display: none;
	}
	details.task-row.in-group:has(:global(.saved)) > .task-body {
		padding-inline-start: 0;
	}
</style>
