<script lang="ts">
	import type { PageProps } from './$types';
	import Marks from '../../../lib/components/Marks.svelte';
	let { data }: PageProps = $props();
	const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
	const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
</script>

<svelte:head>
	<title>This week's plan | Volunteer HQ</title>
</svelte:head>

<main class="wide">
	<div class="row">
		<div style="flex: 1 1 20rem">
			<p class="quiet">{data.range}</p>
			<h1>This week's plan</h1>
		</div>
		<a class="ghost" href={`/week?week=${data.earlier}`}>Earlier week</a>
		<a class="ghost" href={`/week?week=${data.later}`}>Later week</a>
	</div>
	<p class="lead">{data.sentence}</p>
	<div class="row">
		{#if data.moved}
			<a class="ghost" href={`/week/priorities?week=${data.monday}`}>Change the priorities</a>
		{:else}
			<p class="quiet">Priorities come from the Priorities tab in the workbook. Up to 4 places or events a week.</p>
		{/if}
	</div>
	{#if data.note}<p class="card"><strong>Note:</strong> {data.note}</p>{/if}

	<div class="grid">
		{#each data.slots as s (s.rank)}
			<article class="card stack">
				<p class="quiet">Priority {s.rank}</p>
				<h2>{s.name}</h2>
				{#if s.shifts.length === 0}
					<p class="attention">No shifts at {s.typed} this week.</p>
				{:else}
					<Marks booked={s.booked} pencilled={s.pencilled} open={s.open} />
					<p class="pill" class:gap={s.open > 0}>{s.open === 0 ? 'Covered' : `Still needs ${s.open}`}</p>
					{#if s.open > 0}
						{@const first = s.shifts.find((x) => x.open > 0)}
						{#if first}<a class="dark" href={`/refill?shift=${encodeURIComponent(first.key)}`}>Fill these spots</a>{/if}
					{:else}
						<a class="ghost" href={`/schedule?zoom=7&day=${data.monday}`}>See who is going</a>
					{/if}
				{/if}
			</article>
		{/each}
	</div>

	<section class="stack">
		<h2>Free this week and not placed yet · {data.free.length}</h2>
		<p class="quiet">People who said when they are free. The ones who fit a priority come first.</p>
		<ul class="plain">
			{#each data.free as f (f.key)}
				<li class="card row">
					<div style="flex: 1 1 16rem">
						<a href={`/people/${encodeURIComponent(f.key)}`}><strong>{f.name}</strong></a>
						<p class="quiet">{[f.areas ? `Will go to ${f.areas}` : null, f.askedOn ? `Told you ${f.askedOn}` : null].filter(Boolean).join(' · ')}</p>
					</div>
					<div style="flex: 1 1 14rem">
						<span class="days" role="img" aria-label={f.freeWords}>
							{#each letters as l, i (i)}<span class:on={f.days[i]} title={dayNames[i]}>{l}</span>{/each}
						</span>
						<p>{f.freeWords}{f.times ? `, ${f.times}` : ''}</p>
						<p class="quiet">{f.fits ? `Fits ${f.fits.words}` : 'No priority fits those days'}</p>
					</div>
					{#if data.moved}
						<a class="ghost" href={`/book?person=${encodeURIComponent(f.key)}${f.fits ? `&shift=${encodeURIComponent(f.fits.shift.key)}` : ''}`}>Place {f.short.split(' ')[0]}</a>
					{/if}
				</li>
			{:else}
				<li class="card">Nobody is free and unplaced this week.</li>
			{/each}
		</ul>
	</section>
</main>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.days {
		display: inline-flex;
		gap: 4px;
	}
	.days span {
		width: 1.75rem;
		height: 1.75rem;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 0.375rem;
		border: 1px solid #8a909c;
		font-size: 0.9375rem;
		color: #4a4f5a;
	}
	.days span.on {
		background: #16181d;
		border-color: #16181d;
		color: #fff;
		font-weight: 700;
	}
</style>
