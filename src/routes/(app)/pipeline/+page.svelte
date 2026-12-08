<script lang="ts">
	import type { PageProps } from './$types';
	import type { SubmitFunction } from '$app/forms';
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import StopDisc from '#lib/components/StopDisc.svelte';
	import SheetTag from '#lib/components/SheetTag.svelte';
	import SheetBadge from '#lib/components/SheetBadge.svelte';
	import BoardCard from '#lib/components/BoardCard.svelte';
	import Highlights from '#lib/components/Highlights.svelte';
	import { hrefShown, shown } from '../../../lib/pages';
	import { LATE } from '../../../lib/schedule/custody';
	import { priorityPrefix } from '../../../lib/schedule/priorities';
	import type { GiverChip, PipelineRow, RowKey } from '../../../lib/server/app/pipeline';

	let { data }: PageProps = $props();

	const scopeQ = $derived(data.scope === 'everyone' ? '&scope=everyone' : '');
	const stopHref = (n: number | 'all') => `/pipeline?stop=${n}${scopeQ}${data.openedQ}`;
	/** This week and Everyone keep the open stop, the runner and where the visit opened (M1, M5). */
	const scopeHref = (everyone: boolean) =>
		`/pipeline?stop=${data.stop ?? 'all'}${everyone ? '&scope=everyone' : ''}${data.board?.who ? `&who=${encodeURIComponent(data.board.who)}` : ''}${data.openedQ}`;
	const open = $derived(data.stops.find((s) => s.n === data.stop) ?? data.stops[0]);
	const nextStop = $derived(data.stop === null ? null : (data.stops.find((s) => s.n === data.stop! + 1) ?? null));
	const board = $derived(data.board);
	const cardsAt = (n: number) => board?.counts[n] ?? 0;
	const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
	/** Whose runs: Everyone, or one runner's cards, at the stop that is open. */
	const whoHref = (key: string | null) => `${stopHref(data.stop ?? 'all')}${key ? `&who=${encodeURIComponent(key)}` : ''}`;
	/** Stop 1 shows its people in place of the board; 3 and 7 their cards, then their people (spec 8.4). */
	const stopLine = (n: number) => (n === 1 ? 'its people show.' : n === 3 || n === 7 ? 'its cards and its people show.' : 'only its cards show.');
	const rowsHead = (n: number) => (n === 3 ? 'Check-ins at this stop' : 'People at this stop');
	const last = $derived(data.stops[data.stops.length - 1]);
	const people = (n: number) => (n === 1 ? '1 person' : `${n} people`);
	/** B8: "all 9 people", but "the 1 person". */
	const allOf = (n: number) => (n === 1 ? 'the 1 person' : `all ${n} people`);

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

	/**
	 * W7: after a save from a row, where the person went, in the row's place:
	 * inside the row when they are still here, else where the row was.
	 */
	const flash = $derived(data.frame?.flash ?? null);
	const savedIn = $derived(flash && data.saved ? data.rows.findIndex((r) => r.personKey === data.saved) : -1);
	const gapAt = $derived(flash && data.saved && savedIn < 0 ? Math.min(data.at ?? 0, data.rows.length) : -1);

	/** A one-press key saves without moving the page, then focus goes to the row, or the line in its place. */
	const keep: SubmitFunction = ({ formElement }) => {
		const rowId = formElement.closest('li[id]')?.id ?? null;
		return async ({ result, update }) => {
			if (result.type !== 'redirect') return update();
			await goto(result.location, { refreshAll: true, reset: false });
			await tick();
			const el = (rowId ? document.getElementById(rowId) : null) ?? document.getElementById('saved');
			if (!el) return;
			if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
			el.focus({ preventScroll: true });
		};
	};
</script>

<svelte:head>
	<title>Pipeline | Volunteer HQ</title>
</svelte:head>

{#snippet rowKey(k: RowKey | null, label: string | null = null)}
	{#if k?.href}
		{#if hrefShown(k.href, data.frame?.hidden)}<a class="key key-row" href={k.href} data-job={k.job ? '' : undefined}>{label ?? k.label}</a>{/if}
	{:else if k?.post}
		<form method="POST" action={k.post} use:enhance={keep}>
			{#each Object.entries(k.fields) as [name, value] (name)}<input type="hidden" {name} {value} />{/each}
			<button class="key key-row">{k.label}</button>
		</form>
	{/if}
{/snippet}

{#snippet moved()}
	{#if flash}
		<span class="moved-words">{flash.words}{#if flash.next}{' '}{flash.next.words}{/if}</span>
		{#if flash.next && flash.next.n !== data.stop}<a class="key key-row" href={flash.next.href}>Go to {flash.next.n}</a>{/if}
		{#if flash.undo}
			<form method="POST" action="/changes?/undo">
				<input type="hidden" name="change" value={flash.undo} />
				<button class="key key-row">Undo</button>
			</form>
		{/if}
	{/if}
{/snippet}

{#snippet face(g: GiverChip)}
	<span class="from">
		<span class="face {g.kind}" aria-hidden="true">{g.initials}</span>
		<b class:nobody={g.kind === 'none'}>{g.name}</b>
		{#if g.what}<span class="kind">{g.what}</span>{/if}
	</span>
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

{#if data.highlights}
<main class="wrap">
	<Highlights
		{...data.highlights}
		opened={data.opened}
		savedLine={data.savedLine}
		boardHref={`/pipeline?view=board&opened=${data.opened}`}
		from={data.from}
		hidden={data.frame?.hidden}
	/>
</main>
{:else}
<main class="wrap">
	{#if board}
		<p class="switch">
			<a class="linkb" href={`/pipeline?view=highlights&opened=${data.opened}`} data-sveltekit-preload-data="off">{data.opened === 'highlights' ? 'Back to highlights' : 'See highlights'}</a>
		</p>
	{/if}
	<div class="head">
		<div class="head-title"><h1>Pipeline</h1></div>
		<div class="tools bank">
			<a href={scopeHref(false)} aria-current={data.scope === 'week' ? 'true' : undefined}>This week</a>
			<a href={scopeHref(true)} aria-current={data.scope === 'everyone' ? 'true' : undefined}>Everyone</a>
		</div>
	</div>
	{#if board}
		{#if data.savedLine}<p class="quiet">{data.savedLine}</p>{:else if board.leftThere}<p class="quiet">Opens on the full Pipeline, since that's where you left it.</p>{/if}
		<p class="lead">
			The Pipeline follows each volunteer from sign-up until the campaign has their signatures. Each stop shows how many people are there. The
			cards below are every sheet handoff; open a stop to see only its cards. Red means someone has waited too long.
		</p>
	{:else}
		<p class="lead">
			The Pipeline follows each volunteer from sign-up until the campaign has their signatures. Each stop below is one step on that way. Open a
			stop to see who is waiting there and do the one job that moves them on. Red means someone has waited too long.
		</p>
	{/if}

	<div class="line well">
		<!-- W1: every dropdown starts closed; only a key someone opens shows its panel. A new stop draws them closed again. -->
		{#key data.stop}
		<ol class="track" style:--stops={data.stops.length}>
			{#each data.stops as s (s.n)}
				<li>
					<details class="drop" name="stops">
						<summary class="station" aria-current={s.n === data.stop ? 'step' : undefined}>
							<StopDisc n={s.n} name={s.name} />
							<span class="n">{s.count}</span>
							<span class="name">{s.name}</span>
							{#if board}<span class="cards">{cardsAt(s.n) ? plural(cardsAt(s.n), 'card') : 'no cards'}</span>{/if}
							{#each s.lateWhy as why (why.words)}<span class="late">{why.n} {why.words}</span>{/each}
							<span class="next">Next: {s.next}</span>
							<span class="more">Who is here</span>
						</summary>
						<div class="panel">
							<p><strong>{people(s.count)}</strong>{#if s.split}: {s.split}{/if}</p>
							{#if s.sheets}<p class="sheets">{s.sheets}</p>{/if}
							{#if s.fix}
								<p class="fix">
									<strong>{s.fix.head}</strong>
									<span>{s.fix.why}</span>
									<a href={`/pipeline?stop=${s.n}&fix=1${scopeQ}`}>Show the {s.fix.n}</a>
								</p>
							{/if}
							{#if s.longest.length}
								<ul class="peek">
									{#each s.longest as r (r.personKey + (r.bookingKey ?? ''))}
										<li>
											{#if shown('people', data.frame?.hidden)}<a href={r.href}>{r.name}</a>{:else}<strong>{r.name}</strong>{/if}
											{#if r.peek}
												{#if r.peek.chip && r.peek.chipFirst}{@render face(r.peek.chip)}{/if}
												{#if r.peek.what}<span class="quiet">{r.peek.what}</span>{/if}
												{#if r.peek.chip && !r.peek.chipFirst}{@render face(r.peek.chip)}{/if}
												{#if r.peek.where}<span class="shift" title={r.place}>{r.peek.where}</span>{/if}
												{#if r.peek.why}<span class="wait" class:late={r.peek.red}>{r.peek.why}</span>{/if}
											{:else}
												{#if r.need}<SheetBadge badge={r.need} />{/if}
												{#if r.shift}<span class="shift" title={r.place}>{r.shift}</span>{/if}
												<span class="wait" class:late={!!r.late}>{r.waited}{r.late ? ', late' : ''}</span>
											{/if}
											{#each r.gaps as g (g)}<span class="gap">{g}</span>{/each}
											{#if r.peekKey && r.key}{@render rowKey(r.key, r.peekLabel)}{/if}
										</li>
									{/each}
								</ul>
								{#if s.count > s.longest.length}<p class="quiet">and {s.count - s.longest.length} more</p>{/if}
							{/if}
							{#if s.n === last.n}
								<p class="quiet">
									Booking a new shift takes a person off this list and back to 2, {data.stops[1].name}. Anyone not booked again within {LATE.STOP7_DAYS} days
									leaves the line.
								</p>
							{/if}
							{#if s.n === data.stop && !data.showRows}
								<a class="key key-row" href="#board">See its cards below</a>
							{:else if s.n === data.stop}
								<a class="key key-row" href="#stop-list">{s.count === 1 ? 'See the 1 person below' : `See all ${s.count} below`}</a>
							{:else}
								<a class="key key-row" href={stopHref(s.n)}>Open stop {s.n}: {allOf(s.count)}</a>
							{/if}
						</div>
					</details>
				</li>
			{/each}
		</ol>
		{/key}
		<p class="loop" style:--stops={data.stops.length}>
			<span class="arrow" aria-hidden="true">↺</span>
			<span>From {last.n}, back to 2: <a href={stopHref(last.n)}>{people(data.loop)} to book again</a>. Someone who books again starts over at Volunteer assigned.</span>
		</p>
	</div>

	{#if board}
		{#if data.stop !== null}
			<p class="stopnow-l">
				<b>Stop {open.n}, {open.name}:</b>
				{stopLine(open.n)}
				<a class="linkb" href={stopHref('all')}>Show every stop</a>
			</p>
		{/if}
		{#if data.stop !== 1}
			<div class="bwho" role="group" aria-label="Whose runs">
				<span>Whose runs:</span>
				<a href={whoHref(null)} aria-current={board.who === null ? 'true' : undefined}>Everyone</a>
				{#each board.runners as r (r.key)}<a href={whoHref(r.key)} aria-current={board.who === r.key ? 'true' : undefined}>{r.name}</a>{/each}
			</div>
			<div class="board" id="board">
				<section class="bcol need" aria-label="Needs someone">
					<header><h2>Needs someone</h2><span>{board.need.length}</span></header>
					{#each board.need as c (c.id)}<BoardCard card={c} from={data.from} hidden={data.frame?.hidden} />{:else}<p class="quiet">Nothing waiting on you.</p>{/each}
				</section>
				<section class="bcol prog" aria-label="In progress">
					<header><h2>In progress</h2><span>{board.prog.length}</span></header>
					<p class="quiet">Each run shows when and where the runner and the volunteer meet. A run with none after 2 days moves back to Needs someone.</p>
					{#each board.prog as c (c.id)}<BoardCard card={c} from={data.from} hidden={data.frame?.hidden} />{:else}<p class="quiet">None.</p>{/each}
				</section>
				<section class="bcol done" aria-label="Done this week">
					<header><h2>Done this week</h2><span>{board.done.length}</span></header>
					{#if board.signed}<p><strong>{plural(board.signed, 'signed sheet')}</strong> back with the campaign.</p>{/if}
					<ul class="bdone">
						{#each board.done as c (c.id)}<li>{c.title}</li>{/each}
					</ul>
				</section>
			</div>
		{/if}
		{#if data.stop === null}
			<p class="quiet">People who need a spot or a check-in keep their rows: open stop 1, 3 or 7.</p>
		{/if}
	{/if}

	{#if data.showRows}
	<section class="stopnow" id="stop-list" aria-labelledby="stop-h">
		<header>
			<StopDisc n={open.n} name={open.name} />
			{#if board && open.n !== 1}
				<h2 id="stop-h">{rowsHead(open.n)}</h2>
			{:else}
				<h2 id="stop-h">{open.name}: {head(open.name, data.fix ? data.listed : open.count)}</h2>
			{/if}
		</header>
		{#if data.sheetsStop}
			<p>
				Each row shows who brings the sheets, how many, and how far along they are. Someone who has their own needs nobody. {data.sortNote}
				{#if nextStop}When the sheets are in hand and the volunteer says yes at the check-in, they move to {nextStop.name}.{/if}
			</p>
		{:else}
			<p>
				{data.sortNote} What each person told us is in color.
				{#if nextStop}One key moves them to {nextStop.name}.{/if}
			</p>
		{/if}
		{#if data.rows.length}
			<ul class="rows paper" class:rows3={data.sheetsStop}>
				{#each data.rows as r, i (r.personKey + (r.bookingKey ?? ''))}
					{#if i === gapAt}<li class="moved" id="saved" tabindex="-1">{@render moved()}</li>{/if}
					<li id={`row-${r.personKey}-${r.bookingKey ?? 'none'}`}>
						<div class="who">
							{#if shown('people', data.frame?.hidden)}<a href={r.href}>{r.name}</a>{:else}<strong>{r.name}</strong>{/if}
							{#if r.shiftAt}<span class="shift" title={r.place}>{priorityPrefix(r.priority ?? (r.star ? 'star' : null))}{r.shiftAt}</span>{/if}
							{#if r.waited && !data.sheetsStop}<span class="wait" class:late={!!r.late}>Here {r.waited}{r.late ? `, late: ${r.late}` : ''}</span>{/if}
						</div>
						{#if data.sheetsStop}
							<!-- M7, M8: who brings them and how many; then how far along, with a late reason in red under the bar. -->
							<div class="hand">
								{#if r.own}<SheetTag words={r.tag.words} tone={r.tag.tone} />{:else}{@render chip(r)}{/if}
								{#if r.need}<SheetBadge badge={r.need} />{/if}
							</div>
							<div class="state">
								{#if r.steps}
									<ol class="steps">
										{#each r.steps as st (st.label)}<li class:done={st.done}>{st.label}</li>{/each}
									</ol>
								{/if}
								{#if r.own}<p class="inhand">Nobody needs to bring them</p>{/if}
								{#if r.lateLine}
									<p class="wait late">{r.lateLine}</p>
								{:else if r.checkIn}
									<p class="wait">{r.checkIn}</p>
								{:else if r.waited}
									<p class="wait">Here {r.waited}</p>
								{/if}
								{#if r.setAside}<p>{r.setAside}</p>{/if}
								{#if r.recommends}<p class="quiet">{r.recommends}</p>{/if}
								{#each r.gaps as g (g)}<span class="gap">{g}</span>{/each}
							</div>
						{:else}
							<div class="said">
								<SheetTag words={r.tag.words} tone={r.tag.tone} />
								{#if r.need}<SheetBadge badge={r.need} />{/if}
								{#if r.dropTo}<span class="quiet">{r.dropTo}</span>{/if}
								{#if r.told}<span class="quiet">{r.told}</span>{/if}
								{@render chip(r)}
								{#if r.recommends}<span class="quiet">{r.recommends}</span>{/if}
								{#each r.gaps as g (g)}<span class="gap">{g}</span>{/each}
							</div>
						{/if}
						<div class="act">
							{#if r.key}{@render rowKey(r.key)}{:else if r.note}<p class="quiet">{r.note}</p>{/if}
						</div>
						{#if i === savedIn}<p class="moved in-row" id="saved" tabindex="-1">{@render moved()}</p>{/if}
					</li>
				{/each}
				{#if gapAt === data.rows.length}<li class="moved" id="saved" tabindex="-1">{@render moved()}</li>{/if}
			</ul>
			{#if data.more}
				<p><a class="key key-row" href={`${stopHref(data.stop ?? open.n)}${data.fix ? '&fix=1' : ''}&all=1#stop-list`}>Show {data.more} more</a></p>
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
								{#if shown('people', data.frame?.hidden)}<a href={r.href}>{r.name}</a>{:else}<strong>{r.name}</strong>{/if}
								{#if r.shiftAt}<span class="shift" title={r.place}>{r.shiftAt}</span>{/if}
							</div>
							<div class="said">
								<SheetTag words={r.tag.words} tone={r.tag.tone} />
								{#if r.need}<SheetBadge badge={r.need} />{/if}
							</div>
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
	{/if}
</main>
{/if}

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
		/* D3: row 1 holds the keys, row 2 the open dropdown, so it pushes the content below down. */
		grid-template-rows: auto auto;
		gap: 0 var(--space-2);
	}
	.track > li,
	.drop {
		display: grid;
		grid-row: span 2;
		grid-template-rows: subgrid;
		grid-template-columns: minmax(0, 1fr);
		min-width: 0;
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
	/* D6: Who is here carries the caret, so the shared summary chevron and bold stay off the key. */
	.station {
		font-weight: 400;
	}
	.station::after {
		content: none;
	}
	.station:hover {
		background-image: var(--metal-hover);
	}
	.station[aria-current] {
		background: var(--sunk);
		box-shadow: var(--inset-key);
		border-color: var(--accent-fill);
	}
	/* W2: an open key stays raised, ringed in azurite; only the current stop is sunk, so one key looks pressed. */
	.drop[open] > .station {
		background-color: var(--metal-lo);
		background-image: var(--metal);
		border-color: var(--accent-fill);
		box-shadow: 0 0 0 2px var(--accent-fill), var(--bevel-hi-control), var(--drop-control);
	}
	.drop[open] > .station[aria-current] {
		background: var(--sunk);
		box-shadow: 0 0 0 2px var(--accent-fill), var(--inset-key);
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
	/* D6: the toggle reads Who is here, with a caret that turns up when open. */
	.station .more {
		margin-top: auto;
		font-weight: 700;
		color: var(--link);
	}
	.station .more::after {
		content: '';
		display: inline-block;
		margin-left: 0.4em;
		border: 0.32em solid transparent;
		border-top-color: currentColor;
		border-bottom: 0;
		vertical-align: 0.15em;
	}
	.drop[open] > .station .more::after {
		border-top: 0;
		border-bottom: 0.32em solid currentColor;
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
		--panel-w: min(25rem, 86vw);
		position: relative;
		z-index: 1;
		width: var(--panel-w);
		margin-top: var(--space-2);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		text-align: left;
		background: var(--paper);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
	}
	/* The last stops open toward the left, so the dropdown stays on the track. */
	.track > li:nth-child(n + 5) .panel {
		margin-left: calc(100% - var(--panel-w));
	}
	.sheets {
		font-weight: 700;
		color: var(--text-strong);
	}
	/* M1: the heading, the reasons and Show the N, each on its own line. */
	.fix {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-1);
		padding: var(--space-1) var(--space-2);
		background: var(--limonite-wash);
		color: var(--limonite-ink);
		border-radius: 6px;
	}
	.fix a {
		font-weight: 700;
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
	/* W6: the loop runs under the line from stop 2 to the last stop, with the arrow and a link to the last stop. */
	/* M2: a late reason is red; .wait above would otherwise turn it grey. */
	.wait.late {
		color: var(--danger);
	}
	.loop {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: var(--space-3) calc(100% / var(--stops, 7) * 0.5) 0 calc(100% / var(--stops, 7) * 1.5);
		padding-top: var(--space-2);
		border-top: 3px dashed var(--accent-fill);
		color: var(--text-muted);
	}
	.loop a {
		font-weight: 700;
	}
	.loop .arrow {
		color: var(--link);
		font-weight: 700;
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
	/* Sheets in hand, no giver on record: neutral graphite outline, never red. */
	.face.hand {
		background: var(--section-150);
		color: var(--section-800);
	}
	.face.own {
		border-color: var(--success);
		background: var(--success-wash);
		color: var(--success);
	}
	/* M7, M8: stop 3's four columns: who, who brings them, how far along, the key on the right. */
	.rows3 > li {
		grid-template-columns: 13em 19em minmax(0, 1fr) auto;
	}
	.hand,
	.state {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-1);
		min-width: 0;
	}
	.state p {
		margin: 0;
	}
	.inhand {
		color: var(--success);
		font-weight: 700;
	}
	/* W7: where the person went, in the row's place. */
	.rows > li.moved,
	.moved.in-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		background: var(--azurite-wash);
	}
	.moved.in-row {
		grid-column: 1 / -1;
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius);
	}
	.moved-words {
		flex: 1 1 16em;
	}
	.moved form {
		margin: 0;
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
	/* Spec 8.1: the board's view switch, the open stop's line, Whose runs, the three columns. */
	.switch {
		margin: 0;
	}
	.linkb {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		color: var(--link);
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.linkb:hover {
		color: var(--link-hover);
	}
	.station .cards {
		font-size: var(--fs-body);
		color: var(--text-muted);
	}
	.stopnow-l {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-3);
		margin: var(--space-4) 0 0;
	}
	.bwho {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin: var(--space-4) 0 var(--space-3);
	}
	/* Each control sets its own text colour, so dark mode never draws white on white (thread a91d08af). */
	.bwho a {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		padding: 0 var(--space-3);
		border-radius: 999px;
		border: 1px solid var(--section-300);
		background: var(--paper);
		color: var(--text-strong);
		text-decoration: none;
	}
	.bwho a:hover {
		text-decoration: underline;
	}
	.bwho a[aria-current] {
		background: var(--text-strong);
		border-color: var(--text-strong);
		color: var(--on-fill);
		font-weight: 700;
	}
	.board {
		display: grid;
		grid-template-columns: 1.25fr 1fr 0.8fr;
		gap: var(--space-4);
		align-items: start;
	}
	.bcol {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
	}
	.bcol > p {
		margin: 0;
	}
	.bcol > header {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius);
		color: var(--text-strong);
	}
	.bcol > header h2 {
		margin: 0;
	}
	.bcol > header span {
		font-weight: 700;
	}
	.bcol.need > header {
		background: var(--limonite-fill);
	}
	.bcol.prog > header {
		background: var(--azurite-wash);
		border: 1px solid var(--accent-fill);
	}
	.bcol.done > header {
		background: var(--success-wash);
		border: 1px solid var(--success-fill);
	}
	.bdone {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.bdone li {
		padding: var(--space-2) var(--space-3);
		background: var(--paper);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
	}
	@media (max-width: 60rem) {
		.board {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 60rem) {
		.rows3 > li {
			grid-template-columns: minmax(0, 1fr);
		}
		.loop {
			margin: var(--space-3) 0 0;
		}
		.track {
			grid-template-columns: 1fr;
			grid-template-rows: none;
			gap: var(--space-2);
		}
		.track > li,
		.drop {
			display: flex;
			flex-direction: column;
			grid-row: auto;
		}
		.station {
			flex-direction: row;
			flex-wrap: wrap;
			text-align: left;
			column-gap: var(--space-3);
			padding: var(--space-2) var(--space-3);
		}
		/* D6: on a phone the count sits at the right end of the title row. */
		.station .name {
			flex: 1 1 8em;
			order: 1;
		}
		.station .n {
			order: 2;
		}
		.station .late,
		.station .cards {
			order: 3;
		}
		.station .next {
			order: 4;
		}
		.station .more {
			order: 5;
		}
		.station .next,
		.station .late,
		.station .cards,
		.station .more {
			flex-basis: 100%;
			padding-left: calc(1.7em + var(--space-3));
		}
		.panel,
		.track > li:nth-child(n + 5) .panel {
			width: auto;
			margin-left: 0;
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
		/* M7: stop 3 keeps its key on the right on a phone, as the mockup does. */
		.rows3 .act {
			justify-content: flex-end;
		}
	}
</style>
