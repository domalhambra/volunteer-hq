<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import TurnedOff from '../../../../lib/components/TurnedOff.svelte';
	import { bookingStateWord } from '../../../../lib/schedule/personWords';
	import OpenSpots from '../../../../lib/components/OpenSpots.svelte';
	import SheetBadge from '../../../../lib/components/SheetBadge.svelte';
	import RecommendPop from '../../../../lib/components/RecommendPop.svelte';
	import { mapsUrl } from '../../../../lib/schedule/maps';
	let { data, form }: PageProps = $props();
	const live = $derived(data.off ? 0 : data.mine.filter((m) => m.state !== 'cancelled').length);
	const swapping = $derived(data.off ? undefined : data.mine.find((m) => m.bookingKey === data.swap));
	const stateWord = bookingStateWord;
	const fill = (filled: number, spots: number, state: string) =>
		filled === 1 && state !== 'cancelled' ? "You're the first one here." : `${filled} of ${spots} spots filled here.`;
	const swapHref = (key: string) => `/v/${data.off ? '' : data.token}?swap=${encodeURIComponent(key)}#open-spots`;
	// A runner's link reads as separate sections: each opens with a banded heading (9.2).
	const plate = $derived(!data.off && (data.runner || data.sheetsComing.length) ? 'plate band' : 'plate');
</script>

<svelte:head>
	<title>{data.off ? 'This link is turned off' : 'Your shifts'} | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if data.off}
	<TurnedOff off={data} />
{:else}
<main class="wrap">
	<p class="quiet">{data.group}</p>
	<h1>Hi {data.first}</h1>
	{#if data.done}<p class="paper card" role="status">{data.done}</p>{/if}
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if data.report}
		<section class="paper panel">
			<div class="plate"><h2>{data.report.question}</h2></div>
			<div class="pad"><Button variant={data.reportPrimary ? 'primary' : 'row'} href={`/v/${data.token}/report?booking=${encodeURIComponent(data.report.bookingKey)}`}>Tell us how it went</Button></div>
		</section>
	{/if}

	<!-- P5 (thread 6f8b42c5): one link, more sections; a runner's come first, as the mockup orders them. -->
	{#if data.runner}
		{@const r = data.runner}
		<section class="paper panel">
			<div class="plate band"><h2>What you're carrying</h2></div>
			<div class="carry">
				{#if r.carry.length}
					<p class="badges">{#each r.carry as b, i (i)}<SheetBadge badge={b} />{/each}</p>
				{/if}
				{#if r.blankWords}<p>{r.blankWords}</p>{/if}
				{#each r.signedLines as line, i (i)}<p class="carry-note">{line}</p>{/each}
			</div>
		</section>

		<section class="paper panel">
			<div class="plate band"><h2>Your runs</h2><span class="label">{r.runs.length} to do</span></div>
			{#if r.runs.length}
				<ul class="shifts">
					{#each r.runs as run (run.id)}
						<li>
							<p><strong>{run.when}</strong>{' · '}{run.title}</p>
							{#if run.detail}<p class="quiet">{run.detail}{#if run.address}{' · '}<a href={mapsUrl(run.address)}>Open in maps</a>{/if}</p>{/if}
							{#if run.stock.words}<p class="stockline" class:short={run.stock.short}>{run.stock.words}</p>{/if}
							{#if run.line}<p class="attention">{run.line}</p>{/if}
							{#if run.knows}<p class="quiet">You said you will go.</p>{/if}
							<form method="POST" action="?/rundone" class="done">
								<input type="hidden" name="run" value={run.id} />
								{#if run.kind === 'delivery'}
									<!-- The planned count goes in unless the runner says otherwise; with no plan count, the field shows. -->
									<details class="other" open={run.sheets === null}>
										<summary>{run.sheets === null ? 'How many sheets did you drop off?' : 'Dropped a different number?'}</summary>
										<div class="field">
											<label for={`sheets-${run.id}`}>How many sheets did you drop off?</label>
											<input id={`sheets-${run.id}`} type="number" inputmode="numeric" min="0" name="sheets" value={run.sheets ?? ''} />
										</div>
									</details>
								{:else}
									<div class="field">
										<label for={`sheets-${run.id}`}>How many signed sheets did you get?</label>
										<input id={`sheets-${run.id}`} type="number" inputmode="numeric" min="0" name="sheets" value={run.reported ?? ''} />
										<span class="quiet">A guess is fine.</span>
									</div>
								{/if}
								<div class="buttons">
									{#if !run.knows}<Button variant="row" formaction="?/going">Got it, I'll go</Button>{/if}
									<Button variant={run.primary ? 'primary' : 'row'}>{run.kind === 'delivery' ? 'Done: I delivered them' : 'Done: I have them'}</Button>
									<Button variant="row" formaction="?/cantdo">I can't do it</Button>
								</div>
							</form>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="pad">No runs for you right now. Take one from the list below.</p>
			{/if}
			{#if r.off.length}
				<ul class="shifts">
					{#each r.off as o (o.id)}
						<li>
							<strong>{o.title}</strong>
							<p>{o.when}</p>
							<p class="attention">{o.line}</p>
						</li>
					{/each}
				</ul>
			{/if}
		</section>

		<section class="paper panel">
			<div class="plate band"><h2>Sheets to move near you</h2><span class="label">{r.near.length} waiting</span></div>
			<div class="pad map-wrap">
				<p class="quiet">Runs nobody has taken yet, your part of town first. Take one and it's yours; your organizer sees it on Updates.</p>
				<p>{r.home ? `You are in ${r.home}.` : 'Your part of town is not on file. Ask your organizer to add it.'}</p>
				<ul class="map" aria-label="Runs waiting in each part of town">
					{#each r.parts as p (p.part)}
						<li class:mine={p.mine}><strong>{p.part}</strong><span>{p.open} waiting</span></li>
					{/each}
				</ul>
			</div>
			{#if r.near.length}
				<ul class="shifts">
					{#each r.near as n (n.id)}
						<li>
							<p><strong>{n.when}</strong>{' · '}{n.words}{#if n.tag}{' '}<span class="area" class:near={n.near === 'same'}>{n.tag}</span>{/if}</p>
							<p class="quiet">{#if n.forShift}{n.forShift}{/if}{#if n.forShift && n.sheets !== null}{' · '}{/if}{#if n.sheets !== null}{n.sheets} {n.sheets === 1 ? 'sheet' : 'sheets'}{/if}</p>
							{#if n.stock}<p class="stockline short">{n.stock}</p>{/if}
							<div class="buttons">
								<form method="POST" action="?/takerun">
									<input type="hidden" name="run" value={n.id} />
									<Button variant="row">I'll take it</Button>
								</form>
								<RecommendPop run={n} open={data.recommend === n.id} error={data.recommend === n.id ? (form?.error ?? null) : null} />
							</div>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="pad">Nothing is waiting for a runner right now.</p>
			{/if}
		</section>
	{/if}

	{#if data.sheetsComing.length}
		<!-- G14, M16: who brings the volunteer's sheets, above the shifts, as the mockup has it. -->
		<section class="paper panel" id="your-sheets">
			{#each data.sheetsComing as c, i (c.id)}
				<div class="plate band" class:later={i > 0}><h2>Your sheets for {c.day}</h2></div>
				<div class="sheets-for" id={`sheets-${c.id}`}>
					<span class="giver"><span class="disc" aria-hidden="true">{c.initials}</span><span><strong>{c.giver}</strong> <span class="quiet">brings them</span></span></span>
					{#if c.sheets !== null}
						<SheetBadge badge={{ n: c.sheets, unit: c.sheets === 1 ? 'sheet' : 'sheets', what: c.what, tone: 'need' }} />
					{:else}
						<p>{c.badge}</p>
					{/if}
					{#if c.notCome}
						<p role="status">{c.thanks}</p>
						<form method="POST" action="?/came" class="buttons">
							<input type="hidden" name="run" value={c.id} />
							<Button variant="quiet">They came after all</Button>
						</form>
					{:else}
						<form method="POST" action="?/gotblank" class="buttons">
							<input type="hidden" name="run" value={c.id} />
							<Button variant={c.primary ? 'primary' : 'row'}>I got them</Button>
						</form>
						{#if c.canSayNotCome}
							<!-- M16 (Dom, 2026-12-06): a text link, as the mockup has it; a plain form keeps it working without script. -->
							<form method="POST" action="?/notcome">
								<input type="hidden" name="run" value={c.id} />
								<button class="textlink">They haven't come</button>
							</form>
						{/if}
					{/if}
				</div>
			{/each}
		</section>
	{/if}

	{#if data.mine.length}
		<section class="paper panel">
			<div class={plate}><h2>Your shifts</h2><span class="label">{live} coming up</span></div>
			<ul class="shifts">
				{#each data.mine as m (m.bookingKey)}
					<li>
						<div class="head"><strong>{m.shift.where}</strong><span class="state">{stateWord[m.state]}</span></div>
						<p>{m.words}</p>
						<p class="quiet">
							{#if m.shift.address}{m.shift.address} · <a href={mapsUrl(m.shift.address)}>Open in maps</a> · {/if}{fill(m.shift.filled, m.shift.spots, m.state)}
						</p>
						{#if data.petitionOn && m.state !== 'cancelled'}<p>Sheets: {m.sheets}</p>{/if}
						{#if m.state !== 'cancelled'}
							<div class="buttons">
								{#if data.petitionOn}<Button variant="row" href={`/v/${data.token}/sheets?booking=${encodeURIComponent(m.bookingKey)}&step=has`}>{m.sheetsAnswered ? 'Change' : 'Do you have sheets for this shift?'}</Button>{/if}
								{#if m.canConfirm}
									<form method="POST" action="?/confirm">
										<input type="hidden" name="booking" value={m.bookingKey} />
										<Button variant="row">I'll be there</Button>
									</form>
								{/if}
								{#if data.moved}<Button variant="row" href={swapHref(m.bookingKey)}>I want another spot instead</Button>{/if}
								<Button variant="row" href={`/v/${data.token}/cant?booking=${encodeURIComponent(m.bookingKey)}`}>I can't make it</Button>
							</div>
							{#if data.runner && (data.runner.blank ?? 0) > 0}
								<!-- C3: sheets for a runner's own shift come from their stock. -->
								<form method="POST" action="?/fromstock" class="stock">
									<input type="hidden" name="booking" value={m.bookingKey} />
									<div class="field">
										<label for={`stock-${m.bookingKey}`}>Sheets from your stock for this shift</label>
										<input id={`stock-${m.bookingKey}`} type="number" inputmode="numeric" min="1" name="sheets" required />
										<span class="quiet">A guess is fine.</span>
									</div>
									<Button variant="row">Use sheets from my stock</Button>
								</form>
							{/if}
						{/if}
					</li>
				{/each}
			</ul>
			{#if live}
				<!-- Requested buddy: a name typed, never picked from a list (Dom, 2026-12-06). -->
				<form method="POST" action="?/buddy" class="buddy">
					<div class="field">
						<label for="buddy">Going with a friend? Type their name <span class="quiet">(optional)</span></label>
						<input id="buddy" name="buddy" type="text" maxlength="80" autocomplete="off" />
						{#if data.hasBuddyRequest}<span class="quiet">We have your buddy request. To change it, type a different name and tap Save.</span>{/if}
					</div>
					<div class="buttons">
						<Button variant="row">Save</Button>
						{#if data.hasBuddyRequest}<Button variant="row" name="clear" value="1" formnovalidate>Remove my request</Button>{/if}
					</div>
				</form>
			{/if}
			{#if data.moved && live}
				<p class="quiet hint">I want another spot instead shows the open spots below; your spot stays yours until you pick a new one, then it opens for someone else.</p>
			{/if}
		</section>
	{:else}
		<p class="paper card">You have no shifts coming up.</p>
	{/if}

	{#if data.setupNeeded}
		<section class="paper panel" id="open-spots">
			<div class="plate"><h2>Open spots</h2></div>
			<p class="pad">
				Fill in the Onboarding form first. Then you can pick a shift here.
				{#if data.setupUrl}<br /><a href={data.setupUrl}>Open the Onboarding form</a>{/if}
			</p>
		</section>
	{:else}
		{#each data.buddyAsks as a (a.shiftKey)}
			<section class="paper panel">
				<div class="plate"><h2>{a.first} asked to go out with you</h2></div>
				<form method="POST" action="?/take" class="pad">
					<p>{a.first} is on {a.words}. {a.open} {a.open === 1 ? 'spot' : 'spots'} left.</p>
					<input type="hidden" name="shift" value={a.shiftKey} />
					<div class="buttons"><Button variant="row">Take that spot</Button></div>
				</form>
			</section>
		{/each}
		{#if swapping}
			<p class="paper card" role="status">
				You are looking for a spot to take the place of {swapping.shift.where}, {swapping.words}. It stays yours until you pick a new one.
			</p>
		{/if}
		<OpenSpots spots={data.spots} total={data.total} held={data.held} query={{ ...data.query, swap: data.swap }} action="?/take" primary={data.spotsPrimary} />
	{/if}

	{#if data.slug}
		<section class="paper panel">
			<div class="plate"><h2>None of these work?</h2></div>
			<p class="pad"><a href={`/free/${data.slug}?from=${data.token}`}>Tell us when you are free</a> and your organizer will match you to spots.</p>
		</section>
	{/if}
</main>
{/if}

<style>
	main {
		display: flex;
		flex-direction: column;
		gap: var(--gap-row);
	}
	p,
	h1 {
		margin: 0;
	}
	.shifts {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.shifts li {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
	}
	.shifts li:first-child {
		border-top: 0;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-1) var(--gap-item);
	}
	.buddy {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		padding-top: var(--space-2);
	}
	.buttons form {
		display: contents;
	}
	.pad,
	.hint {
		padding: var(--pad-card);
	}
	/* A banded section heading: azurite wash, azurite edge, space above (9.2). */
	.band {
		background-image: none;
		background-color: var(--azurite-wash);
		border-left: 6px solid var(--accent-fill);
	}
	section:has(.band) {
		margin-top: var(--gap-group);
	}
	.choice {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 36px;
	}
	/* P10: What you're carrying, each stack a sheet badge with the number large. */
	.carry {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--pad-card);
	}
	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.carry-note {
		padding: var(--space-1) var(--space-2);
		background: var(--azurite-wash);
		border-radius: var(--radius);
	}
	/* The giver chip (G9): a graphite disc with initials, the name in bold, what they are in small words. */
	.giver {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}
	.disc {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: 50%;
		background: var(--section-800);
		color: var(--surface-raised);
	}
	.textlink {
		align-self: flex-start;
		min-height: 36px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--link);
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}
	.sheets-for {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--pad-card);
	}
	.later {
		border-top: 1px solid var(--rule);
	}
	/* M14: the run's part of town against the runner's, as the plan form's tag. */
	.area {
		display: inline-block;
		padding: 0 var(--space-2);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		background: var(--surface-raised);
		font-size: var(--fs-label);
		font-weight: 700;
	}
	.area.near {
		background: var(--success-wash);
		color: var(--success);
	}
	.stockline {
		align-self: flex-start;
		padding: var(--space-1) var(--space-2);
		background: var(--success-wash);
		color: var(--success);
	}
	.stockline.short {
		background: var(--limonite-wash);
		color: var(--limonite-ink);
	}
	.done,
	.stock {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding-top: var(--space-2);
	}
	.other summary {
		cursor: pointer;
		color: var(--link);
		text-decoration: underline;
		width: fit-content;
	}
	.other[open] summary {
		margin-bottom: var(--space-1);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.map-wrap {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.map {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: 1fr 1fr;
		max-width: 28rem;
		border: 1px solid var(--rule);
	}
	.map li {
		display: flex;
		flex-direction: column;
		padding: var(--space-2);
		border: 1px solid var(--rule);
	}
	.map li.mine {
		background: var(--azurite-wash);
	}
</style>
