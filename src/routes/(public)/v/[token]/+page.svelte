<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import TurnedOff from '../../../../lib/components/TurnedOff.svelte';
	import { bookingStateWord } from '../../../../lib/schedule/personWords';
	import OpenSpots from '../../../../lib/components/OpenSpots.svelte';
	import { onMount, tick } from 'svelte';
	let { data, form }: PageProps = $props();
	const live = $derived(data.off ? 0 : data.mine.filter((m) => m.state !== 'cancelled').length);
	const swapping = $derived(data.off ? undefined : data.mine.find((m) => m.bookingKey === data.swap));
	const stateWord = bookingStateWord;
	const fill = (filled: number, spots: number, state: string) =>
		filled === 1 && state !== 'cancelled' ? "You're the first one here." : `${filled} of ${spots} spots filled here.`;
	const swapHref = (key: string) => `/v/${data.off ? '' : data.token}?swap=${encodeURIComponent(key)}#open-spots`;
	// A runner's link reads as separate sections: each opens with a banded heading (9.2).
	const plate = $derived(!data.off && data.runner ? 'plate band' : 'plate');

	/** One open run on Sheets to move near you, as the page has it. */
	type NearRow = { id: string; words: string; whenFull: string; runners: { key: string; name: string; area: string | null; load: string }[] };
	// G18: with script, "Recommend someone else" opens a modal dialog; without, a details under the key.
	let js = $state(false);
	onMount(() => (js = true));
	let recDialog = $state<HTMLDialogElement>();
	let recRun = $state<NearRow | null>(null);
	let recWho = $state('');
	let recOpener: HTMLElement | null = null;
	async function openRecommend(n: NearRow, opener: HTMLElement) {
		recOpener = opener;
		recRun = n;
		recWho = n.runners[0]?.key ?? 'other';
		await tick();
		// showModal moves focus to the first control inside; Escape closes it.
		recDialog?.showModal();
	}
	/** Closed by Close, Escape or the backdrop: focus goes back to the key that opened it. */
	function recommendClosed() {
		recRun = null;
		recOpener?.focus();
		recOpener = null;
	}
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
			<div class="pad"><Button variant="primary" href={`/v/${data.token}/report?booking=${encodeURIComponent(data.report.bookingKey)}`}>Tell us how it went</Button></div>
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
							{#if m.shift.address}{m.shift.address} · <a href={`https://maps.google.com/?q=${encodeURIComponent(m.shift.address)}`}>Open in maps</a> · {/if}{fill(m.shift.filled, m.shift.spots, m.state)}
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

	{#if data.sheetsComing.length}
		<!-- G14: who brings the volunteer's sheets, and what to press when they come or do not. -->
		<section class="paper panel">
			<div class={plate}><h2>Your sheets</h2></div>
			<ul class="shifts">
				{#each data.sheetsComing as c (c.id)}
					<li>
						<strong>Your sheets for {c.day}</strong>
						<span class="giver"><span class="disc" aria-hidden="true">{c.initials}</span><strong>{c.giver}</strong><span class="quiet">runner</span></span>
						<span class="badge">{c.badge}</span>
						{#if c.notCome}
							<p>Thanks, we told your organizer.</p>
							<form method="POST" action="?/came" class="buttons">
								<input type="hidden" name="run" value={c.id} />
								<Button variant="quiet">They came after all</Button>
							</form>
						{:else}
							<form method="POST" action="?/gotblank" class="buttons">
								<input type="hidden" name="run" value={c.id} />
								<Button variant={c.primary ? 'primary' : 'row'}>I got them</Button>
								{#if c.canSayNotCome}<Button variant="quiet" formaction="?/notcome">They haven't come</Button>{/if}
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if data.runner}
		{@const r = data.runner}
		<section class="paper panel">
			<div class="plate band"><h2>What you're carrying</h2></div>
			<ul class="shifts">
				<li><span class="badge">{r.blankWords}</span></li>
				{#each r.signed as s, i (i)}
					<li>
						<span class="badge signed">{s.words}</span>
						<p>{s.line}</p>
					</li>
				{/each}
			</ul>
		</section>

		<section class="paper panel">
			<div class="plate band"><h2>Your runs</h2><span class="label">{r.runs.length} to do</span></div>
			{#if r.runs.length}
				<ul class="shifts">
					{#each r.runs as run (run.id)}
						<li>
							<strong>{run.title}</strong>
							<p>{run.when}{#if run.address} · {run.address} · <a href={`https://maps.google.com/?q=${encodeURIComponent(run.address)}`}>Open in maps</a>{/if}</p>
							{#if run.note}<p class="quiet">{run.note}</p>{/if}
							{#if run.stock.words}<p class="stockline" class:short={run.stock.short}>{run.stock.words}</p>{/if}
							{#if run.line}<p class="attention">{run.line}</p>{/if}
							{#if run.knows}<p class="quiet">You said you will go.</p>{/if}
							<form method="POST" action="?/rundone" class="done">
								<input type="hidden" name="run" value={run.id} />
								<div class="field">
									<label for={`sheets-${run.id}`}>{run.kind === 'delivery' ? 'How many sheets did you drop off?' : 'How many signed sheets did you get?'}</label>
									<input id={`sheets-${run.id}`} type="number" inputmode="numeric" min="0" name="sheets" value={run.kind === 'delivery' ? (run.sheets ?? '') : (run.reported ?? '')} />
									<span class="quiet">A guess is fine.</span>
								</div>
								{#if run.kind === 'pickup'}
									<div class="field">
										<label for={`signatures-${run.id}`}>About how many signatures are on them?</label>
										<input id={`signatures-${run.id}`} type="number" inputmode="numeric" min="0" name="signatures" />
										<span class="quiet">A guess is fine.</span>
									</div>
								{/if}
								<div class="buttons">
									{#if !run.knows}<Button variant="row" formaction="?/going">Got it, I'll go</Button>{/if}
									<Button variant={run.primary ? 'primary' : 'row'}>Done</Button>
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
							<strong>{n.words}</strong>
							<p>{n.when}{#if n.sheets !== null} · {n.sheets} {n.sheets === 1 ? 'sheet' : 'sheets'}{/if}</p>
							<div class="buttons">
								<form method="POST" action="?/takerun">
									<input type="hidden" name="run" value={n.id} />
									<Button variant="row">I'll take it</Button>
								</form>
								{#if js}
									<button type="button" class="key key-row" aria-haspopup="dialog" onclick={(e) => openRecommend(n, e.currentTarget)}>Recommend someone else</button>
								{:else}
									<!-- Without script the same form opens under its key. -->
									<details class="recommend">
										<summary class="key key-row">Recommend someone else</summary>
										{@render recommendForm(n, false)}
									</details>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="pad">Nothing is waiting for a runner right now.</p>
			{/if}
		</section>
		<!-- G18: "Recommend someone else" as a pop-up over the runner's page. -->
		<dialog class="rec" aria-labelledby="rec-title" bind:this={recDialog} onclose={recommendClosed} onclick={(e) => e.target === recDialog && recDialog?.close()}>
			{#if recRun}
				<header class="rec-head">
					<h2 id="rec-title">Recommend someone else</h2>
					<button type="button" class="key key-row" onclick={() => recDialog?.close()}>Close</button>
				</header>
				{@render recommendForm(recRun, true)}
			{/if}
		</dialog>
	{/if}

	{#if data.setupNeeded}
		<section class="paper panel" id="open-spots">
			<div class="plate"><h2>Open spots</h2></div>
			<p class="pad">
				Fill in the Setup form first. Then you can pick a shift here.
				{#if data.setupUrl}<br /><a href={data.setupUrl}>Open the Setup form</a>{/if}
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

{#snippet recommendForm(n: NearRow, inDialog: boolean)}
	<form method="POST" action="?/recommend" class="pop">
		<input type="hidden" name="run" value={n.id} />
		<p><strong>{n.words}</strong> · {n.whenFull}</p>
		<fieldset>
			<legend>Who would you recommend?</legend>
			{#each n.runners as x (x.key)}
				<label class="runner">
					<input type="radio" name="who" value={x.key} required checked={inDialog && recWho === x.key} onchange={() => (recWho = x.key)} />
					<span class="r-name">{x.name}</span>
					{#if x.area}<span class="r-area">{x.area}</span>{/if}
					<span class="r-load">{x.load}</span>
				</label>
			{/each}
			<label class="runner">
				<input type="radio" name="who" value="other" required checked={inDialog && recWho === 'other'} onchange={() => (recWho = 'other')} />
				<span class="r-name">Someone else</span>
				<span class="r-load">Write in who</span>
			</label>
		</fieldset>
		{#if !inDialog || recWho === 'other'}
			<div class="field">
				<label for={`rec-name-${n.id}`}>Their name</label>
				<input id={`rec-name-${n.id}`} name="name" autocomplete="off" placeholder={inDialog ? undefined : 'Only for someone else'} required={inDialog} />
			</div>
		{/if}
		<div class="field">
			<label for={`rec-phone-${n.id}`}>Their phone, if you know it</label>
			<input id={`rec-phone-${n.id}`} name="phone" type="tel" autocomplete="off" />
		</div>
		<div class="field">
			<label for={`rec-note-${n.id}`}>Anything your organizer should know</label>
			<input id={`rec-note-${n.id}`} name="note" autocomplete="off" />
		</div>
		<!-- G21: the page under keeps its one filled key; the pop-up's own is filled. -->
		<div class="buttons"><Button variant={inDialog ? 'primary' : 'row'}>Send to your organizer</Button></div>
		<p class="quiet">Nobody is asked yet. Your organizer decides who to contact.</p>
	</form>
{/snippet}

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
	/* G18: the pop-up. Without script it opens under its key. */
	.pop {
		display: grid;
		gap: var(--space-2);
	}
	.pop fieldset {
		display: grid;
		gap: var(--space-1);
		margin: 0;
		padding: 0;
		border: 0;
	}
	.pop legend {
		padding: 0 0 var(--space-1);
		font-weight: 700;
	}
	.recommend .pop {
		margin-top: var(--space-2);
		padding: var(--space-2);
		border: 1px solid var(--rule);
		border-radius: var(--radius-key);
		background: var(--surface-raised);
	}
	.runner {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-2);
		min-height: 36px;
		padding: var(--space-1) var(--space-2);
		border: 1px solid var(--rule);
		border-radius: var(--radius-key);
		background: var(--surface-raised);
	}
	.r-name {
		font-weight: 700;
	}
	.r-area,
	.r-load {
		color: var(--text-muted);
	}
	.r-load {
		flex-basis: 100%;
		padding-left: calc(var(--space-4) + var(--space-3));
	}
	dialog.rec {
		width: min(36rem, calc(100vw - 2 * var(--space-3)));
		max-height: calc(100vh - 2 * var(--space-4));
		padding: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
	}
	dialog.rec::backdrop {
		background: var(--section-800);
		opacity: 0.5;
	}
	dialog.rec .pop {
		padding: var(--space-3);
	}
	.rec-head {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		background: var(--surface-raised);
		border-bottom: 1px solid var(--border);
	}
	.rec-head h2 {
		flex: 1;
		margin: 0;
	}
	@media (max-width: 40rem) {
		dialog.rec {
			width: 100vw;
			max-width: 100vw;
			height: 100vh;
			max-height: 100vh;
			margin: 0;
			border-radius: 0;
		}
	}
	.badge {
		align-self: flex-start;
		padding: var(--space-1) var(--space-2);
		border: 1px solid var(--rule);
		border-radius: var(--radius-key);
		background: var(--surface-raised);
	}
	/* Signed sheets: a graphite edge. */
	.badge.signed {
		border-left: 4px solid var(--section-800);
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
