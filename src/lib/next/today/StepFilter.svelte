<script lang="ts">
	import { STEPS, type StepId } from '../types';
	import AddPerson from '../AddPerson.svelte';

	let { step }: { step: StepId | null } = $props();

	function pick(e: Event & { currentTarget: HTMLSelectElement }) {
		const value = e.currentTarget.value;
		if (!value) {
			window.location.assign('/next');
			return;
		}
		const form = e.currentTarget.form;
		if (form && typeof form.requestSubmit === 'function') {
			form.requestSubmit();
		} else {
			window.location.assign(`/next?step=${encodeURIComponent(value)}`);
		}
	}
</script>

<div class="step-filter" class:is-on={step !== null}>
	<form class="step-form" method="get" action="/next">
		<label for="step-filter">Filter by step</label>
		<select id="step-filter" name="step" onchange={pick}>
			<option value="" selected={step === null}>Every Step</option>
			{#each STEPS as s (s.id)}
				<option value={s.id} selected={step === s.id}>{s.n}. {s.name}</option>
			{/each}
		</select>
		<noscript><button class="key next-key" type="submit">Show</button></noscript>
	</form>
	{#if step !== null}
		<a class="key next-key show-all" href="/next">Show Every Step</a>
	{/if}
	<div class="add-person">
		<AddPerson />
	</div>
</div>

<style>
	.step-filter {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-2) var(--space-3);
	}
	.step-form {
		display: contents;
	}
	label {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-h);
		font-weight: 600;
		white-space: nowrap;
	}
	select {
		flex: 1 1 14rem;
		min-width: 10rem;
		max-width: 21rem;
		min-height: var(--control-h);
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		text-overflow: ellipsis;
	}
	.step-filter.is-on select {
		border: 2px solid var(--text-strong);
		font-weight: 600;
	}
	.show-all {
		white-space: nowrap;
	}
	.add-person {
		flex: none;
	}
	@media (max-width: 599px) {
		label {
			flex: 1 1 100%;
			min-height: 0;
		}
		select {
			flex: 1 1 10rem;
			min-width: 0;
		}
		.show-all {
			order: 2;
		}
	}
</style>
