<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import DayRow from '../../../lib/components/DayRow.svelte';
	import MonthGrid from '../../../lib/components/MonthGrid.svelte';
	import NeedsCard from '../../../lib/components/NeedsCard.svelte';
	import TodayBoard from '../../../lib/components/TodayBoard.svelte';
	import Stepper from '../../../lib/components/Stepper.svelte';
	import SwitchBank from '../../../lib/components/SwitchBank.svelte';
	import { byPlace } from '../../../lib/schedule/byPlace';
	import { addDays, dayWords, timeWords } from '../../../lib/schedule/dates';
	import { withFrom } from '../../../lib/components/jobLink';
	import { shown } from '../../../lib/pages';

	let { data }: PageProps = $props();
	const onDay = (d: string) => data.shifts.filter((s) => s.date === d);
	const zoomLink = (z: number) => (z === 1 ? '/schedule' : `/schedule?zoom=${z}`);
	const zooms = $derived(
		([[1, '1 day'], [7, '7 days'], [28, '28 days']] as const).map(([z, label]) => ({ href: zoomLink(z), label, current: data.zoom === z }))
	);
	const places = $derived(byPlace(data.shifts));
	const step = $derived(data.zoom);
	const prev = $derived(`/schedule?zoom=${data.zoom}&day=${addDays(data.from, -step)}`);
	const next = $derived(`/schedule?zoom=${data.zoom}&day=${addDays(data.from, step)}`);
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
			<Stepper
				label="Move through the days"
				earlier={prev}
				later={next}
				earlierWord={data.zoom === 1 ? 'Previous day' : 'Earlier'}
				laterWord={data.zoom === 1 ? 'Next day' : 'Later'}
			/>
			<SwitchBank label="How much to show" items={zooms} />
		</div>
	</div>

	<div class="row">
		<p class="lead grow">{data.sentence}</p>
		{#if data.organizer && data.moved}
			<Button variant="primary" href={withFrom(data.zoom === 1 ? `/book?day=${data.from}` : '/book', data.zoom === 1 ? `/schedule?day=${data.from}` : '/schedule')} job>Put someone somewhere</Button>
		{/if}
		{#if data.organizer}
			<Button variant="action" href="/schedule/open">Open spots, 14 days</Button>
		{/if}
	</div>

	{#if data.tiles.length}<TodayBoard tiles={data.tiles} late={shown('pipeline', data.frame?.hidden) ? data.pipelineLate : null} signatures={data.signatures} hidden={data.frame?.hidden} />{/if}

	<NeedsCard items={data.needs} from="/schedule" hidden={data.frame?.hidden} />

	{#if data.zoom === 1}
		{#if data.shifts.length === 0}
			<p class="paper card">No shifts on this day.</p>
		{:else}
			<div class="places">
				{#each places as place (place.placeKey)}
					<DayRow {place} stops={data.stops} organizer={data.organizer} moved={data.moved} canAnswer={data.canAnswer} today={data.today} zone={data.zone} showPeople={shown('people', data.frame?.hidden)} />
				{/each}
			</div>
		{/if}
		{#if data.organizer && (shown('messages', data.frame?.hidden) || !data.moved)}
			<div class="row">
				{#if shown('messages', data.frame?.hidden)}<a href={`/messages?day=${data.from}`}>Messages for this day</a>{/if}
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
		<MonthGrid weeks={data.weeks} more={5} />
	{/if}

	{#if data.organizer}
		<div class="row">
			<a href="/week">This week's plan</a>
			<a href="/week/email">Email the week</a>
		</div>
	{/if}
</main>

<style>
	.places {
		display: flex;
		flex-direction: column;
		gap: var(--gap-row);
	}
	.week {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
		gap: var(--gap-item);
	}
	.day {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--pad-card);
		color: var(--text);
		text-decoration: none;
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
