<script lang="ts">
	import type { PageProps } from './$types';
	import { dateWords, monthDayWords, shortDateWords } from '../../../../lib/schedule/dates';
	import Menu from '../../../../lib/components/Menu.svelte';
	import Button from '../../../../lib/components/Button.svelte';
	import SwitchBank from '../../../../lib/components/SwitchBank.svelte';
	import Reach from '../../../../lib/components/Reach.svelte';
	import NeedsCard from '../../../../lib/components/NeedsCard.svelte';
	import SheetTag from '../../../../lib/components/SheetTag.svelte';
	import { jobAction, withFrom } from '../../../../lib/components/jobLink';
	import NextStop from '../../../../lib/components/NextStop.svelte';
	import { hrefShown, shown as pageShown } from '../../../../lib/pages';
	let { data, form }: PageProps = $props();

	const LIMIT = 10;
	const n = (x: number) => Math.round(x).toLocaleString('en-US');
	const plural = (x: number, one: string, many: string) => `${n(x)} ${x === 1 ? one : many}`;
	/** "Sat, Dec 5". */
	const day = (iso: string) =>
		new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(`${iso}T00:00:00Z`));
	const q = encodeURIComponent;

	const needCount = $derived(data.needs.length);
	const tabs = $derived([
		{ href: '/petition', label: 'Signatures so far' },
		{ href: '/petition/sheets', label: 'Who has sheets', current: true, count: needCount ? `${needCount} ${needCount === 1 ? 'needs' : 'need'} you` : undefined },
		{ href: '/petition/runners', label: 'Runners' },
		{ href: '/petition/stages', label: 'Every stack, by stage' },
		{ href: '/schedule?zoom=28', label: 'See where spots are open' }
	]);
	const filters = $derived([
		{ href: '/petition/sheets', label: 'Everyone with sheets', count: data.counts.all, current: data.show === 'all' },
		{ href: '/petition/sheets?show=held', label: `Held over ${data.overdueDays} days`, count: data.counts.held, current: data.show === 'held' },
		{ href: '/petition/sheets?show=asked', label: 'Asked for sheets', count: data.counts.asked, current: data.show === 'asked' },
		{ href: '/petition/sheets?show=week', label: 'Pickup this week', count: data.counts.week, current: data.show === 'week' }
	]);
	const shown = $derived(data.more ? data.holders : data.holders.slice(0, LIMIT));
	const hidden = $derived(data.holders.length - shown.length);
	const where = (h: (typeof data.holders)[number]) =>
		[h.area, h.zip, h.delivered ? `${h.delivered.by ? `${h.delivered.by} delivered` : 'Delivered'} ${shortDateWords(h.delivered.date)}` : null].filter(Boolean).join(' · ');
	const pickupWords = (h: (typeof data.holders)[number]) =>
		h.pickup
			? h.pickup.open
				? `Pickup ${day(h.pickup.date)}: ${h.pickup.runner}`
				: `${h.pickup.runner} picks up ${day(h.pickup.date)}`
			: h.nextPickup
				? `Next pickup ${day(h.nextPickup)}`
				: (h.daysHeld ?? 0) > 10
					? 'No pickup set'
					: 'No pickup needed yet';
	/** Where a job opened here returns (G23). */
	const SHEETS = '/petition/sheets';
</script>

<svelte:head>
	<title>Who has sheets | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	<div class="head">
		<div class="head-title">
			<p class="quiet">
				{dateWords(data.today)}{#if data.byDate && data.daysLeft !== null && data.daysLeft >= 0}{` · ${plural(data.daysLeft, 'day', 'days')} until ${monthDayWords(data.byDate)}`}{/if}
			</p>
			<h1>Petition sheets</h1>
		</div>
		<SwitchBank label="Petition pages" items={tabs} />
	</div>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	<div class="row">
		<p class="lead grow">
			{#if data.counts.all}
				{plural(data.counts.all, 'person holds', 'people hold')} {plural(data.sheetsOut, 'sheet', 'sheets')}.
				{#if data.counts.held}<strong>{data.counts.held} {data.counts.held === 1 ? 'has' : 'have'} had them more than {data.overdueDays} days.</strong>{/if}
			{:else}
				Nobody holds sheets right now.
			{/if}
		</p>
		{#if data.moved}
			<Button variant="primary" href={withFrom('/petition/handoff', SHEETS)} job
				><svg class="glyph" aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M9 3v12M3 9h12" /></svg>Log a handoff</Button
			>
		{/if}
	</div>
	{#if !data.moved}<p class="quiet">To log a delivery or a pickup, use the Sheet log tab in the workbook.</p>{/if}

	<NeedsCard items={data.needs} from={SHEETS} hidden={data.frame?.hidden} />

	{#if data.arrange.length}
		<section class="group" aria-labelledby="arrange-h">
			<h2 id="arrange-h">{data.arrangeHeading} · {data.arrange.length}</h2>
			{#if !data.moved && !data.synced}<p class="quiet">Change it in the workbook.</p>{/if}
			<ul class="paper list" aria-label={data.arrangeHeading}>
				{#each data.arrange as r (r.bookingKey)}
					<li class="arrange">
						<div>
							{#if pageShown('people', data.frame?.hidden)}<a href={`/people/${q(r.personKey)}`}><strong>{r.name}</strong></a>{:else}<strong>{r.name}</strong>{/if}
							<p class:late={r.late}>{r.shift}</p>
						</div>
						<div>
							<p><SheetTag words={r.tag.words} tone={r.tag.tone} /></p>
							{#if r.returnLine}<p class="quiet">{r.returnLine}</p>{:else if r.has && r.has !== 'unsure'}<p class="ask">No return plan yet</p>{/if}
							{#each r.gaps as g (g)}<p class="late">{g}</p>{/each}
							{#if r.wrote}
								<p class="quiet">The app wrote this on the Sheet log: {r.wrote}</p>
								<p class="quiet">When the sheets reach {r.first}, type Delivered on on {r.first}'s Sheet log row.</p>
							{/if}
						</div>
						{#if r.key}
							{#if 'href' in r.key}
								{#if hrefShown(r.key.href, data.frame?.hidden)}
									<Button variant="row" href={jobAction(r.key.href, SHEETS).href} job={jobAction(r.key.href, SHEETS).job}>{r.key.label}</Button>
								{/if}
							{:else}
								<form method="POST" action={r.key.post}>
									{#each Object.entries(r.key.fields) as [name, value] (name)}<input type="hidden" {name} {value} />{/each}
									<Button variant="row">{r.key.label}</Button>
								</form>
							{/if}
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<section class="group" id="still-out" aria-labelledby="still-h">
		<h2 id="still-h">After shifts: signatures to collect · {data.collect.length}</h2>
		{#if data.stillOut.shifts}
			<p>
				{plural(data.stillOut.signatures, 'signature', 'signatures')} from {plural(data.stillOut.shifts, 'shift', 'shifts')} are still with shift volunteers.
				{#if data.stillOut.late}<strong class="danger">{data.stillOut.late} out more than {data.overdueDays} days.</strong>{/if}
				{#if !data.moved && !data.synced}Type who will collect them in Retriever on the Shifts tab.{/if}
			</p>
			{#if data.collect.length}{@render entries(data.collect, 'After shifts: signatures to collect')}{/if}
		{:else}
			<p class="quiet">Every shift's signatures have someone set to collect them.</p>
		{/if}
	</section>

	{#if data.dropoffs.length}
		<section class="group" aria-labelledby="drops-h">
			<h2 id="drops-h">Drop-offs to expect · {data.dropoffs.length}</h2>
			{@render entries(data.dropoffs, 'Drop-offs to expect')}
		</section>
	{/if}

	{#if data.blanks.length}
		<section class="group" aria-labelledby="blanks-h">
			<h2 id="blanks-h">Blank sheets to collect · {data.blanks.length}</h2>
			<ul class="paper list" aria-label="Blank sheets to collect">
				{#each data.blanks as b (b.key)}
					<li class="out">
						<div>{#if pageShown('people', data.frame?.hidden)}<a href={`/people/${q(b.personKey)}`}><strong>{b.name}</strong></a>{:else}<strong>{b.name}</strong>{/if}</div>
						<p>{b.words}</p>
						<div class="acts">
							{#each b.keys as k (k.label)}{#if hrefShown(k.href, data.frame?.hidden)}<Button variant="row" href={jobAction(k.href, SHEETS).href} job={jobAction(k.href, SHEETS).job}>{k.label}</Button>{/if}{/each}
						</div>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<div class="filters">
		<SwitchBank label="Which people to show" items={filters} />
		<form method="GET" class="find" role="search">
			{#if data.show !== 'all'}<input type="hidden" name="show" value={data.show} />{/if}
			<label for="find" class="sr">Find a person with sheets</label>
			<input id="find" type="search" name="q" value={data.find} placeholder="Find a person" />
		</form>
	</div>

	{#if data.show === 'asked'}
		<ul class="paper list" aria-label="Asked for sheets">
			{#each data.waiting as w (w.key)}
				<li class="h">
					<div class="holder-name">{#if pageShown('people', data.frame?.hidden)}<a href={`/people/${q(w.personKey)}`}><strong>{w.name}</strong></a>{:else}<strong>{w.name}</strong>{/if}</div>
					<div><p>Asked for {w.sheets ?? 'some'} {w.sheets === 1 ? 'sheet' : 'sheets'}</p>{#if w.asked}<p class="quiet">On {day(w.asked)}</p>{/if}</div>
					<div>
						{#if w.delivery?.open}<p>Delivery {day(w.delivery.date)}: {w.delivery.runner}</p>{:else if w.delivery}<p>{w.delivery.runner} delivers {day(w.delivery.date)}</p>{:else}<p>Nobody is set to deliver them</p>{/if}
						{#if w.whoDelivers && !w.delivery}<p class="quiet">The workbook says {w.whoDelivers} delivers</p>{/if}
					</div>
					<div></div>
					{#if data.moved}
						{#if w.delivery}
							<Button variant="row" href={`#run-${w.delivery.id}`}>Mark delivered<span class="sr">: {w.name}</span></Button>
						{:else}
							<Button variant="row" href={withFrom(`/petition/plan?kind=delivery&person=${q(w.personKey)}`, SHEETS)} job>Plan the delivery<span class="sr">{' '}for {w.name}</span></Button>
						{/if}
					{/if}
				</li>
			{:else}
				<li>No requests waiting.</li>
			{/each}
		</ul>
	{:else}
		{#if shown.length}
			<p class="quiet">
				<span class="sheets" role="img" aria-label="1 sheet still out"><span class="sheet"></span></span> Each mark is one sheet still out. Longest held comes first.
			</p>
			{#if data.moved}
				<p class="hint">The first button is the suggested next step. More holds every other handoff and opens the handoff form filled in for that person.</p>
			{/if}
		{/if}
		<ul class="paper list" aria-label="Everyone with sheets">
			{#each shown as h (h.key)}
				<li class="h">
					<div class="holder-name">
						{#if pageShown('people', data.frame?.hidden)}<a href={`/people/${q(h.key)}`}><strong>{h.name}</strong></a>{:else}<strong>{h.name}</strong>{/if}
						{#if where(h)}<p class="quiet">{where(h)}</p>{/if}
					</div>
					<div>
						<p class="row tight">
							<span><strong>{n(h.sheetsOut)}</strong> {h.sheetsOut === 1 ? 'sheet' : 'sheets'} out</span>
							<span class="sheets" role="img" aria-label={`${plural(h.sheetsOut, 'sheet', 'sheets')} still out`}
								>{#each Array.from({ length: Math.min(h.sheetsOut, 40) }, (_, i) => i) as i (i)}<span class="sheet"></span>{/each}</span
							>
						</p>
						<p class="quiet">Back so far: {plural(h.back.sheets, 'sheet', 'sheets')}{h.back.signatures ? `, ${plural(h.back.signatures, 'signature', 'signatures')}` : ''}</p>
					</div>
					<div>
						{#if h.estimate !== null}
							<p>About {plural(h.estimate, 'signature', 'signatures')}</p>
							{#if h.estimateAsOf}<p class="quiet">Estimate as of {shortDateWords(h.estimateAsOf)}</p>{/if}
						{:else}
							<p>No estimate yet</p>
						{/if}
					</div>
					<div>
						{#if h.daysHeld !== null}<p class:over={h.daysHeld > 10}>Held {plural(h.daysHeld, 'day', 'days')}</p>{/if}
						<p class="quiet">{pickupWords(h)}</p>
					</div>
					{#if data.moved}
						{@const planFirst = !h.pickup && (h.daysHeld ?? 0) > 10}
						<div class="acts">
							{#if h.pickup}
								<Button variant="row" href={`#run-${h.pickup.id}`}>Mark picked up<span class="sr">: {h.name}</span></Button>
							{:else if planFirst}
								<Button variant="row" href={withFrom(`/petition/plan?kind=pickup&person=${q(h.key)}`, SHEETS)} job>Plan a pickup<span class="sr">{' '}from {h.name}</span></Button>
							{:else}
								<Button variant="row" href={withFrom(`/petition/handoff?person=${q(h.key)}`, SHEETS)} job>Log a handoff<span class="sr">{' '}for {h.name}</span></Button>
							{/if}
							<Menu label="More">
								<Button variant="row" href={withFrom(`/petition/handoff?person=${q(h.key)}&kind=picked-up`, SHEETS)} job>Picked up sheets<span class="sr">{' '}from {h.name}</span></Button>
								<Button variant="row" href={withFrom(`/petition/handoff?person=${q(h.key)}&kind=dropped-off`, SHEETS)} job>Gave more sheets<span class="sr">{' '}to {h.name}</span></Button>
								<Button variant="row" href={withFrom(`/petition/handoff?person=${q(h.key)}&kind=passed-on`, SHEETS)} job>Passed sheets to someone<span class="sr">{' '}from {h.name}</span></Button>
								{#if !planFirst}<Button variant="row" href={withFrom(`/petition/plan?kind=pickup&person=${q(h.key)}`, SHEETS)} job>Plan a pickup<span class="sr">{' '}from {h.name}</span></Button>{/if}
							</Menu>
						</div>
					{:else}
						<p class="quiet">Record handoffs in the workbook</p>
					{/if}
				</li>
			{:else}
				<li>{data.find || data.show !== 'all' ? 'Nobody here matches.' : 'Nobody holds sheets right now.'}</li>
			{/each}
		</ul>
		{#if hidden > 0}
			<p><Button variant="quiet" href={`/petition/sheets?${data.show !== 'all' ? `show=${data.show}&` : ''}${data.find ? `q=${q(data.find)}&` : ''}more=1`}>Show {n(hidden)} more</Button></p>
		{/if}
	{/if}

	{#if data.runs.length}
		<section class="group" aria-labelledby="planned">
			<h2 id="planned">Planned deliveries and pickups</h2>
			<ul class="paper list">
				{#each data.runs as r (r.id)}
					<li class="row" id={`run-${r.id}`}>
						<p class="grow">
							<strong>{r.kind === 'delivery' ? 'Delivery to' : 'Pickup from'} {data.names[r.personKey] ?? 'someone'}</strong><br />
							{r.runner ?? 'No runner yet'}, {day(r.date)}{r.due ? ' · not marked done yet' : ''}
							{#if r.noReturn}<br /><span class="ask">No return plan yet</span>{/if}
						</p>
						{#if data.moved}
							<form method="POST" action="?/done" class="inline">
								<input type="hidden" name="run" value={r.id} />
								<label for={`sh-${r.id}`}>Sheets</label>
								<input id={`sh-${r.id}`} type="number" name="sheets" min="0" value={r.sheets ?? ''} />
								{#if r.kind === 'pickup'}
									<label for={`sg-${r.id}`}>Signatures</label>
									<input id={`sg-${r.id}`} type="number" name="signatures" min="0" />
								{/if}
								<Button variant="row">{r.kind === 'delivery' ? 'Mark delivered' : 'Mark picked up'}</Button>
							</form>
							<form method="POST" action="?/drop"><input type="hidden" name="run" value={r.id} /><Button variant="row">It did not happen</Button></form>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
	{#if data.nextStop && pageShown('pipeline', data.frame?.hidden)}<NextStop {...data.nextStop} />{/if}
</main>

{#snippet entries(list: typeof data.collect, label: string)}
	<ul class="paper list" aria-label={label}>
		{#each list as e (e.id)}
			<li class="out">
				<div>
					{#each e.people as p, i (p.key)}{i > 0 ? ', ' : ''}{#if pageShown('people', data.frame?.hidden)}<a href={`/people/${q(p.key)}`}><strong>{p.name}</strong></a>{:else}<strong>{p.name}</strong>{/if}{/each}
					<p class="quiet">{e.where}, {shortDateWords(e.date)}</p>
				</div>
				<div>
					<p>{e.words}</p>
					{#if e.late}<p class="late">{e.late}</p>{/if}
					<p class:danger={e.overdue}>{e.days === 0 ? 'Today' : `${e.days} ${e.days === 1 ? 'day' : 'days'} out`}{e.overdue ? ': past the limit' : ''}</p>
					{#if e.wrote}<p class="quiet">The app wrote this on the Sheet log: {e.wrote}</p>{/if}
					{#if e.type}<p class="quiet">{e.type}</p>{/if}
				</div>
				<div class="acts">
					{#if e.reach}<Reach phone={e.reach.phone} email={e.reach.email} name={e.people[0].name} />{/if}
					{#each e.keys as k (k.label)}
						{#if 'href' in k}
							{#if hrefShown(k.href, data.frame?.hidden)}
								<Button variant="row" href={jobAction(k.href, SHEETS).href} job={jobAction(k.href, SHEETS).job}>{k.label}</Button>
							{/if}
						{:else}
							<form method="POST" action={k.post}>
								{#each Object.entries(k.fields) as [name, value] (name)}<input type="hidden" {name} {value} />{/each}
								<input type="hidden" name="back" value="/petition/sheets#still-out" />
								<Button variant="row">{k.label}</Button>
							</form>
						{/if}
					{/each}
				</div>
			</li>
		{/each}
	</ul>
{/snippet}

<style>
	.sheets { display: inline-flex; flex-wrap: wrap; gap: var(--space-1); vertical-align: middle; }
	.sheet { display: inline-block; width: 10px; height: 14px; border-radius: 2px; border: 2px solid var(--text-strong); background: var(--surface-raised); }
	.h { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1fr) auto; gap: var(--space-1) var(--gap-row); align-items: center; }
	.acts { display: flex; flex-wrap: wrap; gap: var(--space-1); justify-content: flex-end; }
	.tight { gap: var(--space-2); }
	.over { color: var(--limonite-ink); font-weight: 700; }
	.filters { display: flex; flex-wrap: wrap; gap: var(--gap-item); align-items: center; }
	.glyph { width: 1em; height: 1em; flex: none; }
	.find { flex: 1 1 14rem; max-width: 20rem; }
	.find input { width: 100%; }
	@media (max-width: 999px) {
		.h { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
		.holder-name { grid-column: 1 / -1; }
	}
	@media (max-width: 499px) {
		.h { grid-template-columns: minmax(0, 1fr); }
	}
	.out {
		display: grid;
		grid-template-columns: minmax(0, 14rem) minmax(0, 1fr) auto;
		gap: var(--space-2) var(--gap-row);
		align-items: center;
	}
	.danger {
		color: var(--danger);
	}
	.arrange {
		display: grid;
		grid-template-columns: minmax(0, 14rem) minmax(0, 1fr) auto;
		gap: var(--space-2) var(--gap-row);
		align-items: center;
	}
	.late {
		color: var(--danger);
		font-weight: 700;
	}
	.ask {
		color: var(--limonite-ink);
	}
	@media (max-width: 999px) {
		.arrange {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 999px) {
		.out {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
