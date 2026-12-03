<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import Marks from '../../../lib/components/Marks.svelte';
	import NeedsCard from '../../../lib/components/NeedsCard.svelte';
	import ShiftCard from '../../../lib/components/ShiftCard.svelte';
	import Stepper from '../../../lib/components/Stepper.svelte';
	import SwitchBank from '../../../lib/components/SwitchBank.svelte';
	import { addDays, dayWords, timeWords } from '../../../lib/schedule/dates';

	let { data }: PageProps = $props();
	const onDay = (d: string) => data.shifts.filter((s) => s.date === d);
	const zoomLink = (z: number) => (z === 1 ? '/schedule' : `/schedule?zoom=${z}`);
	const zooms = $derived(
		([[1, '1 day'], [7, '7 days'], [28, '28 days']] as const).map(([z, label]) => ({ href: zoomLink(z), label, current: data.zoom === z }))
	);
	const step = $derived(data.zoom);
	const prev = $derived(`/schedule?zoom=${data.zoom}&day=${addDays(data.from, -step)}`);
	const next = $derived(`/schedule?zoom=${data.zoom}&day=${addDays(data.from, step)}`);
	const tally = (d: string) => {
		const shifts = onDay(d);
		return {
			booked: shifts.reduce((n, s) => n + s.people.filter((p) => p.state !== 'pencilled').length, 0),
			pencilled: shifts.reduce((n, s) => n + s.people.filter((p) => p.state === 'pencilled').length, 0),
			open: shifts.reduce((n, s) => n + s.open, 0)
		};
	};
</script>

<svelte:head>
	<title>{data.title} | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	<div class="head">
		<div class="head-title">
			<p class="quiet">{data.subtitle}</p>
			<h1>{data.title}</h1>
		</div>
		<div class="tools">
			<Stepper label="Move through the days" earlier={prev} later={next} />
			<SwitchBank label="How much to show" items={zooms} />
		</div>
	</div>

	<div class="row">
		<p class="lead grow">{data.sentence}</p>
		{#if data.organizer && data.moved}
			<Button variant="primary" href={data.zoom === 1 ? `/book?day=${data.from}` : '/book'}>Put someone somewhere</Button>
		{/if}
	</div>

	<NeedsCard items={data.needs} />

	{#if data.zoom === 1}
		{#if data.shifts.length === 0}
			<p class="paper card">No shifts on this day.</p>
		{:else}
			<ul class="paper list" aria-label="Places on this day">
				{#each data.shifts as shift (shift.key)}
					<ShiftCard {shift} organizer={data.organizer} moved={data.moved} />
				{/each}
			</ul>
		{/if}
		{#if data.organizer}
			<div class="row">
				<a href={`/messages?day=${data.from}`}>Messages for this day</a>
				{#if !data.moved}
					<p class="quiet">To change who goes where, change the workbook. The app shows it within 15 minutes, or at once from Check the workbook now.</p>
				{/if}
			</div>
		{/if}
	{:else if data.zoom === 7}
		<p class="quiet">Tap a day to open it.</p>
		<div class="week">
			{#each data.days as d (d)}
				<a class="day paper" class:today={d === data.today} href={`/schedule?day=${d}`}>
					<span class="dname">{dayWords(d)}</span>
					<span class="quiet">{d === data.today ? 'Today' : d === addDays(data.today, 1) ? 'Tomorrow' : ''}&nbsp;</span>
					{#each onDay(d) as s (s.key)}
						<span class="slot">
							<strong>{s.where.name}</strong>
							<span class="quiet">{timeWords(s.start, s.end)}{s.where.private ? ' · Private' : ''}</span>
							{#each s.people as p (p.bookingKey)}
								<span>{p.short}{p.state === 'pencilled' ? ' (pencilled in)' : ''}</span>
							{/each}
							{#if s.open > 0}
								<span class="lateness">{s.open} open {s.open === 1 ? 'spot' : 'spots'}</span>
							{/if}
						</span>
					{:else}
						<span class="slot quiet">Nobody out yet</span>
					{/each}
				</a>
			{/each}
		</div>
	{:else}
		<div class="month">
			{#each data.days as d (d)}
				{@const t = tally(d)}
				<a class="cell paper" class:today={d === data.today} href={`/schedule?day=${d}`}>
					<span class="dname">{dayWords(d)}</span>
					{#each onDay(d) as s (s.key)}
						<span>{s.where.name}</span>
					{/each}
					{#if onDay(d).length}
						<Marks sm booked={t.booked} pencilled={t.pencilled} open={t.open} />
					{:else}
						<span class="quiet">Nothing</span>
					{/if}
				</a>
			{/each}
		</div>
	{/if}

	{#if data.organizer}
		<div class="row">
			<a href="/week">This week's plan</a>
			<a href="/week/email">Email the week</a>
		</div>
	{/if}
</main>

<style>
	.week {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
		gap: var(--gap-item);
	}
	.month {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
		gap: var(--space-2);
	}
	.day,
	.cell {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--pad-card);
		color: var(--text);
		text-decoration: none;
	}
	.cell {
		min-height: 6rem;
	}
	.today {
		border-color: var(--text-strong);
		border-width: 2px;
	}
	.dname {
		font-size: var(--fs-h2);
		font-weight: 700;
		color: var(--text-strong);
	}
	.slot {
		display: flex;
		flex-direction: column;
		padding-top: var(--space-2);
		border-top: 1px solid var(--rule);
	}
</style>
