<script lang="ts">
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>After a shift | Volunteer HQ</title>
</svelte:head>

<main>
	<p><a href="/schedule">Back to the schedule</a></p>
	<h1>How did it go?</h1>
	<p class="lead">{data.title}</p>
	<form method="POST" action="?/save" class="stack">
		<input type="hidden" name="shift" value={data.key} />
		{#each data.people as p (p.key)}
			<input type="hidden" name="booking" value={p.key} />
			<fieldset>
				<legend>{p.name}</legend>
				{#each [['showed', 'Showed up'], ['late', 'Came late'], ['no-show', "Didn't show"]] as [v, l] (v)}
					<label class="choice"><input type="radio" name={`att:${p.key}`} value={v} checked={(p.attendance ?? 'showed') === v} />{l}</label>
				{/each}
				<label class="choice"><input type="checkbox" name={`plus:${p.key}`} value="1" checked={p.plusOne} />Brought one more person</label>
				{#if data.petition}
					<div class="row" style="flex-basis: 100%">
						<label for={`sig-${p.key}`}>Signatures collected</label>
						<input id={`sig-${p.key}`} type="number" min="0" name={`sig:${p.key}`} value={p.signatures ?? ''} style="max-width: 8rem" />
					</div>
				{/if}
			</fieldset>
		{:else}
			<p class="card">Nobody was booked on this shift.</p>
		{/each}
		<p><button class="button" type="submit">Save</button></p>
	</form>
	<form method="POST" action="?/skip">
		<input type="hidden" name="shift" value={data.key} />
		<button class="link" type="submit">Skip this shift</button>
	</form>
</main>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
</style>
