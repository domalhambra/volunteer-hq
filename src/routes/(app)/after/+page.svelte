<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import NextStop from '../../../lib/components/NextStop.svelte';
	import { shown } from '../../../lib/pages';
	let { data }: PageProps = $props();
	const SHEETS = [
		['kept', 'Still with them'],
		['handed', 'Handed to you'],
		['dropped', 'Left at a drop spot']
	];
</script>

<svelte:head>
	<title>After a shift | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href="/schedule">Back to the schedule</a></p>
	{#if data.place}<p class="quiet">{data.place}</p>{/if}
	<h1>How did it go?</h1>
	<p class="lead">{data.title}</p>
	{#if data.petition}<p>{data.total}</p>{/if}
	<form method="POST" action="?/save" class="stack">
		<input type="hidden" name="shift" value={data.key} />
		{#each data.people as p (p.key)}
			<input type="hidden" name="booking" value={p.key} />
			<fieldset class="paper card">
				<legend>{p.name}</legend>
				{#if p.report}<p class="full">{p.report}</p>{/if}
				{#each [['showed', 'Showed up'], ['late', 'Came late'], ['no-show', "Didn't show"]] as [v, l] (v)}
					<label class="choice"><input type="radio" name={`att:${p.key}`} value={v} checked={(p.attendance ?? 'showed') === v} />{l}</label>
				{/each}
				<label class="choice"><input type="checkbox" name={`plus:${p.key}`} value="1" checked={p.plusOne} />Brought one more person</label>
				{#if data.petition}
					<div class="row full">
						<label for={`sig-${p.key}`}>Signatures collected</label>
						<input id={`sig-${p.key}`} type="number" min="0" name={`sig:${p.key}`} value={p.signatures ?? ''} />
					</div>
					{#if p.received}
						<p class="full">Received by {p.received}.</p>
					{:else}
						<fieldset class="full">
							<legend>Where are the sheets now?</legend>
							{#each SHEETS as [v, l] (v)}
								<label class="choice"><input type="radio" name={`sheets:${p.key}`} value={v} checked={p.sheets === v} />{l}</label>
							{/each}
							<label for={`where-${p.key}`}>If left at a drop spot: which spot, and where exactly</label>
							<input id={`where-${p.key}`} type="text" name={`where:${p.key}`} value={p.dropWhere} />
						</fieldset>
					{/if}
				{/if}
			</fieldset>
		{:else}
			<p class="paper card">Nobody was booked on this shift.</p>
		{/each}
		<label for="note">A note about this shift (you can leave this empty)</label>
		<textarea id="note" name="note" rows="3">{data.note}</textarea>
		<div class="row">
			<Button variant="primary">{data.next ? 'Save and go to the next' : 'Save'}</Button>
			<Button variant="row" formaction="?/skip">Skip this shift</Button>
		</div>
	</form>
	{#if data.nextStop && shown('pipeline', data.frame?.hidden)}<NextStop {...data.nextStop} />{/if}
</main>

<style>
	.full {
		flex-basis: 100%;
	}
</style>
