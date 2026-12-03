<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import PlaceForm from '../../../../lib/components/PlaceForm.svelte';
	import Marks from '../../../../lib/components/Marks.svelte';
	import { dateWords, timeWords } from '../../../../lib/schedule/dates';
	let { data, form }: PageProps = $props();
	const name = $derived(data.place?.name ?? data.event?.event ?? 'This place');
	const address = $derived(data.place?.address ?? data.event?.address ?? null);
</script>

<svelte:head>
	<title>{name} | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	<p><a class="back" href="/places">Back to places</a></p>
	<div class="head">
		<div class="head-title">
			<h1>{name}</h1>
			{#if address}<p>{address}</p>{/if}
			{#if data.event}
				<p>One-time event, {dateWords(data.event.date)}{data.event.private ? '. Private: volunteers do not see it.' : ''}</p>
				{#if data.event.notes}<p class="quiet">{data.event.notes}</p>{/if}
			{:else if data.pattern}
				<p>{data.pattern}</p>
			{:else if data.place?.days}
				<p>{data.place.days}</p>
			{/if}
		</div>
		{#if data.moved && data.place && !data.editing}
			<div class="tools"><Button variant="action" href="?edit=1">Change days, times or spots</Button></div>
		{/if}
	</div>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if data.editing && data.values}
		<form method="POST" action="?/change" class="paper card">
			<PlaceForm values={data.values} changing submit="Save the changes" />
		</form>
	{/if}

	<section class="paper">
		<div class="plate"><h2>{data.event ? 'Shifts' : 'The next 4 weeks'}</h2></div>
		{#if data.shifts.length === 0}<p class="card quiet">No shifts yet.</p>{/if}
		<ul class="list">
			{#each data.shifts as s (s.key)}
				<li class="shift">
					<div>
						<a href={`/schedule?day=${s.date}`}><strong>{dateWords(s.date)}</strong></a>
						<p>{timeWords(s.start, s.end)}</p>
						<p class="quiet">{s.people.map((p) => p.short).join(', ') || 'Nobody yet'}</p>
					</div>
					<div class="row">
						<Marks
							booked={s.people.filter((p) => p.state !== 'pencilled').length}
							pencilled={s.people.filter((p) => p.state === 'pencilled').length}
							open={s.open}
						/>
						{#if data.moved}
							<form method="POST" action="?/spots" class="row">
								<input type="hidden" name="shift" value={s.key} />
								<label for={`sp-${s.key}`}>Spots</label>
								<input id={`sp-${s.key}`} type="number" name="spots" min="1" max="99" value={s.spots} />
								<Button variant="row">Save</Button>
							</form>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	</section>

	{#if data.moved && data.event}
		<form method="POST" action="?/shift" class="paper card row">
			<strong>Add another shift</strong>
			<label for="s1">From</label><input id="s1" type="time" name="start" />
			<label for="s2">to</label><input id="s2" type="time" name="end" />
			<label for="s3">Spots</label><input id="s3" type="number" name="spots" min="1" max="99" value="2" />
			<Button variant="action">Add</Button>
		</form>
	{/if}

	{#if data.moved}
		<form method="POST" action="?/remove">
			<Button variant="quiet">Remove {name}</Button>
		</form>
		<p class="quiet">Removing takes off the shifts with nobody on them. Shifts with people stay until you move those people.</p>
	{:else}
		<p class="quiet">To change this place, change the workbook.</p>
	{/if}
</main>

<style>
	.shift {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-2) var(--gap-row);
	}
</style>
