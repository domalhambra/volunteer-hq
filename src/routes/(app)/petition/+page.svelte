<script lang="ts">
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	const n = (x: number) => x.toLocaleString('en-US');
	const share = $derived(data.goal ? Math.min(1, data.numbers.inHand / data.goal.signatures) : 0);
	const cells = $derived(Array.from({ length: 100 }, (_, i) => i < Math.round(share * 100)));
	const maxPlace = $derived(Math.max(1, ...data.byPlace.map((p) => p.average)));
</script>

<svelte:head>
	<title>Petition | Volunteer HQ</title>
</svelte:head>

<main class="wide">
	<h1>Petition</h1>
	{#if !data.on}<p class="attention">The petition add-on is off. Turn it on in Settings.</p>{/if}
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	<section class="card stack">
		{#if data.goal}
			<p class="big"><strong>{n(data.numbers.inHand)}</strong> of {n(data.goal.signatures)} signatures in hand{data.goal.by ? `, by ${data.goal.by}` : ''}.</p>
			<div class="units" role="img" aria-label={`${Math.round(share * 100)} percent of the goal`}>
				{#each cells as on, i (i)}<span class:on></span>{/each}
			</div>
			<p class="quiet">Each square is 1 percent of the goal. A filled square is in hand.</p>
		{:else}
			<p class="big"><strong>{n(data.numbers.inHand)}</strong> signatures in hand.</p>
			{#if data.organizer}<p><a href="/settings">Set the goal and the date</a></p>{/if}
		{/if}
		<p>In hand is the ones checked and found good ({n(data.numbers.validated)}), plus the ones turned in and not checked yet ({n(Math.max(0, data.numbers.turnedIn - data.numbers.checked))}).</p>
		<p class="quiet">Still with volunteers, by their own estimate: about {n(data.numbers.estimate)}. These are not in the count.</p>
	</section>

	<div class="grid">
		<section class="card stack">
			<h2>Pace</h2>
			<p>Over the last 14 days: about <strong>{n(data.pace.held)}</strong> a day came in.</p>
			{#if data.pace.needed !== null}
				<p>To reach the goal in {data.pace.daysLeft} {data.pace.daysLeft === 1 ? 'day' : 'days'}: <strong>{n(data.pace.needed)}</strong> a day.</p>
				<p class="pill" class:gap={data.pace.held < data.pace.needed}>{data.pace.held >= data.pace.needed ? 'On pace' : 'Behind pace'}</p>
			{/if}
		</section>
		<section class="card stack">
			<h2>The next 7 days</h2>
			<p>From the shifts booked, about <strong>{n(data.forecast)}</strong> more signatures.</p>
			<p class="quiet">That is {data.perShift} per volunteer per shift, from the shifts with a count.</p>
		</section>
	</div>

	{#if data.byPlace.length}
		<section class="card stack">
			<h2>Signatures per volunteer per shift, by place</h2>
			<ul class="plain">
				{#each data.byPlace as p (p.name)}
					<li class="bar">
						<span class="label">{p.name}</span>
						<span class="track"><span class="fill" style={`width: ${(p.average / maxPlace) * 100}%`}></span></span>
						<span>{p.average} ({p.shifts} {p.shifts === 1 ? 'shift' : 'shifts'})</span>
					</li>
				{/each}
			</ul>
			<details>
				<summary>See this as a table</summary>
				<table>
					<thead><tr><th>Place</th><th>Per volunteer per shift</th><th>Shifts counted</th></tr></thead>
					<tbody>{#each data.byPlace as p (p.name)}<tr><td>{p.name}</td><td>{p.average}</td><td>{p.shifts}</td></tr>{/each}</tbody>
				</table>
			</details>
		</section>
	{/if}

	<details class="card">
		<summary>All the numbers as a table</summary>
		<table>
			<tbody>
				<tr><th>Collected on shifts (volunteers' own counts)</th><td>{n(data.numbers.collected)}</td></tr>
				<tr><th>Turned in to the campaign</th><td>{n(data.numbers.turnedIn)}</td></tr>
				<tr><th>Checked</th><td>{n(data.numbers.checked)}</td></tr>
				<tr><th>Checked and good</th><td>{n(data.numbers.validated)}</td></tr>
				<tr><th>In hand</th><td>{n(data.numbers.inHand)}</td></tr>
				<tr><th>Still with volunteers (estimate)</th><td>{n(data.numbers.estimate)}</td></tr>
			</tbody>
		</table>
	</details>

	{#if data.organizer}
		<div class="row">
			<a class="button" href="/petition/sheets">Who has sheets{data.holders !== null ? ` · ${data.holders}` : ''}</a>
			{#if data.moved}<a class="ghost" href="/petition/handoff">Log a handoff</a>{/if}
		</div>
		{#if data.moved}
			<form method="POST" action="?/check" class="card stack">
				<h2>Record a check</h2>
				<p class="quiet">When the campaign checks a batch of signatures.</p>
				<div class="row">
					<label for="cdate">Date</label><input id="cdate" type="date" name="date" style="max-width: 12rem" />
					<label for="checked">How many checked</label><input id="checked" type="number" name="checked" min="1" style="max-width: 8rem" />
					<label for="good">How many good</label><input id="good" type="number" name="good" min="0" style="max-width: 8rem" />
				</div>
				<p><button class="ghost" type="submit">Save the check</button></p>
			</form>
		{/if}
	{/if}
</main>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.big {
		font-size: 1.75rem;
	}
	.units {
		display: grid;
		grid-template-columns: repeat(25, 1fr);
		gap: 3px;
		max-width: 36rem;
	}
	.units span {
		aspect-ratio: 1;
		border: 1px solid #16181d;
		background: #fff;
	}
	.units span.on {
		background: #16181d;
	}
	.bar {
		display: grid;
		grid-template-columns: minmax(8rem, 14rem) 1fr auto;
		gap: 0.75rem;
		align-items: center;
	}
	.track {
		height: 1rem;
		background: #e6e8ed;
		border-radius: 999px;
		overflow: hidden;
	}
	.fill {
		display: block;
		height: 100%;
		background: #1d4ed8;
	}
</style>
