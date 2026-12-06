<script lang="ts">
	import type { PageProps } from './$types';
	import StopDisc from '#lib/components/StopDisc.svelte';
	import SheetTag from '#lib/components/SheetTag.svelte';
	import type { PipelineRow, RowKey } from '../../../lib/server/app/pipeline';

	let { data }: PageProps = $props();

	const scopeQ = $derived(data.scope === 'everyone' ? '&scope=everyone' : '');
	const stopHref = (n: number) => `/pipeline?stop=${n}${scopeQ}`;
	const open = $derived(data.stops.find((s) => s.n === data.stop)!);
	const nextStop = $derived(data.stops.find((s) => s.n === data.stop + 1) ?? null);
	const last = $derived(data.stops[data.stops.length - 1]);
	const people = (n: number) => (n === 1 ? '1 person' : `${n} people`);

	/** The open stop's heading, after its name. */
	const HEADS: Record<string, (n: number) => string> = {
		'Volunteer signed up': (n) => `${people(n)} signed up and ${n === 1 ? 'has' : 'have'} no spot yet`,
		'Volunteer assigned': (n) => `${people(n)} ${n === 1 ? 'has' : 'have'} a spot and no sheets assigned yet`,
		'Sheets assigned to volunteer': (n) => `${people(n)} ${n === 1 ? 'has' : 'have'} someone assigned to bring their sheets`,
		'Volunteer committed and with sheets': (n) => `${people(n)} ${n === 1 ? 'is' : 'are'} committed and ${n === 1 ? 'has' : 'have'} their sheets`,
		'After action: Volunteer signature collection report': (n) => `${people(n)} ${n === 1 ? 'has' : 'have'} a shift started and no way back for the sheets yet`,
		'Sheet return planned': (n) => `${people(n)} ${n === 1 ? 'has' : 'have'} someone named to collect the sheets`,
		'Signatures collected by campaign': (n) => `${people(n)} ${n === 1 ? 'has' : 'have'} their signatures back`,
		// With the petition off (S8): five stops, no sheets.
		'Volunteer committed': (n) => `${people(n)} ${n === 1 ? 'is' : 'are'} committed for their shift`,
		'After action report': (n) => `${people(n)} ${n === 1 ? 'has' : 'have'} a shift started and no report yet`,
		'Report in': (n) => `${people(n)} ${n === 1 ? 'has' : 'have'} their report in`
	};
	const head = (name: string, n: number) =>
		!data.petitionOn && name === 'Volunteer assigned'
			? `${people(n)} ${n === 1 ? 'has' : 'have'} a spot and no check-in yet`
			: HEADS[name]
				? HEADS[name](n)
				: people(n);
	/** The stop whose people wait for the check-in two days before their shift. */
	const checkInStop = $derived(data.petitionOn ? 3 : 2);
</script>

<svelte:head>
	<title>Pipeline | Volunteer HQ</title>
</svelte:head>

{#snippet rowKey(k: RowKey | null)}
	{#if k?.href}
		<a class="key key-row" href={k.href} data-job={k.job ? '' : undefined}>{k.label}</a>
	{:else if k?.post}
		<form method="POST" action={k.post}>
			{#each Object.entries(k.fields) as [name, value] (name)}<input type="hidden" {name} {value} />{/each}
			<button class="key key-row">{k.label}</button>
		</form>
	{/if}
{/snippet}

{#snippet chip(r: PipelineRow)}
	{#if r.giver}
		<span class="from">
			<span class="face {r.giver.kind}" aria-hidden="true">{r.giver.initials}</span>
			<b class:nobody={r.giver.kind === 'none'}>{r.giver.name}</b>
			{#if r.giver.what}<span class="kind">{r.giver.what}</span>{/if}
		</span>
	{/if}
{/snippet}

<main class="wrap">
	<div class="head">
		<div class="head-title"><h1>Pipeline</h1></div>
		<div class="tools bank">
			<a href={`/pipeline?stop=${data.stop}`} aria-current={data.scope === 'week' ? 'true' : undefined}>This week</a>
			<a href={`/pipeline?stop=${data.stop}&scope=everyone`} aria-current={data.scope === 'everyone' ? 'true' : undefined}>Everyone</a>
		</div>
	</div>
	<p class="lead">
		The Pipeline follows each volunteer from sign-up until the campaign has their signatures. Each stop below is one step on that way. Open a
		stop to see who is waiting there and do the one job that moves them on. Red means someone has waited too long.
	</p>

	<div class="line well">
		<ol class="track" style:--stops={data.stops.length}>
			{#each data.stops as s (s.n)}
				<li>
					<details class="drop" name="stops" open={s.n === data.stop}>
						<summary class="station" aria-current={s.n === data.stop ? 'step' : undefined}>
							<StopDisc n={s.n} name={s.name} />
							<span class="n">{s.count}</span>
							<span class="name">{s.name}</span>
							{#each s.lateWhy as why (why.words)}<span class="late">{why.n} {why.words}</span>{/each}
							<span class="next">Next: {s.next}</span>
						</summary>
						<div class="panel">
							<p><strong>{people(s.count)}</strong></p>
							{#if s.sheets}<p class="sheets">{s.sheets}</p>{/if}
							{#if s.fix}
								<p class="fix">
									{s.fix.words}
									<a href={`/pipeline?stop=${s.n}&fix=1${scopeQ}`}>Show the {s.fix.n}</a>
								</p>
							{/if}
							{#if s.longest.length}
								<ul class="peek">
									{#each s.longest as r (r.personKey + (r.bookingKey ?? ''))}
										<li>
											<a href={r.href}>{r.name}</a>
											{#if r.need}<span class="need" class:said={r.need.said}><span class="sheet-icon" aria-hidden="true"></span><b>{r.need.n}</b><span>{r.need.unit}</span><span class="need-what">{r.need.what}</span></span>{/if}
											{#if r.shift}<span class="shift" title={r.place}>{r.shift}</span>{/if}
											<span class="wait" class:late={!!r.late}>{r.waited}{r.late ? ', late' : ''}</span>
											{#each r.gaps as g (g)}<span class="gap">{g}</span>{/each}
											{#if r.peekKey && r.key}{@render rowKey(r.key)}{/if}
										</li>
									{/each}
								</ul>
								{#if s.count > s.longest.length}<p class="quiet">and {s.count - s.longest.length} more</p>{/if}
							{/if}
							{#if s.n === data.stop}
								<a class="key key-row" href="#stop-list">See all {s.count} below</a>
							{:else}
								<a class="key key-row" href={stopHref(s.n)}>Open stop {s.n}: all {s.count} people</a>
							{/if}
						</div>
					</details>
				</li>
			{/each}
		</ol>
		<p class="loop">
			From {last.n}, back to 2: {people(data.loop)} to book again. Someone who books again starts over at Volunteer assigned.
		</p>
	</div>

	<section class="stopnow" id="stop-list" aria-labelledby="stop-h">
		<header>
			<StopDisc n={open.n} name={open.name} />
			<h2 id="stop-h">{open.name}: {head(open.name, data.fix ? data.listed : open.count)}</h2>
		</header>
		<p>
			Shifts at a priority place (★) first, then the soonest shift. What each person told us is in color.
			{#if nextStop}One key moves them to {nextStop.name}.{/if}
		</p>
		{#if data.rows.length}
			<ul class="rows paper">
				{#each data.rows as r (r.personKey + (r.bookingKey ?? ''))}
					<li id={`row-${r.personKey}-${r.bookingKey ?? 'none'}`}>
						<div class="who">
							<a href={r.href}>{r.name}</a>
							{#if r.shift}<span class="shift" title={r.place}>{r.star ? '★ ' : ''}{r.shift}</span>{/if}
							{#if r.waited}<span class="wait" class:late={!!r.late}>Here {r.waited}{r.late ? `, late: ${r.late}` : ''}</span>{/if}
						</div>
						<div class="said">
							<SheetTag words={r.tag.words} tone={r.tag.tone} />
							{#if r.need}<span class="need" class:said={r.need.said}><span class="sheet-icon" aria-hidden="true"></span><b>{r.need.n}</b><span>{r.need.unit}</span><span class="need-what">{r.need.what}</span></span>{/if}
							{#if r.detail}<span>{r.detail}</span>{/if}
							{#if r.told}<span class="quiet">{r.told}</span>{/if}
							{@render chip(r)}
							{#if r.steps}
								<ol class="steps">
									{#each r.steps as st (st.label)}<li class:done={st.done}>{st.label}</li>{/each}
								</ol>
							{/if}
							{#if r.ownBadge}<span class="own-badge">{r.ownBadge}</span><span>Nobody needs to bring them</span>{/if}
							{#if r.setAside}<span>{r.setAside}</span>{/if}
							{#if r.recommends}<span class="quiet">{r.recommends}</span>{/if}
							{#each r.gaps as g (g)}<span class="gap">{g}</span>{/each}
						</div>
						<div class="act">
							{#if r.key}{@render rowKey(r.key)}{:else if r.note}<p class="quiet">{r.note}</p>{/if}
						</div>
					</li>
				{/each}
			</ul>
			{#if data.more}
				<p><a class="key key-row" href={`${stopHref(data.stop)}${data.fix ? '&fix=1' : ''}&all=1#stop-list`}>Show {data.more} more</a></p>
			{/if}
		{:else}
			<p class="quiet">Nobody is waiting here now.</p>
		{/if}

		{#if data.fold.length}
			<details class="fold">
				<summary>Also needing sheets for a later shift: {data.fold.length}</summary>
				<ul class="rows paper">
					{#each data.fold as r (r.personKey + (r.bookingKey ?? ''))}
						<li>
							<div class="who">
								<a href={r.href}>{r.name}</a>
								{#if r.shift}<span class="shift" title={r.place}>{r.shift}</span>{/if}
							</div>
							<div class="said"><SheetTag words={r.tag.words} tone={r.tag.tone} /></div>
							<div class="act">
								{#if r.key}{@render rowKey(r.key)}{:else if r.note}<p class="quiet">{r.note}</p>{/if}
							</div>
						</li>
					{/each}
				</ul>
			</details>
		{/if}
	</section>

	{#if nextStop}
		<div class="nextstop paper">
			<p>
				When a row is done, that person moves to {nextStop.n}
				{nextStop.name}. {people(nextStop.count)}
				{nextStop.count === 1 ? 'is' : 'are'} there{nextStop.n === checkInStop ? ', waiting for the check-in two days before their shift' : ''}.
			</p>
			<a class="key key-action" href={stopHref(nextStop.n)}>Go to {nextStop.n}, {nextStop.name}</a>
		</div>
	{/if}
</main>

<style>
	.line {
		margin: var(--space-4) 0 var(--space-2);
	}
	.track {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(var(--stops, 7), minmax(0, 1fr));
		gap: var(--space-2);
	}
	.track > li {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.drop {
		flex: 1;
		display: flex;
		flex-direction: column;
		position: relative;
	}
	.station {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-min);
		padding: var(--space-2) var(--space-2) var(--space-3);
		text-align: center;
		list-style: none;
		cursor: pointer;
		color: var(--text);
		border: 1px solid var(--control-edge);
		border-radius: var(--radius);
		background-color: var(--metal-lo);
		background-image: var(--metal);
		box-shadow: var(--bevel-hi-control), var(--bevel-lo), var(--drop-control);
	}
	.station::-webkit-details-marker {
		display: none;
	}
	.station:hover {
		background-image: var(--metal-hover);
	}
	.station[aria-current] {
		background: var(--sunk);
		box-shadow: var(--inset-key);
		border-color: var(--accent-fill);
	}
	.station[aria-current] .name {
		color: var(--link);
	}
	.station .n {
		font-size: var(--fs-title);
		font-weight: 700;
		line-height: 1;
		color: var(--text-strong);
	}
	.station .name {
		font-weight: 700;
		color: var(--text-strong);
		line-height: var(--lh-tight);
		overflow-wrap: anywhere;
	}
	.station .next {
		font-size: var(--fs-body);
		color: var(--text-muted);
		line-height: var(--lh-tight);
	}
	.late {
		color: var(--danger);
		font-weight: 700;
	}
	.station .late {
		font-size: var(--fs-body);
	}
	.station .late::before {
		content: '';
		display: inline-block;
		width: 0.6em;
		height: 0.6em;
		margin-right: 0.35em;
		border-radius: 999px;
		background: var(--danger-fill);
	}
	.panel {
		position: absolute;
		top: calc(100% + 10px);
		left: 0;
		z-index: 5;
		width: min(25rem, 86vw);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		text-align: left;
		background: var(--paper);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
	}
	.track > li:nth-child(n + 5) .panel {
		left: auto;
		right: 0;
	}
	.sheets {
		font-weight: 700;
		color: var(--text-strong);
	}
	.fix {
		padding: var(--space-1) var(--space-2);
		background: var(--limonite-wash);
		color: var(--limonite-ink);
		border-radius: 6px;
	}
	.gap {
		display: inline-block;
		padding: 0 0.5em;
		border-radius: 6px;
		background: var(--limonite-wash);
		color: var(--limonite-ink);
		font-weight: 700;
	}
	.peek {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--rule);
	}
	.peek li {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.15em;
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--rule);
	}
	.peek a {
		font-weight: 700;
	}
	.shift {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.wait {
		color: var(--text-muted);
	}
	.loop {
		margin: var(--space-3) 0 0;
		padding-top: var(--space-2);
		border-top: 3px dashed var(--accent-fill);
	}
	.stopnow {
		margin-top: var(--space-4);
	}
	.stopnow > header {
		display: flex;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.stopnow > header h2 {
		margin: 0;
	}
	.rows {
		list-style: none;
		margin: var(--space-3) 0 0;
		padding: 0;
	}
	.rows > li {
		display: grid;
		grid-template-columns: minmax(10em, 1fr) minmax(12em, 1.4fr) auto;
		gap: var(--space-2) var(--space-4);
		align-items: center;
		padding: var(--space-3) var(--space-4);
		border-top: 1px solid var(--rule);
	}
	.rows > li:first-child {
		border-top: 0;
	}
	.who,
	.said {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-1);
		min-width: 0;
	}
	.who a {
		font-weight: 700;
	}
	.act {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		justify-content: flex-end;
	}
	.from {
		display: inline-flex;
		align-items: center;
		gap: 0.5em;
		flex-wrap: wrap;
	}
	.from b {
		color: var(--text-strong);
	}
	.from b.nobody {
		color: var(--danger);
	}
	.kind {
		color: var(--text-muted);
	}
	.face {
		flex: none;
		display: inline-grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		font-size: var(--fs-label);
		font-weight: 700;
		border: 2px solid var(--section-800);
		background: var(--section-800);
		color: var(--on-fill);
	}
	.face.place {
		border-radius: 6px;
	}
	.face.me {
		border-style: dashed;
		background: var(--section-150);
		color: var(--section-800);
	}
	.face.none {
		border: 2px dashed var(--danger);
		background: var(--danger-wash);
		color: var(--danger);
	}
	.face.own {
		border-color: var(--success);
		background: var(--success-wash);
		color: var(--success);
	}
	.need {
		display: inline-flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.45em;
		max-width: 100%;
		padding: 0.15em 0.6em 0.15em 0.5em;
		background: var(--paper);
		border: 1px solid var(--paper-edge);
		border-left: 4px solid var(--accent-fill);
		border-radius: 6px;
		vertical-align: middle;
	}
	.need.said {
		border-left-color: var(--limonite-fill);
	}
	.need b {
		font-size: calc(var(--fs-h2) * 1.2);
		line-height: 1;
		color: var(--text-strong);
	}
	.need .need-what {
		color: var(--text-muted);
		font-size: var(--fs-label);
	}
	.sheet-icon {
		position: relative;
		width: 13px;
		height: 16px;
		margin: var(--space-1) var(--space-1) 0 0;
		background: var(--paper);
		border: 1px solid var(--text-muted);
		border-radius: 1px;
		box-shadow:
			3px -3px 0 -1px var(--paper),
			3px -3px 0 0 var(--text-muted);
	}
	.own-badge {
		padding: 0 var(--space-1);
		border: 2px solid var(--success);
		border-radius: var(--radius);
		color: var(--success);
		font-weight: 700;
	}
	.steps {
		display: flex;
		gap: 0.2em;
		list-style: none;
		margin: 0;
		padding: 0;
		width: 100%;
	}
	.steps li {
		flex: 1;
		padding-top: var(--space-2);
		border-top: 5px solid var(--border);
		color: var(--text-muted);
		white-space: nowrap;
	}
	.steps li.done {
		border-top-color: var(--accent-fill);
		color: var(--text-strong);
		font-weight: 700;
	}
	.fold {
		margin-top: var(--space-3);
	}
	.fold summary {
		min-height: var(--control-min);
		display: flex;
		align-items: center;
		cursor: pointer;
		font-weight: 700;
	}
	.nextstop {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		margin-top: var(--space-4);
		padding: var(--space-3) var(--space-4);
	}
	.nextstop p {
		margin: 0;
		flex: 1 1 16em;
	}
	@media (max-width: 60rem) {
		.track {
			grid-template-columns: 1fr;
		}
		.station {
			flex-direction: row;
			flex-wrap: wrap;
			text-align: left;
			column-gap: var(--space-3);
			padding: var(--space-2) var(--space-3);
		}
		.station .name {
			flex: 1 1 8em;
		}
		.station .next,
		.station .late {
			flex-basis: 100%;
		}
		.panel {
			position: static;
			width: auto;
			margin-top: var(--space-2);
		}
	}
	@media (max-width: 48rem) {
		.rows > li {
			grid-template-columns: minmax(0, 1fr);
			padding: var(--space-3);
		}
		.act {
			justify-content: flex-start;
		}
	}
</style>
