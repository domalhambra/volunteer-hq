<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import SwitchBank from '../../../lib/components/SwitchBank.svelte';
	import Gauge from '../../../lib/components/petition/Gauge.svelte';
	import PaceChart from '../../../lib/components/petition/PaceChart.svelte';
	import PlaceBars from '../../../lib/components/petition/PlaceBars.svelte';
	import WeekBars from '../../../lib/components/petition/WeekBars.svelte';
	import FactBar from '../../../lib/components/petition/FactBar.svelte';
	import WeekGoalBars from '../../../lib/components/petition/WeekGoalBars.svelte';
	import { next7Sentence, paceOutcome, paceSentence } from '../../../lib/schedule/petitionWords';
	import { dateWords, monthDayWords, shortDateWords, weekdayWords } from '../../../lib/schedule/dates';
	let { data, form }: PageProps = $props();

	const n = (x: number) => Math.round(x).toLocaleString('en-US');
	const people = (x: number) => `${n(x)} ${x === 1 ? 'person' : 'people'}`;
	/** A sentence as plain and bold parts: the parts the pattern matches are bold. */
	const parts = (line: string, bold: RegExp) => line.split(bold).map((t, i) => ({ t, b: i % 2 === 1 }));
	const PACE_BOLD = /(\d[\d,]* a day|about [\d,]+ a week|(?<=reach [\d,]+ on |reach the goal on )[A-Z][a-z]+ \d{1,2})/;
	const NEXT_BOLD = /(\d[\d,]* a day|(?<=should bring about )[\d,]+|(?<=yet: )[^.]*\.)/;

	const goal = $derived(data.goal);
	const byDate = $derived(goal?.byDate ?? null);
	const needed = $derived(goal ? data.pace.needed : null);
	const paceLines = $derived(
		goal
			? paceSentence({ reachDate: data.pace.reachDate, byDate, held: data.pace.held, needed: data.pace.needed, perWeek: data.pace.perWeek, goal: goal.signatures })
			: []
	);
	const outcome = $derived(
		goal ? paceOutcome({ inHand: data.headline, held: data.pace.held, daysLeft: data.pace.daysLeft, goal: goal.signatures, byDate }) : null
	);
	// The table and the sentence read the same days as the bars, so their numbers agree.
	const days = $derived(data.next7);
	const nextWords = $derived(next7Sentence({ next7: days, needed }));
	// The first day under the line that has a spot to fill.
	const fillDay = $derived(
		needed !== null && needed > 0 && data.moved && data.organizer ? (days.find((d) => d.booked < needed && d.open > 0) ?? null) : null
	);

	const tabs = $derived([
		{ href: '/petition', label: 'Signatures so far', current: true },
		...(data.organizer
			? [{ href: '/petition/sheets', label: 'Who has sheets', count: data.needCount ? `${data.needCount} ${data.needCount === 1 ? 'needs' : 'need'} you` : undefined }]
			: []),
		...(data.organizer ? [{ href: '/petition/runners', label: 'Runners' }] : []),
		...(data.organizer ? [{ href: '/petition/stages', label: 'Every stack, by stage' }] : []),
		{ href: '/schedule/open', label: 'See where spots are open' }
	]);

	const facts = $derived([
		{ label: 'Sheets out', value: `${n(data.sheetsOut)} with ${people(data.holders)}` },
		{ label: `Held over ${data.overdueDays} days`, value: people(data.heldOver10) },
		...(byDate && data.pace.daysLeft !== null && data.pace.daysLeft >= 0 ? [{ label: 'Days left', value: `${n(data.pace.daysLeft)}, to ${monthDayWords(byDate)}` }] : []),
		{ label: 'Checked so far', value: `${n(data.numbers.checked)} signatures` }
	]);

	const weeks = $derived(data.history.map((h, i) => ({ ...h, week: h.inHand - (data.history[i - 1]?.inHand ?? 0) })));
</script>

<svelte:head>
	<title>Petition | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	<div class="head">
		<div class="head-title">
			{#if byDate && data.pace.daysLeft !== null}<p class="quiet">Due {dateWords(byDate)} · {data.pace.daysLeft < 0 ? 'the date has passed' : data.pace.daysLeft === 0 ? 'due today' : `${n(data.pace.daysLeft)} ${data.pace.daysLeft === 1 ? 'day' : 'days'} left`}</p>{/if}
			<h1>Petition progress</h1>
		</div>
		<SwitchBank label="Petition pages" items={tabs} />
	</div>
	{#if !data.on}<p class="attention">The petition add-on is off. Turn it on in Settings.</p>{/if}
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	<section class="paper card stand" aria-label="Where you stand">
		<div>
			<p class="quiet">{data.source === 'home' ? 'Signatures so far' : 'Signatures in hand'}</p>
			<p class="figure">{n(data.headline)}{#if goal}{' '}<span>of {n(goal.signatures)}</span>{/if}</p>
			{#if data.home}<p class="quiet label">The Home tab's count: every shift's counts plus the counts typed on Home.</p>{/if}
		</div>
		<div class="pace">
			{#if goal}
				{#each paceLines as line, i (i)}
					<p>{#each parts(line, PACE_BOLD) as p, j (j)}{#if p.b}<strong>{p.t}</strong>{:else}{p.t}{/if}{/each}</p>
				{/each}
			{:else}
				{#if data.organizer}<p>Set a goal in Settings to see your pace.</p>{:else}<p>No goal has been set yet.</p>{/if}
			{/if}
		</div>
	</section>

	{#if data.home}
		<section class="paper" aria-labelledby="week">
			<div class="plate"><h2 id="week">This week</h2></div>
			<div class="card week">
				<div class="week-figures">
					<p><span class="stat">{n(data.home.thisWeek)}</span>{#if data.home.weeklyGoal}{' '}<span class="quiet">of {n(data.home.weeklyGoal)} this week</span>{:else}{' '}<span class="quiet">this week</span>{/if}</p>
					{#if data.home.neededThisWeek !== null}<p>Each week from here needs about <strong>{n(data.home.neededThisWeek)}</strong> to reach the goal on time.</p>{/if}
					<p class="sources" aria-label="By source">
						{#each data.home.bySource as b (b.name)}<span class="pill">{b.name} {n(b.n)}</span>{/each}
					</p>
					{#if data.home.from === 'workbook'}<p class="quiet label">Weekly goal and counts typed on Home, read from the workbook.</p>{/if}
				</div>
				<WeekGoalBars weeks={data.home.weeks} goal={data.home.weeklyGoal} />
			</div>
		</section>
	{/if}

	{#if goal}
		<section class="paper" aria-labelledby="toward">
			<div class="plate"><h2 id="toward">Toward {n(goal.signatures)}</h2></div>
			<div class="card">
				<Gauge goal={goal.signatures} validated={data.gauge.validated} turnedIn={data.gauge.turnedIn} withVolunteers={data.gauge.withVolunteers} onPaceToday={data.pace.onPaceToday}>
					{#if needed}
						<li class="pace-key">
							<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18"><line class="notch-key" x1="9" y1="1" x2="9" y2="17" /></svg>
							<span>To stay on pace from here: <strong>{n(needed)} a day</strong>{#if data.pace.perWeek !== null}, <strong>about {n(data.pace.perWeek)} a week</strong>{/if}.</span>
						</li>
					{/if}
				</Gauge>
			</div>
		</section>

		{#if data.history.length}
			<section class="paper" aria-labelledby="pace">
				<div class="plate"><h2 id="pace">Your pace so far</h2></div>
				<div class="card">
					<PaceChart history={data.history} goal={goal.signatures} {byDate} held={data.pace.held} {needed} />
					{#if outcome}<p>{#each parts(outcome, /^([\d,]+ over)/) as p, j (j)}{#if p.b}<strong>{p.t}</strong>{:else}{p.t}{/if}{/each}</p>{/if}
					<details>
						<summary>See these numbers as a table</summary>
						<table>
							<thead><tr><th scope="col">Week ending</th><th scope="col">That week</th><th scope="col">In hand</th></tr></thead>
							<tbody>{#each weeks as w (w.date)}<tr><td>{shortDateWords(w.date)}</td><td>{n(w.week)}</td><td>{n(w.inHand)}</td></tr>{/each}</tbody>
						</table>
					</details>
				</div>
			</section>
		{/if}
	{/if}

	<div class="yield">
		<section class="paper" aria-labelledby="yield">
			<div class="plate"><h2 id="yield">Where a volunteer's two hours count most</h2></div>
			<div class="card">
				{#if data.byPlace.length}
					<PlaceBars places={data.byPlace} top={6} />
				{:else}
					<p>No shift has a signature count yet.</p>
				{/if}
			</div>
		</section>
		<section class="paper" aria-labelledby="check">
			<div class="plate"><h2 id="check">How many count</h2></div>
			<div class="card">
				{#if data.validRate !== null}
					<p class="stat">{Math.round(data.validRate * 100)} in 100</p>
					<p>signatures checked so far were valid.</p>
					<p class="quiet">
						{n(data.numbers.checked)} checked, {n(data.numbers.validated)} valid.{#if data.numbers.estimate > 0 && data.estimateValid !== null}{' '}At that rate, the {n(data.numbers.estimate)} still with volunteers should give about <strong>{n(data.estimateValid)}</strong>.{/if}
					</p>
				{:else}
					<p>No signatures have been checked yet.</p>
				{/if}
			</div>
		</section>
	</div>

	<section class="paper" aria-labelledby="ahead">
		<div class="plate"><h2 id="ahead">What the next 7 days should bring</h2></div>
		<div class="card">
			<p class="quiet">Worked out from who is booked where, at {data.perShift} per volunteer per shift.</p>
			<WeekBars {days} {needed} />
			<p>{#each parts(nextWords, NEXT_BOLD) as p, j (j)}{#if p.b}<strong>{p.t}</strong>{:else}{p.t}{/if}{/each}</p>
			{#if fillDay}<div class="row"><Button variant="primary" href={`/schedule?zoom=1&day=${fillDay.date}`}>Fill {weekdayWords(fillDay.date)}</Button></div>{/if}
		</div>
	</section>

	<section class="paper" aria-labelledby="more">
		<div class="plate"><h2 id="more">Other numbers</h2></div>
		<FactBar {facts}>
			{#if data.organizer}<Button variant="action" href="/petition/sheets">Manage the sheets</Button>{/if}
		</FactBar>
	</section>

	{#if data.organizer && data.moved}
		<form method="POST" action="?/check" class="paper">
			<div class="plate"><h2>Record a check</h2></div>
			<div class="card">
				<p class="quiet">When the campaign checks a batch of signatures.</p>
				<div class="inline">
					<label for="cdate">Date</label><input id="cdate" type="date" name="date" />
					<label for="checked">How many checked</label><input id="checked" type="number" name="checked" min="1" />
					<label for="good">How many good</label><input id="good" type="number" name="good" min="0" />
				</div>
				<p><Button variant="action">Save the check</Button></p>
			</div>
		</form>
	{/if}
</main>

<style>
	.stand { display: grid; grid-template-columns: minmax(0, 18rem) minmax(0, 1fr); gap: var(--gap-item) var(--gap-row); align-items: center; }
	.figure { font-size: calc(var(--fs-title) * 1.5); font-weight: 700; line-height: 1; color: var(--text-strong); }
	.figure span { font-size: var(--fs-h2); font-weight: 400; color: var(--text-muted); }
	.pace p + p { margin-top: var(--space-1); }
	.notch-key { stroke: var(--text-strong); stroke-width: 3; stroke-linecap: round; }
	.pace-key { display: inline-flex; align-items: center; gap: var(--space-2); }
	.yield { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: var(--gap-row); align-items: start; }
	.stat { font-size: calc(var(--fs-title) * 1.2); font-weight: 700; line-height: 1; color: var(--text-strong); }
	.week { display: grid; grid-template-columns: minmax(0, 18rem) minmax(0, 1fr); gap: var(--gap-row); align-items: start; }
	.week-figures { display: flex; flex-direction: column; gap: var(--space-2); }
	.sources { display: flex; flex-wrap: wrap; gap: var(--space-2); }
	@media (max-width: 899px) {
		.stand, .yield, .week { grid-template-columns: minmax(0, 1fr); }
	}
</style>
