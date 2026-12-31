<script lang="ts">
	import type { StepId } from '../types';
	import type { PipelinePerson, PipelineStep } from './types';
	import { settle } from '../settle';
	import Figure from '../motion/Figure.svelte';
	import Facts from '../Facts.svelte';
	import MoreRows from '../today/MoreRows.svelte';
	import TaskRow from '../today/TaskRow.svelte';
	import { formatArrivedSummary } from './flight';

	const SHOW_FIRST = 10;

	let {
		step,
		shownCount,
		initialOpen = false,
		arrivedNames = [],
		arrivedKeys = new Set<string>(),
		deferArrived = false,
		isResting = false,
		ontoggle
	}: {
		step: PipelineStep;
		shownCount: number;
		initialOpen?: boolean;
		arrivedNames?: readonly string[];
		arrivedKeys?: ReadonlySet<string>;
		deferArrived?: boolean;
		isResting?: boolean;
		ontoggle?: (id: StepId, open: boolean) => void;
	} = $props();

	const isEmpty = $derived(step.count === 0 && step.earlier.length === 0);
	const arrivedSummary = $derived(formatArrivedSummary(arrivedNames));

	type GroupedSlice = { heading: string | null; people: PipelinePerson[] };

	function groupSlice(items: readonly PipelinePerson[], hasBothTaskAndWaiting: boolean): GroupedSlice[] {
		const groups: GroupedSlice[] = [];
		for (const item of items) {
			const heading =
				item.tasks.length > 0
					? hasBothTaskAndWaiting
						? 'Tasks For You'
						: null
					: isResting
						? null
						: item.waitingGroup;
			const last = groups[groups.length - 1];
			if (last && last.heading === heading) last.people.push(item);
			else groups.push({ heading, people: [item] });
		}
		return groups;
	}

	const hasTaskRows = $derived(step.people.some((p) => p.tasks.length > 0));
	const hasWaitRows = $derived(step.people.some((p) => p.tasks.length === 0));
	const hasBoth = $derived(hasTaskRows && hasWaitRows);

	const firstPeople = $derived(step.people.slice(0, SHOW_FIRST));
	const morePeople = $derived(step.people.slice(SHOW_FIRST));
	const firstGroups = $derived(groupSlice(firstPeople, hasBoth));
	const moreGroups = $derived.by(() => {
		const raw = groupSlice(morePeople, hasBoth);
		const lastFirstHeading = firstGroups[firstGroups.length - 1]?.heading ?? null;
		return raw.map((g, i) => (i === 0 && g.heading === lastFirstHeading ? { ...g, heading: null } : g));
	});

	function handleToggle(e: Event) {
		const el = e.currentTarget as HTMLDetailsElement;
		ontoggle?.(step.id, el.open);
	}
</script>

{#snippet personList(groups: readonly GroupedSlice[])}
	{#each groups as group, gi (group.heading ?? `g-${gi}`)}
		{#if group.heading}
			<h3 class="pipe-group-head">{group.heading}</h3>
		{/if}
		<ul class="pipe-people">
			{#each group.people as item (item.person.who.key)}
				{@const arrived = arrivedKeys.has(item.person.who.key)}
				{#if item.tasks.length > 0}
					<li class="pipe-person-item has-task" data-person-key={item.person.who.key}>
						{#if item.person.star || arrived}
							<div class="pipe-person-badges">
								{#if item.person.star}
									<span class="pipe-star-tag">★ Priority</span>
								{/if}
								{#if arrived}
									<span class="pipe-arrived-tag">Just arrived</span>
								{/if}
							</div>
						{/if}
						{#each item.tasks as task (task.id)}
							<TaskRow {task} jobTitle="" />
						{/each}
						{#if item.person.facts.length > 0}
							<div class="pipe-person-facts">
								<Facts facts={item.person.facts} />
							</div>
						{/if}
					</li>
				{:else}
					<li class="pipe-person-item is-quiet" data-person-key={item.person.who.key}>
						<div class="pipe-quiet-row">
							<span class="pipe-person-who">
								<a class="pipe-person-link" href={item.person.who.href}>{item.person.who.name}</a>
								{#if item.person.star}
									<span class="pipe-star-tag">★ Priority</span>
								{/if}
								{#if arrived}
									<span class="pipe-arrived-tag">Just arrived</span>
								{/if}
								{#if item.person.quadrant}
									<span class="pipe-quad"><span class="sr">Quadrant </span>{item.person.quadrant}</span>
								{/if}
							</span>
							{#if item.person.facts.length > 0}
								<div class="pipe-quiet-facts">
									<Facts facts={item.person.facts} />
								</div>
							{/if}
						</div>
					</li>
				{/if}
			{/each}
		</ul>
	{/each}
{/snippet}

{#snippet stepHeaderContent()}
	{#if !isResting}
		<span class="pipe-num">
			<span class="sr">Step </span>{step.n}
		</span>
	{/if}
	<span class="pipe-step-title">{step.heading}</span>
	<span class="pipe-step-move">{step.moveText}</span>
	<span class="pipe-step-right">
		<span class="pipe-step-count">
			<span class="pipe-count-num"><Figure value={shownCount} /></span>
			<span class="pipe-count-word">{shownCount === 1 ? 'volunteer' : 'volunteers'}</span>
		</span>
		{#if step.taskCount > 0}
			<span class="pipe-step-tasks">
				{step.taskCount} {step.taskCount === 1 ? 'task for you' : 'tasks for you'}
			</span>
		{/if}
	</span>
	<span class="pipe-step-preview">
		<span class="pipe-step-names" class:is-nobody={step.count === 0}>{step.previewNames}</span>
		{#if arrivedSummary}
			<span class="pipe-arrived-line" class:is-coming={deferArrived}>{arrivedSummary}</span>
		{/if}
		{#if step.earlier.length > 0}
			<span class="pipe-step-also">
				Plus {step.earlier.length} {step.earlier.length === 1 ? 'volunteer' : 'volunteers'} with an earlier shift to finish
			</span>
		{/if}
	</span>
	{#if !isEmpty}
		<span class="pipe-caret" aria-hidden="true"></span>
	{/if}
{/snippet}

<li class="pipe-step" class:is-resting={isResting} class:is-empty={isEmpty} data-stage-id={step.id}>
	{#if isEmpty}
		<div class="pipe-step-btn is-disabled" id="pipe-step-{step.id}" aria-disabled="true">
			{@render stepHeaderContent()}
		</div>
	{:else}
		<details
			class="pipe-step-details"
			open={initialOpen}
			use:settle
			ontoggle={handleToggle}
			data-stage-details={step.id}
		>
			<summary class="pipe-step-btn" id="pipe-step-{step.id}">
				{@render stepHeaderContent()}
			</summary>

			<div class="pipe-step-card">
				{@render personList(firstGroups)}

				{#if morePeople.length > 0}
					<MoreRows count={morePeople.length}>
						<div class="pipe-more-wrap">
							{@render personList(moreGroups)}
						</div>
					</MoreRows>
				{/if}

				{#if step.earlier.length > 0}
					<h3 class="pipe-group-head">From an Earlier Shift</h3>
					<p class="pipe-group-note">
						Each volunteer below has booked again, and is counted at the step of the new shift.
					</p>
					<ul class="pipe-people">
						{#each step.earlier as item (item.task.id)}
							<li class="pipe-person-item has-task is-earlier" data-person-key={item.person.who.key}>
								<TaskRow task={item.task} jobTitle="" />
								<p class="pipe-earlier-now">Counted now at {item.nowStepLabel}.</p>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		</details>
	{/if}
</li>

<style>
	.pipe-step {
		position: relative;
	}

	.pipe-step-btn {
		width: 100%;
		scroll-margin-top: var(--space-4);
		min-height: 58px;
		padding: var(--space-2) var(--space-4);
		display: grid;
		grid-template-columns: 30px minmax(220px, 24rem) 8.5rem minmax(0, 1fr) 12px;
		grid-template-areas:
			'num title right preview caret'
			'num move right preview caret';
		column-gap: var(--space-4);
		row-gap: var(--space-1);
		align-items: center;
		text-align: start;
		font-weight: 400;
		line-height: 1.3;
		background: var(--surface);
		color: var(--text);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
		list-style: none;
	}
	summary.pipe-step-btn {
		text-decoration: none;
		background-image: none;
		box-shadow: none;
	}
	summary.pipe-step-btn::-webkit-details-marker {
		display: none;
	}
	summary.pipe-step-btn::after {
		content: none;
		display: none;
	}
	summary.pipe-step-btn:hover,
	summary.pipe-step-btn:active {
		background: var(--surface-raised);
		background-image: none;
		border-color: var(--text);
		color: var(--text);
		text-decoration: none;
		box-shadow: none;
	}
	details.pipe-step-details[open] > summary.pipe-step-btn {
		background: var(--surface-raised);
		background-image: none;
		border-color: var(--text);
		box-shadow: inset 0 0 0 1px var(--text);
		color: var(--text);
		text-decoration: none;
	}
	details.pipe-step-details[open]:global([data-shutting='yes']) > summary.pipe-step-btn {
		background: var(--surface);
		border-color: var(--next-row);
		box-shadow: none;
	}
	.pipe-step-btn.is-disabled {
		background: var(--section-100);
		border: 1px dashed var(--next-row);
		color: var(--text-muted);
		cursor: default;
	}

	.pipe-step.is-resting .pipe-step-btn {
		grid-template-areas:
			'title title right preview caret'
			'move move right preview caret';
	}

	.pipe-num {
		grid-area: num;
		position: relative;
		z-index: 2;
		align-self: start;
		margin-top: var(--space-1);
		width: 30px;
		height: 30px;
		display: grid;
		place-items: center;
		border-radius: var(--radius-key);
		border: 2px solid var(--text);
		background: var(--surface-raised);
		color: var(--text);
		font-size: var(--fs-body);
		font-weight: 600;
		line-height: 1;
	}
	details.pipe-step-details[open]:not([data-shutting='yes']) > summary.pipe-step-btn .pipe-num {
		background: var(--text);
		color: var(--surface-raised);
	}
	.pipe-step-btn.is-disabled .pipe-num {
		background: var(--section-100);
		border: 1px solid var(--border);
		color: var(--text-muted);
	}

	.pipe-step-title {
		grid-area: title;
		align-self: end;
		font-size: var(--fs-body);
		font-weight: 600;
		line-height: 1.25;
		color: var(--text);
		overflow-wrap: break-word;
	}
	.pipe-step-btn.is-disabled .pipe-step-title {
		color: var(--text-muted);
	}

	.pipe-step-move {
		grid-area: move;
		align-self: start;
		font-size: var(--fs-label);
		font-weight: 400;
		line-height: 1.3;
		color: var(--text-muted);
		overflow-wrap: break-word;
	}

	.pipe-step-right {
		grid-area: right;
		display: grid;
		row-gap: var(--space-1);
		align-items: center;
	}
	.pipe-step-count {
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1.25;
		color: var(--text);
		white-space: nowrap;
	}
	.pipe-step-btn.is-disabled .pipe-step-count {
		color: var(--text-muted);
	}
	.pipe-count-num {
		font-size: var(--fs-h2);
		font-weight: 600;
	}
	.pipe-count-word {
		font-weight: 400;
		color: var(--text-muted);
	}
	.pipe-step-tasks {
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1.25;
		color: var(--next-action);
		white-space: nowrap;
	}

	.pipe-step-preview {
		grid-area: preview;
		display: grid;
		gap: var(--space-1);
		justify-items: start;
		min-width: 0;
	}
	.pipe-step-names {
		font-size: var(--fs-label);
		font-weight: 400;
		line-height: 1.35;
		color: var(--text);
		overflow-wrap: anywhere;
	}
	.pipe-step-names.is-nobody {
		color: var(--text-muted);
	}
	.pipe-step-also {
		font-size: var(--fs-label);
		line-height: 1.35;
		color: var(--text-muted);
	}

	.pipe-arrived-line,
	.pipe-arrived-tag {
		display: inline-block;
		padding: 0 var(--space-2);
		border-radius: var(--radius-key);
		background: var(--next-sand);
		color: var(--text);
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1.4;
		transition: opacity 0.2s ease-out;
	}
	.pipe-arrived-line.is-coming {
		opacity: 0;
	}

	.pipe-caret {
		grid-area: caret;
		display: inline-block;
		width: 0;
		height: 0;
		border: 5px solid transparent;
		border-top: 6px solid currentColor;
		border-bottom: 0;
		color: var(--text-muted);
		transition: transform 0.16s ease-out;
	}
	details.pipe-step-details[open]:not([data-shutting='yes']) > summary.pipe-step-btn .pipe-caret {
		color: var(--text);
		transform: rotate(180deg);
	}

	/* Open step card */
	.pipe-step-card {
		position: relative;
		z-index: 2;
		margin-top: var(--space-2);
		margin-bottom: var(--space-2);
		margin-inline-start: calc(var(--space-6) + var(--space-4));
		padding: var(--space-3) var(--space-4);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		display: grid;
		gap: var(--space-3);
		container: tasks / inline-size;
	}
	.pipe-step.is-resting .pipe-step-card {
		margin-inline-start: 0;
	}

	.pipe-group-head {
		margin-top: var(--space-1);
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1.3;
		color: var(--text-muted);
	}
	.pipe-group-head:first-child {
		margin-top: 0;
	}
	.pipe-group-note {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}

	.pipe-people {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}
	.pipe-more-wrap {
		display: grid;
		gap: var(--space-2);
		margin-top: var(--space-2);
	}

	.pipe-person-item {
		background: var(--surface-raised);
		border: 1px solid var(--next-row);
		border-radius: var(--radius-key);
		padding: var(--space-1) var(--space-3);
	}
	.pipe-person-item.is-quiet {
		padding: var(--space-2) var(--space-3);
	}
	.pipe-person-item.has-task:hover,
	.pipe-person-item.is-quiet:hover {
		border-color: var(--border);
	}

	.pipe-person-badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		padding-top: var(--space-1);
	}
	.pipe-star-tag {
		display: inline-block;
		padding: 0 var(--space-2);
		border-radius: var(--radius-key);
		background: var(--next-gold);
		color: var(--next-on-gold);
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1.4;
	}
	.pipe-person-facts {
		padding-bottom: var(--space-2);
	}
	.pipe-person-item:has(:global(details.task-row[open])) .pipe-person-facts,
	.pipe-person-item:has(:global(.saved)) .pipe-person-facts {
		display: none;
	}
	.pipe-earlier-now {
		font-size: var(--fs-label);
		color: var(--text-muted);
		padding-bottom: var(--space-2);
	}

	.pipe-quiet-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-1) var(--space-4);
		align-items: baseline;
	}
	.pipe-person-who {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-2);
		min-width: 0;
	}
	.pipe-person-link {
		font-size: var(--fs-body);
		font-weight: 600;
		color: var(--text);
	}
	.pipe-person-link:hover {
		color: var(--next-action);
	}
	.pipe-quad {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.pipe-quiet-facts {
		min-width: 0;
	}

	@container tasks (min-width: 640px) {
		.pipe-quiet-row {
			grid-template-columns: minmax(170px, 0.75fr) minmax(0, 1.8fr);
		}
	}

	/* Medium screens */
	@media (min-width: 760px) and (max-width: 999px) {
		.pipe-step-btn {
			grid-template-columns: 30px minmax(170px, 1.1fr) 7.5rem minmax(150px, 1fr) 12px;
			column-gap: var(--space-3);
		}
	}

	/* Phones (< 760px) */
	@media (max-width: 759px) {
		.pipe-step-btn {
			min-height: var(--control-h);
			padding: var(--space-2) var(--space-3) var(--space-2) var(--space-2);
			grid-template-columns: 26px minmax(0, 1fr) auto 12px;
			grid-template-areas:
				'num title right caret'
				'. move move move'
				'. preview preview preview';
			column-gap: var(--space-2);
			row-gap: var(--space-1);
			align-items: start;
		}
		.pipe-step.is-resting .pipe-step-btn {
			grid-template-columns: minmax(0, 1fr) auto 12px;
			grid-template-areas:
				'title right caret'
				'move move move'
				'preview preview preview';
		}
		.pipe-num {
			width: 26px;
			height: 26px;
			margin-top: 0;
			font-size: var(--fs-label);
		}
		.pipe-step-title {
			align-self: center;
		}
		.pipe-step-right {
			justify-items: end;
		}
		.pipe-caret {
			margin-top: var(--space-2);
		}
		.pipe-step-card {
			margin-inline-start: var(--space-6);
			padding: var(--space-2) var(--space-3);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.pipe-caret,
		.pipe-arrived-line {
			transition: none;
		}
	}
</style>
