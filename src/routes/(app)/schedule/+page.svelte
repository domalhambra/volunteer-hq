<script lang="ts">
	import type { PageProps } from './$types';
	import Marks from '../../../lib/components/Marks.svelte';
	import NeedsCard from '../../../lib/components/NeedsCard.svelte';
	import ShiftCard from '../../../lib/components/ShiftCard.svelte';
	import { addDays, dayWords, timeWords } from '../../../lib/schedule/dates';

	let { data }: PageProps = $props();
	const onDay = (d: string) => data.shifts.filter((s) => s.date === d);
	const zoomLink = (z: number) => (z === 1 ? '/schedule' : `/schedule?zoom=${z}`);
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

<main class="wide">
	<div class="row head">
		<div class="grow">
			<p class="quiet">{data.subtitle}</p>
			<h1>{data.title}</h1>
		</div>
		<div class="row">
			<a class="ghost" href={prev}>Earlier</a>
			<a class="ghost" href={next}>Later</a>
			<div class="row" role="group" aria-label="How much to show">
				<a class="ghost" href={zoomLink(1)} aria-current={data.zoom === 1 ? 'true' : undefined}>1 day</a>
				<a class="ghost" href={zoomLink(7)} aria-current={data.zoom === 7 ? 'true' : undefined}>7 days</a>
				<a class="ghost" href={zoomLink(28)} aria-current={data.zoom === 28 ? 'true' : undefined}>28 days</a>
			</div>
		</div>
	</div>

	<div class="row">
		<p class="lead grow">{data.sentence}</p>
		{#if data.organizer && data.moved}
			<a class="button" href={data.zoom === 1 ? `/book?day=${data.from}` : '/book'}>Put someone somewhere</a>
		{/if}
	</div>

	<NeedsCard items={data.needs} />

	{#if data.zoom === 1}
		{#if data.shifts.length === 0}
			<p class="card">No shifts on this day.</p>
		{:else}
			<div class="grid">
				{#each data.shifts as shift (shift.key)}
					<ShiftCard {shift} organizer={data.organizer} moved={data.moved} />
				{/each}
			</div>
		{/if}
		{#if data.organizer}
			<div class="row">
				<a class="ghost" href={`/messages?day=${data.from}`}>Messages for this day</a>
				{#if !data.moved}
					<p class="quiet">To change who goes where, change the workbook. The app shows it within 15 minutes, or at once from Check the workbook now.</p>
				{/if}
			</div>
		{/if}
	{:else if data.zoom === 7}
		<p class="quiet">Tap a day to open it.</p>
		<div class="week">
			{#each data.days as d (d)}
				<a class="day card" class:today={d === data.today} href={`/schedule?day=${d}`}>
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
								<span class="gap">{s.open} open {s.open === 1 ? 'spot' : 'spots'}</span>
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
				<a class="cell" class:today={d === data.today} href={`/schedule?day=${d}`}>
					<span class="dname">{dayWords(d)}</span>
					{#each onDay(d) as s (s.key)}
						<span class="small">{s.where.name}</span>
					{/each}
					{#if onDay(d).length}
						<Marks booked={t.booked} pencilled={t.pencilled} open={t.open} />
					{:else}
						<span class="quiet small">Nothing</span>
					{/if}
				</a>
			{/each}
		</div>
	{/if}

	{#if data.organizer}
		<div class="row">
			<a class="ghost" href="/week">This week's plan</a>
			<a class="ghost" href="/week/email">Email the week</a>
		</div>
	{/if}
</main>

<style>
	.head {
		align-items: flex-end;
	}
	.grow {
		flex: 1 1 20rem;
	}
	h1 {
		font-size: 3rem;
	}
	.week {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
		gap: 0.75rem;
	}
	.month {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
		gap: 0.5rem;
	}
	.day,
	.cell {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		color: #16181d;
		text-decoration: none;
		font-size: 1rem;
	}
	.cell {
		background: #fff;
		border: 1px solid #d5d9e0;
		border-radius: 0.75rem;
		padding: 0.625rem;
		min-height: 6rem;
	}
	.today {
		border: 2px solid #16181d;
	}
	.dname {
		font-size: 1.25rem;
		font-weight: 700;
	}
	.slot {
		display: flex;
		flex-direction: column;
		padding-top: 0.5rem;
		border-top: 1px solid #e6e8ed;
	}
	.gap {
		color: #7a3e00;
		font-weight: 700;
	}
	.small {
		font-size: 1rem;
	}
</style>
