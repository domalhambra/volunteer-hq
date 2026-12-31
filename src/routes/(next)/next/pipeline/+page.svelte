<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import type { PageProps } from './$types';
	import { STEPS, type StepId } from '../../../../lib/next/types';
	import AddPerson from '../../../../lib/next/AddPerson.svelte';
	import PipelineStep from '../../../../lib/next/pipeline/PipelineStep.svelte';
	import PipelineEmails from '../../../../lib/next/pipeline/PipelineEmails.svelte';
	import { moves } from '../../../../lib/next/motion';
	import {
		computePipelineMoves,
		movedSentence,
		runFlights,
		type FlightTarget,
		type StepPersonRef
	} from '../../../../lib/next/pipeline/flight';

	let { data }: PageProps = $props();

	const pipeline = $derived(data.pipeline);
	const allSteps = $derived([...pipeline.steps, pipeline.resting]);

	function zeroRecord(): Record<StepId, number> {
		const rec = { resting: 0 } as Record<StepId, number>;
		for (const s of STEPS) rec[s.id] = 0;
		return rec;
	}

	let openStep = $state<StepId | null>(null);
	$effect(() => {
		if (data.openStep) openStep = data.openStep;
	});

	/** Temporary count offsets held while name chips are gliding from old step to new step. */
	let pendingDelta = $state<Record<StepId, number>>(zeroRecord());
	/** Person key -> step id for volunteers who moved during this visit. */
	let arrivedByPerson = $state<Record<string, StepId>>({});
	/** Steps waiting for incoming flights to land before revealing "Just arrived" words. */
	let incomingByStep = $state<Record<StepId, number>>(zeroRecord());
	let statusWords = $state('');

	let lastSteps: Map<string, StepId> | null = null;
	let cancelFlights: (() => void) | null = null;
	let pendingRaf = 0;

	const shownCounts = $derived.by(() => {
		const out = zeroRecord();
		for (const s of allSteps) {
			out[s.id] = Math.max(0, s.count + (pendingDelta[s.id] ?? 0));
		}
		return out;
	});

	function arrivedFor(stepId: StepId): { names: string[]; keys: Set<string> } {
		const step = allSteps.find((s) => s.id === stepId);
		if (!step) return { names: [], keys: new Set() };
		const names: string[] = [];
		const keys = new Set<string>();
		for (const p of step.people) {
			if (arrivedByPerson[p.person.who.key] === stepId) {
				names.push(p.person.who.name);
				keys.add(p.person.who.key);
			}
		}
		return { names, keys };
	}

	// Compare person -> step map before and after `invalidateAll`.
	// Only `allSteps` is tracked; internal flight state is updated inside `untrack`
	// so state writes never re-trigger this effect and cancel a queued flight.
	$effect(() => {
		const currentSteps = allSteps;
		const flatPeople: StepPersonRef[] = currentSteps.flatMap((s) =>
			s.people.map((p) => ({
				key: p.person.who.key,
				name: p.person.who.name,
				step: s.id
			}))
		);

		untrack(() => {
			const res = computePipelineMoves(lastSteps, flatPeople);
			lastSteps = res.nextSteps;

			// Drop stale arrival tags if someone moved elsewhere or left.
			const nextArrived: Record<string, StepId> = {};
			for (const [k, sid] of Object.entries(arrivedByPerson)) {
				if (res.nextSteps.get(k) === sid) nextArrived[k] = sid;
			}

			if (res.moved.length === 0) {
				if (Object.keys(nextArrived).length !== Object.keys(arrivedByPerson).length) {
					arrivedByPerson = nextArrived;
				}
				return;
			}

			for (const m of res.moved) {
				nextArrived[m.personKey] = m.toStep;
			}
			arrivedByPerson = nextArrived;
			statusWords = res.moved.map((m) => movedSentence(m.name, m.toStep)).join(' ');

			if (!moves() || res.flights.length === 0) return;

			if (pendingRaf) cancelAnimationFrame(pendingRaf);
			cancelFlights?.();

			const delta = zeroRecord();
			const incoming = zeroRecord();
			for (const f of res.flights) {
				delta[f.fromStep] += 1;
				delta[f.toStep] -= 1;
				incoming[f.toStep] += 1;
			}
			pendingDelta = delta;
			incomingByStep = incoming;

			const stepMeta = new Map(currentSteps.map((s) => [s.id, s]));
			pendingRaf = requestAnimationFrame(() => {
				pendingRaf = 0;
				const targets: FlightTarget[] = res.flights.map((flight) => {
					const targetStep = stepMeta.get(flight.toStep);
					const fromEl = document.getElementById(`pipe-step-${flight.fromStep}`);
					const toEl = document.getElementById(`pipe-step-${flight.toStep}`);
					const shownBefore = Math.max(0, (targetStep?.count ?? 0) + delta[flight.toStep]);
					return {
						flight,
						fromEl,
						toEl,
						targetHeading: targetStep?.heading ?? '',
						targetNum: targetStep?.n ?? 0,
						shownCountBefore: shownBefore,
						onLand: () => {
							pendingDelta = {
								...pendingDelta,
								[flight.fromStep]: Math.max(0, pendingDelta[flight.fromStep] - 1),
								[flight.toStep]: Math.min(0, pendingDelta[flight.toStep] + 1)
							};
							incomingByStep = {
								...incomingByStep,
								[flight.toStep]: Math.max(0, incomingByStep[flight.toStep] - 1)
							};
						}
					};
				});
				cancelFlights = runFlights(targets);
			});
		});
	});

	onDestroy(() => {
		if (pendingRaf) cancelAnimationFrame(pendingRaf);
		cancelFlights?.();
	});

	function handleStepToggle(id: StepId, isOpen: boolean) {
		if (isOpen) {
			openStep = id;
		} else if (openStep === id) {
			openStep = null;
		}
	}

	function pickStep(id: StepId) {
		const details = document.querySelector<HTMLDetailsElement>(`details[data-stage-details="${id}"]`);
		const summary = document.getElementById(`pipe-step-${id}`);
		if (!summary) return;
		if (details && !details.open) {
			// Click the summary so `use:settle` animates open and keeps its own state in sync.
			summary.click();
		}
		openStep = id;
		summary.scrollIntoView({
			block: 'start',
			behavior: moves() ? 'smooth' : 'auto'
		});
		summary.focus({ preventScroll: true });
	}</script>

<svelte:head>
	<title>Pipeline · Volunteer HQ</title>
</svelte:head>

<main class="wrap pipe-main">
	<p class="sr" role="status" aria-live="polite">{statusWords}</p>

	<div class="pipe-top-actions">
		<AddPerson />
	</div>

	{#if pipeline.total === 0}
		<p class="pipe-empty quiet">No volunteers yet. Each volunteer appears at their step once they sign up or are added.</p>
	{/if}

	<div class="pipe-page">
		<ol class="pipe-path" aria-label="Volunteer steps">
			{#each pipeline.steps as step (step.id)}
				{@const arrived = arrivedFor(step.id)}
				<PipelineStep
					{step}
					shownCount={shownCounts[step.id]}
					initialOpen={data.openStep === step.id}
					arrivedNames={arrived.names}
					arrivedKeys={arrived.keys}
					deferArrived={incomingByStep[step.id] > 0}
					ontoggle={handleStepToggle}
				/>
			{/each}
		</ol>

		<div class="pipe-resting">
			<ul class="pipe-resting-list">
				{#each [pipeline.resting] as step (step.id)}
					{@const arrived = arrivedFor(step.id)}
					<PipelineStep
						{step}
						shownCount={shownCounts[step.id]}
						initialOpen={data.openStep === step.id}
						arrivedNames={arrived.names}
						arrivedKeys={arrived.keys}
						deferArrived={incomingByStep[step.id] > 0}
						isResting
						ontoggle={handleStepToggle}
					/>
				{/each}
			</ul>
		</div>
	</div>

	<PipelineEmails
		boxes={pipeline.emailPath}
		intro={pipeline.emailIntro}
		counts={shownCounts}
		onpick={pickStep}
	/>
</main>

<style>
	.pipe-main {
		padding-bottom: var(--space-6);
	}
	.pipe-top-actions {
		display: flex;
		justify-content: flex-end;
		padding-top: var(--space-2);
		padding-bottom: var(--space-2);
	}
	.pipe-empty {
		margin-top: var(--space-2);
		margin-bottom: var(--space-4);
	}
	.pipe-page {
		font-variant-numeric: tabular-nums;
	}
	.pipe-path,
	.pipe-resting-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.pipe-path {
		display: grid;
		gap: var(--space-1);
	}
	.pipe-resting {
		margin-top: var(--space-4);
	}

	/* Vertical connector line linking steps 1 through 8 behind the numbered squares */
	.pipe-path > :global(.pipe-step:not(:first-child))::before {
		content: '';
		position: absolute;
		left: 28px;
		top: -4px;
		height: 32px;
		width: 2px;
		background: var(--border);
		z-index: 1;
		pointer-events: none;
	}
	.pipe-path > :global(.pipe-step:not(:last-child))::after {
		content: '';
		position: absolute;
		left: 28px;
		top: 28px;
		bottom: 0;
		width: 2px;
		background: var(--border);
		z-index: 1;
		pointer-events: none;
	}

	@media (max-width: 759px) {
		.pipe-path > :global(.pipe-step:not(:first-child))::before {
			left: 20px;
			top: -4px;
			height: 26px;
		}
		.pipe-path > :global(.pipe-step:not(:last-child))::after {
			left: 20px;
			top: 22px;
			bottom: 0;
		}
	}

	/* Flying volunteer name chip and off-screen edge signpost (mounted on document.body) */
	:global(.pipe-fly-chip) {
		position: fixed;
		left: 0;
		top: 0;
		z-index: 200;
		pointer-events: none;
		padding: var(--space-1) var(--space-3);
		border-radius: var(--radius-key);
		background: var(--next-sand);
		color: var(--text);
		border: 1px solid var(--border);
		font-family: var(--font);
		font-size: var(--fs-label);
		font-weight: 600;
		white-space: nowrap;
	}
	:global(.pipe-post) {
		position: fixed;
		z-index: 90;
		bottom: var(--space-4);
		pointer-events: none;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		box-sizing: border-box;
		padding: var(--space-2) var(--space-4);
		background: var(--surface-raised);
		color: var(--text);
		border: 2px solid var(--text);
		border-radius: var(--radius);
		font-family: var(--font);
		font-variant-numeric: tabular-nums;
	}
	:global(.pipe-post.is-above) {
		top: var(--space-4);
		bottom: auto;
	}
	:global(.pipe-post-num) {
		width: 28px;
		height: 28px;
		display: grid;
		place-items: center;
		border: 2px solid var(--text);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 600;
		flex: none;
	}
	:global(.pipe-post-title) {
		font-size: var(--fs-body);
		font-weight: 600;
	}
	:global(.pipe-post-count) {
		font-size: var(--fs-label);
		color: var(--text-muted);
		white-space: nowrap;
	}
	:global(.pipe-post-way) {
		font-size: var(--fs-h2);
		font-weight: 600;
	}
	:global(.pipe-post.is-going) {
		opacity: 0;
		transition: opacity 0.18s ease-in;
	}
</style>
