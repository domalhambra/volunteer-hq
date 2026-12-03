<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>After a shift | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href="/schedule">Back to the schedule</a></p>
	<h1>How did it go?</h1>
	<p class="lead">{data.title}</p>
	<form method="POST" action="?/save" class="stack">
		<input type="hidden" name="shift" value={data.key} />
		{#each data.people as p (p.key)}
			<input type="hidden" name="booking" value={p.key} />
			<fieldset class="paper card">
				<legend>{p.name}</legend>
				{#each [['showed', 'Showed up'], ['late', 'Came late'], ['no-show', "Didn't show"]] as [v, l] (v)}
					<label class="choice"><input type="radio" name={`att:${p.key}`} value={v} checked={(p.attendance ?? 'showed') === v} />{l}</label>
				{/each}
				<label class="choice"><input type="checkbox" name={`plus:${p.key}`} value="1" checked={p.plusOne} />Brought one more person</label>
				{#if data.petition}
					<div class="row full">
						<label for={`sig-${p.key}`}>Signatures collected</label>
						<input id={`sig-${p.key}`} type="number" min="0" name={`sig:${p.key}`} value={p.signatures ?? ''} />
					</div>
				{/if}
			</fieldset>
		{:else}
			<p class="paper card">Nobody was booked on this shift.</p>
		{/each}
		<p><Button variant="primary">Save</Button></p>
	</form>
	<form method="POST" action="?/skip">
		<input type="hidden" name="shift" value={data.key} />
		<Button variant="quiet">Skip this shift</Button>
	</form>
</main>

<style>
	.full {
		flex-basis: 100%;
	}
</style>
