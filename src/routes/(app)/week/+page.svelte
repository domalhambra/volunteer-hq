<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import Marks from '../../../lib/components/Marks.svelte';
	import Stepper from '../../../lib/components/Stepper.svelte';
	import { priorityPrefix } from '../../../lib/schedule/priorities';
	import { shown } from '../../../lib/pages';
	let { data }: PageProps = $props();
	const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
	const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
</script>

<svelte:head>
	<title>This week's plan | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	<div class="head">
		<div class="head-title">
			<p class="quiet">{data.range}</p>
			<h1>This week's plan</h1>
		</div>
		<div class="tools">
			<Stepper label="Move through the weeks" earlier={`/week?week=${data.earlier}`} later={`/week?week=${data.later}`} />
		</div>
	</div>
	<p class="lead">{data.sentence}</p>
	<div class="row">
		{#if data.moved}
			<Button variant="action" href={`/week/priorities?week=${data.monday}`}>Change the priorities</Button>
		{:else}
			<p class="quiet">Priorities come from the Priority column on Shifts (★) and the Priority column on Places (◆) in the workbook.</p>
		{/if}
	</div>
	{#if data.note}<p class="paper card"><strong>Note:</strong> {data.note}</p>{/if}

	<div class="tiles">
		{#each data.slots as s (s.rank)}
			<article class="paper card">
				<p class="quiet">Priority {s.rank}</p>
				<h2>{priorityPrefix(s.priority)}{s.name}</h2>
				{#if s.shifts.length === 0}
					<p class="attention">No shifts at {s.typed} this week.</p>
				{:else}
					<p>{s.days}</p>
					<Marks booked={s.booked} pencilled={s.pencilled} open={s.open} />
					<p>{s.counts}</p>
					<p class="pill" class:gap={s.open > 0}>{s.open === 0 ? 'Covered' : `Still needs ${s.open}`}</p>
					{#if s.open > 0}
						{@const first = s.shifts.find((x) => x.open > 0)}
						{#if first}<Button variant="action" href={`/refill?shift=${encodeURIComponent(first.key)}`}>Fill these spots</Button>{/if}
					{:else}
						<Button variant="action" href={`/schedule?zoom=7&day=${data.monday}`}>See who is going</Button>
					{/if}
				{/if}
			</article>
		{/each}
	</div>

	<section class="group">
		<h2>Free this week and not placed yet · {data.free.length}</h2>
		<p class="quiet">People who said when they are free. The ones who fit a priority come first.</p>
		<ul class="paper lines">
			{#each data.free as f (f.key)}
				<li>
					<div class="grow">
						{#if shown('people', data.frame?.hidden)}<a href={`/people/${encodeURIComponent(f.key)}`}><strong>{f.name}</strong></a>{:else}<strong>{f.name}</strong>{/if}
						<p class="quiet">{[f.areas ? f.areas : null, f.askedOn ? `Asked ${f.askedOn}` : null].filter(Boolean).join(' · ')}</p>
					</div>
					<div class="grow">
						<span class="days" role="img" aria-label={f.freeWords}>
							{#each letters as l, i (i)}<span class:on={f.days[i]} title={dayNames[i]}>{l}</span>{/each}
						</span>
						<p>{f.freeWords}{f.times ? ` ${f.times.toLowerCase()}` : ''}</p>
						<p class="quiet">{f.fits ? `Fits ${f.fits.words}` : 'No priority fits those days'}</p>
					</div>
					{#if data.moved}
						<Button variant="row" href={`/book?person=${encodeURIComponent(f.key)}${f.fits ? `&shift=${encodeURIComponent(f.fits.shift.key)}` : ''}`}>Place {f.short.split(' ')[0]}</Button>
					{/if}
				</li>
			{:else}
				<li class="quiet">Nobody is free and unplaced this week.</li>
			{/each}
		</ul>
	</section>

	<section class="group">
		<h2>Asked, no answer yet · {data.askedNoAnswer.length}</h2>
		<p class="quiet">People you asked who is free this week, who have not said yet.</p>
		<ul class="paper lines">
			{#each data.askedNoAnswer as a (a.key)}
				<li>
					<div class="grow">
						{#if shown('people', data.frame?.hidden)}<a href={`/people/${encodeURIComponent(a.key)}`}><strong>{a.name}</strong></a>{:else}<strong>{a.name}</strong>{/if}
						<p class="quiet">Asked {a.askedOn}</p>
					</div>
				</li>
			{:else}
				<li class="quiet">{data.askedCount ? 'Everyone you asked this week has answered.' : 'Nobody is waiting on an answer this week.'}</li>
			{/each}
		</ul>
	</section>
</main>

<style>
	.days {
		display: inline-flex;
		gap: var(--space-1);
	}
	.days span {
		width: var(--control-min);
		height: var(--control-min);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: var(--radius-key);
		border: 1px solid var(--control-edge);
		background: var(--surface-raised);
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.days span.on {
		background: var(--text-strong);
		border-color: var(--text-strong);
		color: var(--surface-raised);
		font-weight: 700;
	}
</style>
