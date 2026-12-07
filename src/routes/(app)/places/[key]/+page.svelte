<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import PlaceForm from '../../../../lib/components/PlaceForm.svelte';
	import Marks from '../../../../lib/components/Marks.svelte';
	import { dateWords, timeWords } from '../../../../lib/schedule/dates';
	import { placeAnchor } from '../../../../lib/schedule/placeAnchor';
	import { actionFrom, withFrom } from '../../../../lib/components/jobLink';
	let { data, form }: PageProps = $props();
	const name = $derived(data.place?.name ?? data.event?.event ?? 'This place');
	const BUSY: Record<string, string> = { busy: 'Busy', some: 'Some people', quiet: 'Quiet' };
	const BACK: Record<string, string> = { yes: 'Would go back', maybe: 'Might go back', no: 'Would not go back' };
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
				<p>One-time event{data.event.private ? '. Private: volunteers do not see it.' : ''}</p>
				{#if data.event.notes}<p class="quiet">{data.event.notes}</p>{/if}
			{/if}
			{#if data.lines.length}
				<dl class="hours">
					{#each data.lines as l (l.time + l.days)}<dt>{l.time}</dt><dd>{l.days}</dd>{/each}
				</dl>
			{:else if data.event}
				<p>{dateWords(data.event.date)}</p>
			{:else if data.place?.days}
				<p>{data.place.days}</p>
			{/if}
			{#if data.place && data.canFlag}
				<!-- Question 13.8, ruled: a flag on the place. Its shifts stay bookable; volunteers read "Place to be confirmed". -->
				<form method="POST" action="?/confirm" class="confirm">
					<input type="hidden" name="on" value={data.place.to_confirm ? '0' : '1'} />
					<button class="key key-row" aria-pressed={data.place.to_confirm} type="submit">Place to be confirmed</button>
				</form>
				<p class="quiet">
					{data.place.to_confirm
						? 'Volunteers see "Place to be confirmed" and "We message you the place the day before." They can still book.'
						: 'Turn this on when the place is not set yet. Volunteers can still book.'}
				</p>
			{/if}
		</div>
		{#if data.moved && data.place && !data.editing}
			<div class="tools"><Button variant="action" href={withFrom(`/places/${encodeURIComponent(data.key)}?edit=1`, `/places/${encodeURIComponent(data.key)}`)} job>Change days, times or spots</Button></div>
		{/if}
	</div>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if data.editing && data.values}
		<form method="POST" action={actionFrom('?/change', data.from)} class="paper card">
			<input type="hidden" name="from" value={data.from} />
			<PlaceForm values={data.values} changing submit="Save the changes" />
		</form>
	{/if}

	<section class="paper">
		<div class="plate"><h2>{data.event ? 'Shifts' : 'The next 4 weeks'}</h2></div>
		{#if data.shifts.length === 0}<p class="card quiet">No shifts yet.</p>{/if}
		<ul class="rows">
			{#each data.shifts as s (s.key)}
				{@const atFloor = s.spots <= s.booked}
				<li>
					<div class="main">
						<p>
							<a href={`/schedule?day=${s.date}#${placeAnchor(s.where.key)}`}><strong>{dateWords(s.date)}</strong></a>, {timeWords(s.start, s.end)}
						</p>
						<p class="quiet">{s.people.map((p) => p.short).join(', ') || 'Nobody yet'}</p>
						{#if data.moved && atFloor && s.booked > 0}
							<p class="hint">{s.booked} {s.booked === 1 ? 'person is' : 'people are'} booked. Move someone first.</p>
						{/if}
					</div>
					<div class="act">
						<Marks
							booked={s.people.filter((p) => p.state !== 'pencilled').length}
							pencilled={s.people.filter((p) => p.state === 'pencilled').length}
							open={s.open}
						/>
						{#if data.moved}
							<span class="spotstep">
								Spots
								<form method="POST" action="?/spots" class="inline">
									<input type="hidden" name="shift" value={s.key} />
									<input type="hidden" name="spots" value={s.spots - 1} />
									<button type="submit" class="key key-row" disabled={s.spots - 1 < Math.max(1, s.booked)} aria-label={`One fewer spot, ${dateWords(s.date)}`}>&minus;</button>
								</form>
								<output>{s.spots}</output>
								<form method="POST" action="?/spots" class="inline">
									<input type="hidden" name="shift" value={s.key} />
									<input type="hidden" name="spots" value={s.spots + 1} />
									<button type="submit" class="key key-row" disabled={s.spots >= 99} aria-label={`One more spot, ${dateWords(s.date)}`}>+</button>
								</form>
							</span>
						{:else}
							<span>{s.spots} {s.spots === 1 ? 'spot' : 'spots'}</span>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	</section>

	{#if data.said.length}
		<section class="paper">
			<div class="plate"><h2>What volunteers said</h2></div>
			<ul class="rows">
				{#each data.said as s, i (i)}
					<li>
						<div class="main">
							<p><strong>{s.name}</strong>, {dateWords(s.date)}</p>
							<p class="quiet">{[s.busy && BUSY[s.busy], s.goBack && BACK[s.goBack]].filter(Boolean).join('. ')}</p>
							{#if s.note}<p>{s.note}</p>{/if}
						</div>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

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
			<Button variant="row">Remove {name}</Button>
		</form>
		<p class="quiet">Removing takes off the shifts with nobody on them. Shifts with people stay until you move those people.</p>
	{:else}
		<p class="quiet">To change this place, change the workbook.</p>
	{/if}
</main>
