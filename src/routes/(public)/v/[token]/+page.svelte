<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import TurnedOff from '../../../../lib/components/TurnedOff.svelte';
	import { bookingStateWord } from '../../../../lib/schedule/personWords';
	import SheetBadge from '../../../../lib/components/SheetBadge.svelte';
	import RecommendPop from '../../../../lib/components/RecommendPop.svelte';
	import ShiftCalendar from '../../../../lib/components/ShiftCalendar.svelte';
	import Marks from '../../../../lib/components/Marks.svelte';
	import PickTray from '../../../../lib/components/PickTray.svelte';
	import DaySheet from '../../../../lib/components/DaySheet.svelte';
	import SheetsStep from '../../../../lib/components/SheetsStep.svelte';
	import { mapsUrl } from '../../../../lib/schedule/maps';
	let { data, form }: PageProps = $props();
	const live = $derived(data.off ? 0 : data.mine.filter((m) => m.state !== 'cancelled').length);
	const stateWord = bookingStateWord;
	const fill = (filled: number, spots: number, state: string) =>
		filled === 1 && state !== 'cancelled' ? "You're the first one here." : `${filled} of ${spots} spots filled here.`;
	const STEP_WORDS = { pick: 'Pick shifts', sheets: 'Sheets', check: 'Check and book' } as const;
	const own = $derived(data.off ? '' : `/v/${data.token}`);
	const calLink = (extra: string) => (data.off ? '' : `${own}?${[data.calQuery, extra].filter(Boolean).join('&')}`);
	// The mockup hides Your shifts while picking or changing a shift: the booking area is the job then.
	const showMine = $derived(!data.off && data.mine.length > 0 && !data.picks.swap && data.picks.shifts.length === 0);
</script>

<svelte:head>
	<title>{data.off ? 'This link is turned off' : 'Your shifts'} | {data.group}</title>
	<meta name="robots" content="noindex" />
	{#if data.screen === 'done' && data.got}<meta http-equiv="refresh" content="0;url={data.icsHref}" />{/if}
</svelte:head>

{#snippet stepBar(at: 'pick' | 'sheets' | 'check', steps: ('pick' | 'sheets' | 'check')[])}
	{@const idx = steps.indexOf(at)}
	<ol class="steps" aria-label="Steps">
		{#each steps as s, k (s)}
			<li class:was={k < idx} class:now={k === idx} aria-current={k === idx ? 'step' : undefined}><span>{k + 1}</span>{STEP_WORDS[s]}</li>
		{/each}
	</ol>
{/snippet}

{#snippet spots(r: { spots: number; open: number })}
	<span class="spots"><Marks booked={r.spots - r.open} pencilled={0} open={r.open} /><span><b>{r.open}</b> of {r.spots} spots open</span></span>
{/snippet}

{#snippet when(top: string, under: string)}
	<div class="t">{top}{#if under}<small>{under}</small>{/if}</div>
{/snippet}

{#snippet where(r: { place: { title: string; note: string; confirm: boolean }; address: string | null }, maps = true)}
	{#if r.place.confirm}
		<span class="tag tbc">{r.place.title}</span><span class="quiet">{r.place.note}</span>
	{:else}
		<strong>{r.place.title}</strong>
		{#if r.place.note || r.address}<span class="quiet">{r.place.note}{#if maps && r.address}{' · '}<a href={mapsUrl(r.address)}>Open in maps</a>{/if}</span>{/if}
	{/if}
{/snippet}

{#if data.off}
	<TurnedOff off={data} />
{:else}
<main class="wrap own" class:roomy={data.screen === 'cal'}>
	{#snippet dayPanel()}
		<section class="paper panel day" aria-label={`Shifts on ${data.selectedWords}`} data-sveltekit-noscroll>
			<div class="plate"><h2>{data.selectedWords}</h2></div>
			{#if data.rows.length}
				<p class="legend"><span><Marks booked={1} pencilled={0} open={0} sm /> taken</span><span><Marks booked={0} pencilled={0} open={1} sm /> open, yours to pick</span></p>
				<ul class="shift-rows">
					{#each data.rows as r (r.key)}
						<li class:full={r.kind === 'full'} class:is-picked={r.kind === 'picked'}>
							{@render when(r.from, r.to ? `to ${r.to}` : '')}
							<div class="what">
								{@render where(r)}
								<div class="acts">
									{#if r.kind === 'open'}
										<Button variant="action" href={r.pickHref}>{data.picks.swap ? 'Pick this one instead' : 'Pick this shift'}</Button>
										{@render spots(r)}
									{:else}
										{@render spots(r)}
										{#if r.kind === 'mine'}<span class="tag ok">You're booked</span><a class="textlink" href={`${data.closeHref}#your-shifts`}>Change or cancel</a>
										{:else if r.kind === 'picked'}<span class="tag picked">✓ Picked</span><a class="textlink" href={r.removeHref} data-sveltekit-noscroll>Never mind, remove this shift</a>
										{:else if r.kind === 'full'}<span class="tag">Full</span>
										{:else}<span class="quiet">You have a shift at this time.</span>{/if}
									{/if}
								</div>
							</div>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="pad quiet">No shifts this day. Pick another day.</p>
			{/if}
		</section>
	{/snippet}

	{#if data.screen === 'done'}
		<!-- Booked (4.3, 4.6, 4.7). -->
		<h1>You're booked, {data.first}</h1>
		{#if data.movedFrom}<p class="notice" role="status">{data.movedFrom}</p>{/if}
		{#if data.note}<p class="attention" role="status">{data.note}</p>{/if}
		<section class="paper panel">
			<div class="plate"><h2>{data.booked.length === 1 ? 'Your new shift' : `Your ${data.booked.length} new shifts`}</h2></div>
			<ul class="shift-rows">
				{#each data.booked as b (b.key)}
					<li>
						{@render when(b.day, `${b.from}${b.to ? ` to ${b.to}` : ''}`)}
						<div class="what">
							<span class="tag sheets" class:hand={b.tag === 'in-hand'} class:way={b.tag === 'on-the-way'}>{b.tagWords}</span>
							{@render where(b)}
						</div>
					</li>
				{/each}
			</ul>
			{#if data.savedSheets}<div class="q"><p class="l">Petition sheets</p><p>{data.savedSheets}</p></div>{/if}
			<div class="q before">
				<p class="l">Before your shift <span class="draft">Draft for Dennis to approve</span></p>
				<ul>
					{#each data.before as line (line)}<li>{line}</li>{/each}
				</ul>
			</div>
			<div class="q ics">
				{#if data.got}
					<p class="notice" role="status">Saved to your calendar, with a reminder the day before.</p>
					<p><a class="textlink" href={data.icsHref}>Download it again</a></p>
				{:else}
					<p><Button variant="primary" href={data.gotHref}>Add {data.booked.length === 1 ? 'it' : 'them'} to my calendar</Button></p>
					<p class="quiet">Your phone or computer reminds you the day before. The calendar entry carries the Before your shift list.</p>
				{/if}
			</div>
			<div class="end"><Button variant={data.got ? 'primary' : 'action'} href={own}>Book another shift</Button></div>
		</section>
	{:else if data.screen === 'sheets'}
		{@render stepBar('sheets', data.steps)}
		<SheetsStep
			action={own}
			shifts={data.picks.shifts}
			swap={data.picks.swap}
			want={data.want}
			needHref={data.needHref}
			haveHref={data.haveHref}
			backHref={data.pickBackHref}
			typed={data.typed}
			error={data.sheetsError}
		/>
	{:else if data.screen === 'check'}
		{@render stepBar('check', data.steps)}
		<h1>Check and book</h1>
		<p class="quiet">Nothing is booked until you press the blue button.</p>
		{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
		<section class="paper panel">
			<div class="plate"><h2>{data.check.length === 1 ? 'Your shift' : `Your ${data.check.length} shifts`}</h2></div>
			<ul class="shift-rows">
				{#each data.check as c (c.key)}
					<li>
						{@render when(c.day, `${c.from}${c.to ? ` to ${c.to}` : ''}`)}
						<div class="what">
							<strong>{c.place.title}</strong>
							{#if !c.place.confirm && c.address}<span class="quiet">{c.address}</span>{/if}
							{#if !data.picks.swap}<div class="acts"><a class="textlink" href={c.removeHref}>Never mind, remove this shift</a></div>{/if}
						</div>
					</li>
				{/each}
			</ul>
			{#if data.swapping}
				<p class="q">This replaces your {data.swapping.day} shift at {data.swapping.where}. That spot opens for someone else.</p>
			{:else}
				<p class="q"><a class="textlink" href={data.addHref}>Add another shift</a></p>
			{/if}
			{#if data.sheetsWords}
				<div class="q">
					<p class="l">Petition sheets</p>
					<p>{data.sheetsWords}</p>
					<p><a class="textlink" href={data.changeSheetsHref}>Change</a></p>
				</div>
			{/if}
			<form method="POST" action="?/book" class="end">
				{#each data.picks.shifts as k (k)}<input type="hidden" name="pick" value={k} />{/each}
				{#if data.picks.sheets?.have}<input type="hidden" name="have" value="1" />{/if}
				{#if data.picks.sheets && !data.picks.sheets.have}
					<input type="hidden" name="n" value={data.picks.sheets.count} />
					<input type="hidden" name="how" value={data.picks.sheets.how} />
				{/if}
				{#if data.picks.swap}<input type="hidden" name="swap" value={data.picks.swap} />{/if}
				<Button variant="primary">{data.check.length === 1 ? 'Book this shift' : `Book these ${data.check.length} shifts`}</Button>
				<a class="textlink" href={data.checkBackHref}>Back</a>
			</form>
		</section>
	{:else}
	<p class="quiet">{data.group}</p>
	<h1>Hi {data.first}</h1>
	{#if data.welcome}<p class="quiet">This is your own page. Bookmark it to come back.</p>{/if}
	{#if data.done}<p class="paper card" role="status">{data.done}</p>{/if}
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if data.report}
		<section class="fu-band" aria-label="How did your shift go">
			<h2>{data.report.question}</h2>
			<p>{data.report.line}</p>
			<p><Button variant={data.reportPrimary ? 'primary' : 'row'} href={`/v/${data.token}/report?booking=${encodeURIComponent(data.report.bookingKey)}`}>Tell us how it went</Button></p>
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


	{#if showMine}
		<section class="paper panel" id="your-shifts">
			<div class="plate band"><h2>Your shifts</h2><span class="label">{live} coming up</span></div>
			<ul class="shift-rows mine">
				{#each data.mine as m (m.bookingKey)}
					<li>
						{@render when(m.day, `${m.from}${m.to ? ` to ${m.to}` : ''}`)}
						<div class="what">
							<span class="state">{stateWord[m.state]}</span>
							{#if m.state !== 'cancelled'}<span class="tag sheets" class:hand={m.tag === 'in-hand'} class:way={m.tag === 'on-the-way'}>{m.tagWords}</span>{/if}
							{@render where({ place: m.place, address: m.shift.toConfirm ? null : m.shift.address })}
							<span class="quiet">{fill(m.shift.filled, m.shift.spots, m.state)}</span>
							{#if data.petitionOn && m.state !== 'cancelled'}<p>Sheets: {m.sheets}</p>{/if}
							{#if m.state !== 'cancelled'}
								<div class="buttons">
									{#if m.canConfirm}
										<form method="POST" action="?/confirm">
											<input type="hidden" name="booking" value={m.bookingKey} />
											<Button variant="row">I'll be there</Button>
										</form>
									{/if}
									{#if m.changeHref}<Button variant="row" href={m.changeHref}>Change to another shift</Button>{/if}
									<Button variant="row" href={`/v/${data.token}/cant?booking=${encodeURIComponent(m.bookingKey)}`}>I can't make it</Button>
									<!-- Kept until a later task: the old sheets page for this booking's answer. -->
									{#if data.petitionOn}<Button variant="row" href={`/v/${data.token}/sheets?booking=${encodeURIComponent(m.bookingKey)}&step=has`}>{m.sheetsAnswered ? 'Change' : 'Do you have sheets for this shift?'}</Button>{/if}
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
						</div>
					</li>
				{/each}
			</ul>
			{#if live}
				{#if data.moreHref}<p class="more"><Button variant="row" href={data.moreHref}>I need more sheets</Button></p>{/if}
				<!-- Requested buddy: a name typed, never picked from a list (Dom, 2026-12-06). -->
				<details class="buddy" open={data.hasBuddyRequest || !!form?.error}>
					<summary>Going with a friend?</summary>
					<form method="POST" action="?/buddy">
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
				</details>
			{/if}
		</section>
	{/if}

	{#if data.setupNeeded}
		<!-- A synced group books no one without the Setup form (D12): the gate stands in for the booking area (4.1). -->
		<section class="paper panel" id="open-spots">
			<div class="plate"><h2>{data.title}</h2></div>
			<p class="pad">
				Fill in the Setup form first. Then you can pick a shift here.
				{#if data.setupUrl}<br /><a href={data.setupUrl}>Open the Setup form</a>{/if}
			</p>
		</section>
	{:else}
		{#each data.buddyAsks as a (a.shiftKey)}
			<section class="paper panel">
				<div class="plate"><h2>{a.first} asked to go out with you</h2></div>
				<div class="pad">
					<p>{a.first} is on {a.words}. {a.open} {a.open === 1 ? 'spot' : 'spots'} left.</p>
					<div class="buttons"><Button variant="row" href={a.href}>Take that spot</Button></div>
				</div>
			</section>
		{/each}
		{#if data.swapping}
			<p class="swap">
				Pick the new shift. Your {data.swapping.day} spot stays yours until you book the new one. <a class="textlink" href={own}>Never mind</a>
			</p>
		{/if}
		<!-- The booking area (4.1): its own solid band, so it reads as a separate job from Your shifts. -->
		<section class="book-area" id="open-spots" aria-label={data.title}>
			<div class="book-h"><h2>{data.title}</h2></div>
			<p>Pick a day you're available on the calendar to see shifts.</p>
			{@render stepBar('pick', data.steps)}
			<div class="two">
				<div class="cal-col" class:auto={!data.picks.day} data-sveltekit-noscroll>
					<ShiftCalendar days={data.days} month={data.month} today={data.today} selected={data.selected} none={data.none} href={(d) => calLink(`day=${d}`)} monthHref={(m) => calLink(`month=${m}`)} />
				</div>
				<div class="side">
					<PickTray tray={data.tray} nextHref={data.nextHref} primary={data.spotsPrimary} />
					{#if data.selected}<div class="day-side">{@render dayPanel()}</div>{/if}
				</div>
			</div>
		</section>
		{#if data.sheetOpen && data.selected}
			<DaySheet label={`Shifts on ${data.selectedWords}`} closeHref={data.closeHref}>
				{#if data.swapping}<p class="swap">Pick the new shift for your {data.swapping.day} spot.</p>{/if}
				{@render dayPanel()}
				<PickTray tray={data.tray} nextHref={data.nextHref} primary={data.spotsPrimary} />
			</DaySheet>
		{/if}
	{/if}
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
	.more {
		margin: 0;
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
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
	.pad {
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
	/* The own link's booking area (spec 4.1 to 4.3), after the mockup's calScreen. A desktop
	   gets the calendar and the day side by side, so the page is wider than the other public pages,
	   and its type a step larger (the mockup's 20px). The steps after it stay a reading width. */
	@media (min-width: 768px) {
		main.wrap.own.roomy {
			max-width: var(--page-max);
		}
		main.wrap.own {
			max-width: 48rem;
		}
	}
	@media (min-width: 1024px) {
		main.wrap.own {
			font-size: calc(var(--fs-body) + 2px);
		}
	}
	h1 + .quiet {
		margin-top: calc(-1 * var(--space-2));
	}
	/* The after-shift band (spec 6, the mockup's fu-band): limonite wash, a limonite rule on the left. */
	.fu-band {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4);
		background: var(--limonite-wash);
		border-left: 6px solid var(--limonite-fill);
		border-radius: var(--radius);
		color: var(--text);
	}
	.fu-band h2,
	.fu-band p {
		margin: 0;
		color: var(--text-strong);
	}
	.steps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		color: var(--text-muted);
	}
	.steps li {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.steps li span {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.75rem;
		height: 1.75rem;
		border-radius: 50%;
		border: 2px solid var(--section-400);
		font-weight: 700;
		font-size: var(--fs-label);
	}
	.steps li.now {
		color: var(--text-strong);
		font-weight: 700;
	}
	.steps li.now span {
		background: var(--accent-fill);
		border-color: var(--accent-fill);
		color: var(--on-fill);
	}
	.steps li.was span {
		border-color: var(--accent-fill);
		color: var(--link-hover);
	}
	.book-area {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		margin-top: var(--space-3);
	}
	.book-h {
		padding: var(--space-2) var(--space-3);
		background: var(--accent-fill);
		border-radius: var(--radius);
	}
	.book-h h2 {
		margin: 0;
		color: var(--on-fill);
	}
	.two {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.side {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		order: -1;
	}
	/* Phone: no day is chosen until one is tapped; the desktop's first day shows plain. */
	@media (max-width: 767px) {
		.cal-col.auto :global(.d.sel .n) {
			background: var(--azurite-wash);
			color: var(--link-hover);
		}
	}
	/* Phone: the day opens over the calendar (DaySheet), not beside it. */
	.day-side {
		display: none;
	}
	@media (min-width: 768px) {
		.two {
			display: grid;
			grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
			gap: var(--space-6);
			align-items: start;
		}
		.side {
			order: 0;
		}
		.day-side {
			display: block;
		}
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		padding: var(--space-2) var(--pad-card) 0;
		color: var(--text-muted);
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
	}
	.shift-rows {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.shift-rows li {
		display: grid;
		grid-template-columns: 4.4em minmax(0, 1fr);
		align-items: start;
		gap: var(--space-1) var(--space-3);
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
	}
	.shift-rows li:first-child {
		border-top: 0;
	}
	@media (min-width: 768px) {
		.shift-rows li {
			grid-template-columns: 7.2em minmax(0, 1fr);
		}
		.shift-rows.mine li {
			grid-template-columns: 9em minmax(0, 1fr);
		}
	}
	.shift-rows li.full {
		opacity: 0.6;
	}
	.shift-rows li.is-picked {
		background: var(--azurite-wash);
	}
	.t {
		font-weight: 700;
		color: var(--text-strong);
		line-height: var(--lh-tight);
	}
	.t small {
		display: block;
		font-weight: 400;
		color: var(--text-muted);
		font-size: var(--fs-label);
	}
	.what {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.what strong {
		color: var(--text-strong);
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}
	.spots {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-2);
		flex-basis: 100%;
		order: -1;
		color: var(--text-muted);
	}
	.spots b {
		color: var(--text-strong);
	}
	.tag {
		display: inline-block;
		align-self: flex-start;
		padding: 0 var(--space-1);
		border: 1px solid var(--section-300);
		border-radius: var(--radius-key);
		background: var(--section-100);
		color: var(--text-strong);
		font-weight: 700;
	}
	.tag.ok {
		color: var(--success);
		background: var(--success-wash);
		border-color: var(--success-fill);
	}
	.tag.picked {
		color: var(--link-hover);
		background: var(--azurite-wash);
		border-color: var(--accent-fill);
	}
	.tag.tbc {
		color: var(--limonite-ink);
		background: var(--limonite-wash);
		border-color: var(--limonite-fill);
	}
	/* A5: a label only. Its own text colour on each wash. */
	.tag.sheets {
		font-size: var(--fs-body);
		min-height: 0;
	}
	.tag.sheets.hand {
		color: var(--success);
		background: var(--success-wash);
		border-color: var(--success-fill);
	}
	.tag.sheets.way {
		color: var(--limonite-ink);
		background: var(--limonite-wash);
		border-color: var(--limonite-fill);
	}
	.state {
		font-weight: 700;
		color: var(--text-strong);
	}
	.swap {
		padding: var(--space-3);
		border-radius: var(--radius);
		background: var(--azurite-wash);
		border-left: 6px solid var(--accent-fill);
		color: var(--text);
	}
	.notice {
		padding: var(--space-3);
		border-radius: var(--radius);
		background: var(--success-wash);
		color: var(--success);
		border-left: 6px solid var(--success-fill);
	}
	.q {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
	}
	.l {
		font-weight: 700;
		color: var(--text-strong);
	}
	.before ul {
		margin: 0;
		padding-left: 1.2em;
		list-style: disc;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.draft {
		display: inline-block;
		margin-left: var(--space-2);
		padding: 0 var(--space-2);
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--limonite-ink);
		background: var(--limonite-wash);
		border: 1px dashed var(--limonite-fill);
		border-radius: var(--radius);
	}
	.end .textlink,
	.acts .textlink {
		align-self: center;
	}
	.end {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
	}
	.buddy summary {
		display: flex;
		align-items: center;
		min-height: var(--control-min);
		cursor: pointer;
		color: var(--link);
		text-decoration: underline;
		width: fit-content;
	}
	.buddy form {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
</style>
