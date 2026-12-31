<script lang="ts">
	import { STEPS, type StepId } from './types';
	import { stepOf, stepWords } from './steps';

	/** `short` shows "3 of 8" under the marks, for a list where the group already names the step. */
	let { step, short = false }: { step: StepId; short?: boolean } = $props();
	const at = $derived(stepOf(step)?.n ?? 0);
</script>

<span class="track" class:short title={stepWords(step)}>
	{#if at > 0}
		<span class="marks" aria-hidden="true">
			{#each STEPS as s (s.id)}<i class:past={s.n < at} class:here={s.n === at}></i>{/each}
		</span>
	{/if}
	<span class="words">{#if short && at > 0}<span aria-hidden="true">{at} of {STEPS.length}</span><span class="sr">{stepWords(step)}</span>{:else}{stepWords(step)}{/if}</span>
</span>

<style>
	/* The words always sit under the marks, so rows line up however long a step's name is */
	.track { display: inline-flex; flex-direction: column; align-items: flex-start; gap: var(--space-1); }
	.track.short { flex-flow: row wrap; align-items: center; gap: var(--space-1) var(--space-3); }
	.marks { display: inline-flex; gap: var(--space-1); flex: none; }
	.marks i { width: var(--mark-w); height: var(--mark-h); border-radius: 3px; background: var(--section-300); }
	.marks i.past { background: var(--section-600); }
	.marks i.here { background: var(--next-action); }
	.words { font-size: var(--fs-label); color: var(--text-muted); }
</style>
