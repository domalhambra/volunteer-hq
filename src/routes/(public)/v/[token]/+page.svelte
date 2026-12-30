<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import TurnedOff from '../../../../lib/components/TurnedOff.svelte';
	import { bookingStateWord } from '../../../../lib/schedule/personWords';
	import SheetBadge from '../../../../lib/components/SheetBadge.svelte';
	import ShiftCalendar from '../../../../lib/components/ShiftCalendar.svelte';
	import PriorityLegend from '../../../../lib/components/PriorityLegend.svelte';
	import PickTray from '../../../../lib/components/PickTray.svelte';
	import DaySheet from '../../../../lib/components/DaySheet.svelte';
	import SwitchBank from '../../../../lib/components/SwitchBank.svelte';
	import SheetsStep from '../../../../lib/components/SheetsStep.svelte';
	import BuddyQuestion from '../../../../lib/components/BuddyQuestion.svelte';
	import { mapsUrl } from '../../../../lib/schedule/maps';
	import { dayGroups } from '../../../../lib/schedule/dayGroups';
	import { OWN_TIME_BUTTON, ownTimeCardLine, ownTimeReturnLine } from '../../../../lib/schedule/moreWords';
	import { CONTACT, reachAction } from '../../../../lib/schedule/contact';
	import CallDennis from '../../../../lib/components/CallDennis.svelte';
	import CollectingHelp from '../../../../lib/components/CollectingHelp.svelte';
	import ContactFooter from '../../../../lib/components/ContactFooter.svelte';
	import { COLLECTING_ID } from '../../../../lib/schedule/collecting';
	let { data, form }: PageProps = $props();
	const contact = $derived(data.contact ?? CONTACT);
	const live = $derived(data.off ? 0 : data.mine.filter((m) => m.state !== 'cancelled').length);
	const stateWord = bookingStateWord;
	const fill = (filled: number, spots: number) => `${filled} of ${spots} volunteers booked here.`;
	const STEP_WORDS = { pick: 'Pick shifts', sheets: 'Sheets', check: 'Finish your booking' } as const;
	const own = $derived(data.off ? '' : `/v/${data.token}`);
	const calLink = (extra: string) => (data.off ? '' : `${own}?${[data.calQuery, extra].filter(Boolean).join('&')}`);
	const runner = $derived(data.off ? null : data.runner);
	const runs = $derived(runner?.shown ? runner : null);
	/** A runner's form posts from the view and day it is on, so a refusal shows there (spec 7). */
	const formRun = $derived(form && 'run' in form ? String(form.run) : null);
	const runAction = (name: string) => `?${runs?.query ?? 'cal=runs'}&/${name}`;
	// The mockup hides Your shifts while picking or changing a shift: the booking area is the job then.
	const showMine = $derived(!data.off && data.mine.length > 0 && !data.picks.swap && data.picks.shifts.length === 0);
	const isSheetsDone = $derived(
		!data.off &&
			!!data.done &&
			(data.done.startsWith('Sheet pickup requested') ||
				data.done.startsWith('Sheet drop-off requested') ||
				data.done.startsWith('Request received for '))
	);
	const coordinator: string = $derived(contact.name || 'the coordinator');
	const hasOtherPrimary = $derived(
		!data.off &&
			((!!data.report && data.reportPrimary) ||
				data.sheetsComing.some((c) => c.primary) ||
				(data.tray.length > 0 && data.spotsPrimary))
	);
	const dayHasOpen = $derived(!data.off && data.rows.some((r) => r.kind === 'open'));
	const suggestPrimary = $derived(!data.off && !hasOtherPrimary && (!data.selected || !dayHasOpen));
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

{#snippet when(top: string, under: string)}
	<div class="t">{top}{#if under}<small>{under}</small>{/if}</div>
{/snippet}

{#snippet where(r: { place: { title: string; note: string; confirm: boolean }; address: string | null }, maps = true)}
	{#if r.place.confirm}
		<span class="tag tbc">{r.place.title}</span><span class="quiet">{r.place.note}</span>
	{:else}
		<strong>{r.place.title}</strong>
		{#if r.place.note || r.address}<span class="quiet">{r.place.note}{#if maps && r.address}{#if r.place.note}{' · '}{/if}<a href={mapsUrl(r.address)}>Open in maps</a>{/if}</span>{/if}
	{/if}
{/snippet}

{#if data.off}
	<TurnedOff off={data} />
{:else}
<main class="wrap own" class:roomy={data.screen === 'cal' && !runs?.finish}>
	{#snippet greetingHead()}
		<div class="page-head">
			<div class="head-title">
				<p class="quiet">{data.group}</p>
				<h1>Hi {data.first}</h1>
			</div>
			<ContactFooter {contact} place="head" />
		</div>
	{/snippet}

	{#snippet priFilter(at: 'side' | 'sheet' | 'empty')}
		{#if data.hasPriority || data.priOnly}
			<form method="GET" action={own} class="pri-filter" id={`pri-filter-${at}`} data-sveltekit-reset="false">
				{#each data.priFields as [k, v], i (`${i}:${k}:${v}`)}<input type="hidden" name={k} value={v} />{/each}
				<label class="choice pri-check" for={`pri-${at}`}>
					<input id={`pri-${at}`} type="checkbox" name="pri" value="1" checked={data.priOnly} onchange={(e) => e.currentTarget.form?.requestSubmit()} />
					<span class="pri-star" aria-hidden="true">★</span>
					<span>Select here to show the campaign's priority shifts</span>
				</label>
				<noscript><Button variant="row">Apply</Button></noscript>
			</form>
		{/if}
	{/snippet}

	{#snippet placeBlock(p: ReturnType<typeof dayGroups<(typeof data.rows)[number]>>[number]['places'][number], isPriorityGroup: boolean, at: 'side' | 'sheet')}
		{@const head = p.rows[0]}
		{@const keys = p.rows.filter((r) => !(r.kind === 'open' && r.lastHour))}
		{@const late = p.rows.filter((r) => r.kind === 'open' && r.lastHour)}
		{@const pickedRows = p.rows.filter((r) => r.kind === 'picked')}
		{@const mineRows = p.rows.filter((r) => r.kind === 'mine')}
		{@const clashRows = p.rows.filter((r) => r.kind === 'clash')}
		<li class="place-block" class:is-priority={isPriorityGroup}>
			<div class="place-head">
				{#if head.place.confirm}
					<span class="tag tbc">{head.place.title}</span>
					{#if head.place.note}<span class="quiet">{head.place.note}</span>{/if}
				{:else}
					<strong>{head.place.title}</strong>
					{#if head.place.note || head.address}
						<span class="quiet">{head.place.note}{#if head.address}{#if head.place.note}{' · '}{/if}<a href={mapsUrl(head.address)}>Open in maps</a>{/if}</span>
					{/if}
				{/if}
			</div>
			{#if keys.length}
				<ul class="time-grid">
					{#each keys as r (r.key)}
						{@const rowId = `${at === 'side' ? 'pick-' : 'sheet-pick-'}${r.key}`}
						{@const pickHref = at === 'sheet' && !data.picks.swap ? r.pickHref.replace(/#.*$/, `#sheet-pick-${encodeURIComponent(r.key)}`) : r.pickHref}
						<li id={rowId} tabindex="-1" class="time-item" class:is-picked={r.kind === 'picked'} class:is-mine={r.kind === 'mine'} class:is-full={r.kind === 'full'} class:is-clash={r.kind === 'clash'} class:is-priority={r.priority}>
							{#if r.kind === 'open'}
								<a class="key key-action time-key" href={pickHref}>
									<span class="time-main"><span class="sr">{`${data.picks.swap ? 'Pick this one instead' : 'Pick this shift'}: ${r.place.title}, `}</span>{#if r.priority}<span class="time-star" aria-hidden="true">★</span>{' '}{/if}{r.time}{#if r.priority}<span class="sr">{', priority shift'}</span>{/if}</span>
									<span class="time-sub">{r.open} open<span class="sr">{` of ${r.spots} shifts`}</span></span>
								</a>
							{:else if r.kind === 'picked'}
								<a class="key time-key is-picked" href={r.removeHref} data-sveltekit-reset="false">
									<span class="time-main"><span class="sr">{`Picked: ${r.place.title}, `}</span>{#if r.priority}<span class="time-star" aria-hidden="true">★</span>{' '}{/if}{r.time}{#if r.priority}<span class="sr">{', priority shift'}</span>{/if}</span>
									<span class="time-sub">✓ Picked</span>
								</a>
							{:else if r.kind === 'mine'}
								<div class="time-key is-mine">
									<span class="time-main">{r.time}</span>
									<span class="time-sub">✓ Booked</span>
								</div>
							{:else if r.kind === 'full'}
								<div class="time-key is-full">
									<span class="time-main">{r.time}</span>
									<span class="time-sub">Full</span>
								</div>
							{:else}
								<div class="time-key is-clash">
									<span class="time-main">{#if r.priority}<span class="time-star" aria-hidden="true">★</span>{' '}{/if}{r.time}{#if r.priority}<span class="sr">{', priority shift'}</span>{/if}</span>
									<span class="time-sub">Not free</span>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			{#each pickedRows as r (r.key)}
				<p class="place-note"><a class="textlink" href={r.removeHref} data-sveltekit-reset="false">Never mind, remove this shift</a></p>
			{/each}
			{#each mineRows as r (r.key)}
				<p class="place-note">You're booked {r.time}. <a class="textlink" href={`${data.closeHref}#your-shifts`}>Change or cancel</a></p>
			{/each}
			{#if clashRows.length}<p class="place-note quiet">Not free: you have a shift at that time.</p>{/if}
			{#if late.length}
				<ul class="last-hour-list">
					{#each late as r (r.key)}
						{@const rowId = `${at === 'side' ? 'pick-' : 'sheet-pick-'}${r.key}`}
						{@const pickHref = at === 'sheet' && !data.picks.swap ? r.pickHref.replace(/#.*$/, `#sheet-pick-${encodeURIComponent(r.key)}`) : r.pickHref}
						<li id={rowId} tabindex="-1">
							<!-- B2 and C1, mockup 1B (2026-12-12): a shift starting within the hour shows two numbered ways to book, to everyone. -->
							<div class="two-ways">
								<p class="head">{r.time}. {r.lastHour}: two ways to book</p>
								<div class="path">
									<span class="n" aria-hidden="true">1</span>
									<div class="body">
										<h3>I already have petition sheets</h3>
										<div class="acts"><Button variant="action" href={pickHref}>{data.picks.swap ? 'Pick this one instead' : 'Pick this shift'}</Button></div>
									</div>
								</div>
								<div class="path">
									<span class="n" aria-hidden="true">2</span>
									<div class="body">
										<h3>I need petition sheets</h3>
										<p>There isn't time to get sheets to you online. {reachAction(contact)} to book this shift.</p>
										<CallDennis {contact} />
									</div>
								</div>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</li>
	{/snippet}

	{#snippet suggestBlock(opts: { heading?: string; headingId?: string; lead?: string; empty?: boolean; href: string; primary: boolean })}
		<div class="suggest-box" class:suggest-empty={opts.empty}>
			{#if opts.heading}<h3 class="suggest-head" id={opts.headingId}>{opts.heading}</h3>{/if}
			{#if opts.lead}<p class="suggest-lead">{opts.lead}</p>{/if}
			<p class="suggest-copy">Suggest a place and time. {coordinator} will look at it and get back to you.</p>
			<div class="suggest-act">
				<Button variant={opts.primary ? 'primary' : 'action'} href={opts.href}>Suggest a place and time</Button>
			</div>
		</div>
	{/snippet}

	{#snippet dayPanel(at: 'side' | 'sheet')}
		<!-- Rendered beside the calendar on desktop and in the phone's sheet, so each copy carries its own id prefix (P-3, D2b+D3). -->
		{@const showPriFilter = data.hasPriority || data.priOnly}
		{@const showPriLegend = data.priOnly}
		{@const hasPickableKey = data.rows.some((r) => r.kind === 'open' && !r.lastHour)}
		{@const suggestDayHref = `/v/${data.token}/suggest${data.selected ? `?date=${encodeURIComponent(data.selected)}` : ''}`}
		<section class="paper panel day" aria-label={`Shifts on ${data.selectedWords}`}>
			{#if showPriFilter || showPriLegend}
				<div class="day-pri">
					{#if showPriFilter}{@render priFilter(at)}{/if}
					{#if showPriLegend}<div class="pri-legend"><PriorityLegend /></div>{/if}
				</div>
			{/if}
			<div class="plate day-date">
				<h2>{data.selectedWords}</h2>
				{#if hasPickableKey}<span class="quiet">{data.picks.swap ? 'Press a time to pick it instead.' : 'Press a time to pick it.'}</span>{/if}
			</div>
			{#if data.rows.length}
				<!-- Grouped by place: priority places first, then the rest (Dom, 2026-12-30). -->
				{#each dayGroups(data.rows) as g (g.kind)}
					<h3 class="group-head" class:pri={g.kind === 'priority'}><span>{g.head}</span>{' '}<span class="count">{g.count}</span></h3>
					<ul class="place-list">
						{#each g.places as p (p.id)}{@render placeBlock(p, g.kind === 'priority', at)}{/each}
					</ul>
				{/each}
				{@render suggestBlock({ heading: 'None of these work?', href: suggestDayHref, primary: suggestPrimary })}
			{:else}
				{@render suggestBlock({
					lead: data.filtering
						? 'No shifts this day match the filters. Pick a different day or change a filter.'
						: 'No shifts this day. Pick a different day.',
					empty: true,
					href: suggestDayHref,
					primary: suggestPrimary
				})}
			{/if}
		</section>
	{/snippet}


	{#snippet calSwitch()}
		<!-- Spec 7: a runner's two calendars. A plain volunteer never sees the switch, runs, counts or addresses. -->
		{#if runner}
			<nav class="calswitch" aria-label="Which calendar">
				<a class="key" href={own} aria-current={runs ? undefined : 'page'}>Volunteer shifts</a>
				<a class="key" href={`${own}?cal=runs`} aria-current={runs ? 'page' : undefined}
					>Sheet runs <span class="count">{runner.count.mine} yours{#if runner.count.asked !== null}, {runner.count.asked} asked{/if}</span></a
				>
			</nav>
		{/if}
	{/snippet}

	{#snippet runItem(r: NonNullable<typeof runs>['runs'][number], at: string, due = false)}
			<li id={`${at}-run-${r.id}`}>
				<div class="t"><span class="tag" class:drop={r.kind === 'delivery'} class:pick={r.kind === 'pickup'}>{r.tag}</span>{#if due}<small>{r.due}</small>{/if}</div>
				<div class="what">
					<strong>{r.what}</strong>
					{#if r.when}<span>{r.when}</span>{/if}
					{#if r.address}<span class="quiet">{r.address}{' · '}<a href={mapsUrl(r.address)}>Open in maps</a></span>{/if}
					{#if r.note}<span class="quiet">{r.note}</span>{/if}
					{#if r.giver}<span class="quiet">{r.giver}</span>{/if}
					{#if r.line}<p class="attention">{r.line}</p>{/if}
					{#if r.stock}<p class="stockline" class:short={r.stock.short}>{r.stock.words}</p>{/if}
					{#if r.phone}
						<div class="acts">
							<a class="key key-action" href={`tel:${r.phone.tel}`}>Call {r.first}</a>
							<a class="key key-action" href={`sms:${r.phone.tel}`}>Text {r.first}</a>
							<span class="quiet">{r.phone.words}</span>
						</div>
					{/if}
					{#if r.editing}
						<form method="POST" action={runAction('whenwhere')} class="agree">
							<input type="hidden" name="run" value={r.id} />
							<label for={`${at}-when-${r.id}`}>When and where <span class="quiet">(you can skip this)</span></label>
							<div class="acts">
								<input id={`${at}-when-${r.id}`} name="when" type="text" maxlength="200" placeholder="Sat 9 am, Brookland Metro" value={r.whenWhere ?? ''} />
								<Button variant="row">Save</Button>
							</div>
							{#if form?.error && formRun === r.id}<p class="attention" role="alert">{form.error}</p>{/if}
						</form>
					{:else}
						<p class="agreed"><b>When and where:</b> {r.whenWhere} <a class="textlink" href={r.changeHref} data-sveltekit-reset="false">Change</a></p>
					{/if}
					<div class="acts">
						<Button variant="row" href={r.doneHref}>{r.kind === 'delivery' ? 'Done: I dropped them off' : 'Done: I have them'}</Button>
						<form method="POST" action={runAction('cantdo')}>
							<input type="hidden" name="run" value={r.id} />
							<Button variant="row">I can't do it</Button>
						</form>
					</div>
				</div>
			</li>
	{/snippet}

	{#snippet askedItem(a: NonNullable<typeof runs>['asked'][number], due = false)}
			<li>
				<div class="t"><span class="tag" class:drop={a.tag === 'Drop off'} class:pick={a.tag === 'Pick up'}>{a.tag}</span>{#if due}<small>{a.due}</small>{/if}</div>
				<div class="what">
					<span class="tag asked">{a.askedBy}</span>
					<strong>{a.what}</strong>
					{#if a.when}<span>{a.when}</span>{/if}
					{#if a.where}<span class="quiet">{a.where}</span>{/if}
					<form method="POST" action={runAction('takerun')} class="acts">
						<input type="hidden" name="run" value={a.id} />
						<Button variant="action">I'll call them</Button>
					</form>
				</div>
			</li>
	{/snippet}

	{#snippet runDay(at: 'side' | 'sheet')}
		<!-- Rendered twice (beside the calendar, and in the phone's sheet), so each copy's ids carry where it is. -->
		{#if runs}
			<section class="paper panel day" aria-label={`Runs on ${runs.selectedWords}`} data-sveltekit-reset="false">
				<div class="plate"><h2>{runs.selectedWords}</h2></div>
				{#if runs.runs.length || runs.asked.length}
					<ul class="shift-rows runs">
						{#each runs.runs as r (r.id)}{@render runItem(r, at)}{/each}
						{#each runs.asked as a (a.id)}{@render askedItem(a)}{/each}
					</ul>
				{:else}
					<p class="pad quiet">No runs for you this day.</p>
				{/if}
			</section>
		{/if}
	{/snippet}

	{#if data.screen === 'done'}
		<!-- Booked (4.3, 4.6, 4.7). B13 (2026-12-12): when nothing new was booked, only a shift already theirs, it says only that. -->
		{#if data.alreadyBooked}
			<h1>{data.alreadyBooked.replace(/\.$/, '')}</h1>
		{:else}
			<h1>You're booked, {data.first}</h1>
		{/if}
		{#if data.movedFrom}<p class="notice" role="status">{data.movedFrom}</p>{/if}
		{#if data.note}<p class="attention" role="status">{data.note}</p>{/if}
		<section class="paper panel">
			<div class="plate"><h2>{data.alreadyBooked ? (data.booked.length === 1 ? 'Your shift' : 'Your shifts') : data.booked.length === 1 ? 'Your new shift' : `Your ${data.booked.length} new shifts`}</h2></div>
			<ul class="shift-rows">
				{#each data.booked as b (b.key)}
					<li>
						{@render when(b.day, `${b.from}${b.to ? ` to ${b.to}` : ''}`)}
						<div class="what">
							<span class="tag sheets" class:hand={b.tag === 'in-hand'} class:way={b.tag === 'on-the-way'} class:set={b.tag === 'scheduled'}>{b.tagWords}</span>
							{@render where(b)}
						</div>
					</li>
				{/each}
			</ul>
			{#if data.savedSheets}<div class="q"><p class="l">Petition sheets</p><p>{data.savedSheets}</p></div>{/if}
			<div class="q ics">
				{#if data.got}
					<p class="notice" role="status">Calendar invite file downloaded. Open the file to add your {data.booked.length === 1 ? 'shift' : 'shifts'} to Apple Calendar or Outlook, with a day-before reminder.</p>
					<p><a class="textlink" href={data.icsHref}>Download the invite file again</a></p>
				{:else}
					<div class="acts">
						{#each data.booked as b, i (b.key)}
							<Button variant={i === 0 ? 'primary' : 'action'} href={b.googleHref} target="_blank">{data.booked.length === 1 ? 'Add to Google Calendar' : `Add ${b.shortDay} to Google Calendar`}</Button>
						{/each}
						<Button variant="action" href={data.gotHref}>Add to Apple or Outlook (downloads invite file)</Button>
					</div>
					<p class="quiet">Google Calendar opens in a new tab. Apple or Outlook downloads a calendar invite file you can open to save your {data.booked.length === 1 ? 'shift' : 'shifts'} with a day-before reminder.</p>
				{/if}
			</div>
			<div class="q"><p class="quiet">Our emails come from a JainForDC.com address. Watch for your confirmation and day-before reminder there, and check your spam folder if you don't see them.</p></div>
			<!-- B11 and B12 (mockup 3 right, 2026-12-12): the bold line, then the key, which opens the calendar, not the page's top. -->
			<div class="end done-end">
				<p class="done-line">You are done booking this shift. If you wish, you can book an additional shift.</p>
				<Button variant={data.got ? 'primary' : 'action'} href={`${own}#open-spots`}>Book your next shift</Button>
			</div>
		</section>
		{#if data.petitionOn}<CollectingHelp {contact} />{/if}
	{:else if data.screen === 'sheets'}
		{@render stepBar('sheets', data.steps)}
		<SheetsStep
			action={own}
			shifts={data.picks.shifts}
			swap={data.picks.swap}
			replaces={data.swapping}
			want={data.want}
			heldSheets={data.heldSheets}
			buddy={data.buddy}
			backHref={data.pickBackHref}
			typed={data.typed}
			addressOnFile={data.addressOnFile}
			error={data.sheetsError}
			countError={data.countError}
			lastHour={data.lastHour}
			{contact}
		/>
	{:else if data.screen === 'check'}
		{@render stepBar('check', data.steps)}
		<h1>Finish your booking</h1>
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
				<p class="q">This replaces your {data.swapping.day} shift at {data.swapping.where}. Your old shift opens for someone else.</p>
			{/if}
			{#if data.sheetsWords}
				<div class="q">
					<p class="l">Petition sheets</p>
					<p>{data.sheetsWords}</p>
					<p><a class="textlink" href={data.changeSheetsHref}>Change</a></p>
				</div>
			{/if}
			<form method="POST" action="?/book">
				{#each data.picks.shifts as k (k)}<input type="hidden" name="pick" value={k} />{/each}
				{#if data.picks.sheets?.have}<input type="hidden" name="have" value="1" />{/if}
				{#if data.picks.sheets && !data.picks.sheets.have}
					<input type="hidden" name="n" value={data.picks.sheets.count} />
					<input type="hidden" name="how" value={data.picks.sheets.how} />
					<!-- The drop-off details ride in this POST body only, never a link (dropOffNote.ts). -->
					{#if data.dropOffTo}<input type="hidden" name="deliverTo" value={data.dropOffTo} />{/if}
					{#if data.dropOffNote}<input type="hidden" name="instructions" value={data.dropOffNote} />{/if}
				{/if}
				{#if data.picks.swap}<input type="hidden" name="swap" value={data.picks.swap} />{/if}
				{#if data.buddy.askedOnSheets}
					<!-- Asked on the Sheets step (S2-9): the same answer, not a second question. -->
					{#if data.buddy.answer}<input type="hidden" name="buddy" value={data.buddy.answer} />{/if}
					{#if data.buddy.words}
						<div class="q">
							<p class="l">Buddy</p>
							<p>{data.buddy.words}</p>
							<p><a class="textlink" href={data.changeSheetsHref}>Change</a></p>
						</div>
					{/if}
				{:else}
					<BuddyQuestion answer={data.buddy?.answer ?? null} />
				{/if}
				<div class="end">
					<Button variant="primary">{data.check.length === 1 ? 'Book this shift' : `Book these ${data.check.length} shifts`}</Button>
					<a class="textlink" href={data.checkBackHref}>Back</a>
				</div>
			</form>
		</section>
	{:else if runs?.finish}
		<!-- Done on a run (spec 7, the mockup's run report): the count, then Save. -->
		{@const f = runs.finish}
		<a class="textlink" href={f.backHref}>Back</a>
		<h1>{f.title}</h1>
		<section class="paper panel">
			<form method="POST" action={runAction('rundone')}>
				<input type="hidden" name="run" value={f.id} />
				<div class="q first">
					<label class="l" for="run-count">{f.question}</label>
					<input id="run-count" name="sheets" type="number" inputmode="numeric" min="0" value={f.value} />
					<p class="quiet">{f.hint}</p>
					{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
				</div>
				<div class="end">
					<Button variant="primary">Save</Button>
					<a class="textlink" href={f.backHref}>Back</a>
				</div>
			</form>
		</section>
	{:else if runs}
		<!-- Sheet runs (spec 7, the mockup's "Own link, runner"). -->
		{@render greetingHead()}
		{@render calSwitch()}
		{#if data.done}<p class="notice" role="status">{data.done}</p>{/if}
		{#if form?.error && !formRun}<p class="attention" role="alert">{form.error}</p>{/if}
		<section class="paper panel carry-panel">
			<div class="plate"><h2>What you're carrying</h2></div>
			<form method="POST" action={runAction('carry')} class="q first">
				<p class="l">How many sheets do you have with you right now?</p>
				<div class="carryrow">
					<div class="field">
						<label for="carry-blank">Blank sheets</label>
						<input id="carry-blank" name="blank" type="number" inputmode="numeric" min="0" value={runs.carry.blank ?? ''} />
					</div>
					<div class="field">
						<label for="carry-signed">Signed sheets</label>
						<input id="carry-signed" name="signed" type="number" inputmode="numeric" min="0" value={runs.carry.signed} />
					</div>
					<Button variant="row">Update</Button>
				</div>
				<p class="quiet">These change by themselves when you finish a run. Fix them here any time they're off.</p>
				{#if runs.keeper}<p class="carry-note">{runs.keeper}</p>{/if}
			</form>
			{#if (runs.carry.blank ?? 0) > 0 && data.mine.some((m) => m.state !== 'cancelled')}
				<!-- C3, kept (spec 4.1): sheets for the runner's own shift come from their stock. -->
				{#each data.mine.filter((m) => m.state !== 'cancelled') as m (m.bookingKey)}
					<form method="POST" action={runAction('fromstock')} class="q stock">
						<input type="hidden" name="booking" value={m.bookingKey} />
						<div class="field">
							<label for={`stock-${m.bookingKey}`}>Sheets from your stock for your {m.day} shift</label>
							<input id={`stock-${m.bookingKey}`} type="number" inputmode="numeric" min="1" name="sheets" required />
							<span class="quiet">A guess is fine.</span>
						</div>
						<div><Button variant="row">Use sheets from my stock</Button></div>
					</form>
				{/each}
			{/if}
		</section>
		{#if runs.off.length}
			<section class="paper panel">
				<div class="plate"><h2>Runs called off</h2></div>
				<ul class="shifts">
					{#each runs.off as o (o.id)}
						<li>
							<strong>{o.title}</strong>
							<p>{o.when}</p>
							<p class="attention">{o.line}</p>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
		{#if runs.still.runs.length || runs.still.asked.length}
			<!-- Review I1, M1: runs with no day on the calendar shown (an earlier month, or asked and past their day). Same rows and keys as a day. -->
			<section class="paper panel" aria-label="Still to do">
				<div class="plate"><h2>Still to do</h2></div>
				<ul class="shift-rows runs">
					{#each runs.still.runs as r (r.id)}{@render runItem(r, 'still', true)}{/each}
					{#each runs.still.asked as a (a.id)}{@render askedItem(a, true)}{/each}
				</ul>
			</section>
		{/if}
		<section class="book-area" aria-label="Your sheet runs">
			<div class="book-h run-h"><h2>Your sheet runs</h2></div>
			<p>Your organizer gives you each run. Pick a day to see yours.{#if runs.pool}{' '}Days marked Asked have runs any runner can take: one tap, I'll call them.{/if}</p>
			<div class="two">
				<div class="cal-col" class:auto={!runs.sheetOpen} data-sveltekit-reset="false">
					<ShiftCalendar kind="runs" days={runs.days} month={runs.month} today={data.today} selected={runs.selected} none={runs.none} href={(d) => runs.dayLinks[d] ?? ''} monthHref={(m) => runs.monthLinks[m] ?? ''} />
				</div>
				<div class="side">
					{#if runs.selected}<div class="day-side">{@render runDay('side')}</div>{/if}
				</div>
			</div>
		</section>
		{#if runs.sheetOpen && runs.selected}
			<DaySheet label={`Runs on ${runs.selectedWords}`} closeHref={runs.closeHref}>
				<!-- The sentence from the last action shows in the sheet too: the page's own copy is under the dim. -->
				{#if data.done}<p class="notice" role="status">{data.done}</p>{/if}
				{@render runDay('sheet')}
			</DaySheet>
		{/if}
	{:else}
	{@render greetingHead()}
	{#if data.welcome}<p class="quiet">This is your Volunteer Scheduling Page. Bookmark it to come back.</p>{/if}
	<!-- With a day open, the link goes to the page without it, so the phone's day sheet does not cover the instructions. -->
	{#if data.petitionOn}<CollectingHelp place="line" href={`${data.sheetOpen ? data.closeHref : ''}#${COLLECTING_ID}`} />{/if}
	{#each data.droppedNotices ?? [] as n (n.id)}
		<div class="attention dropped" role="status">
			<p>{n.words}</p>
			<form method="POST" action="?/dismissnotice">
				<input type="hidden" name="write" value={n.id} />
				<Button variant="quiet">Got it</Button>
			</form>
		</div>
	{/each}
	{#if data.done}<p class={isSheetsDone ? 'notice-sheets' : 'paper card'} role="status">{data.done}</p>{/if}
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if data.report}
		{@const reportHref = `/v/${data.token}/report?booking=${encodeURIComponent(data.report.bookingKey)}`}
		{#if data.petitionOn}
			<!-- C3, mockup 5B (2026-12-12): the heading is the job; the ended shift in a small card; the key; then why. -->
			<section class="fu-band" aria-label="Return your signed sheets">
				<h2>{data.report.question}</h2>
				<p class="shift-chip"><b>{data.report.where}</b><span>{data.report.when}</span></p>
				<p><Button variant={data.reportPrimary ? 'primary' : 'row'} href={reportHref}>Return sheets</Button></p>
				<p>{data.report.line}</p>
			</section>
		{:else}
			<section class="fu-band" aria-label="Shift report">
				<h2>{data.report.question}</h2>
				<p>{data.report.line}</p>
				<p><Button variant={data.reportPrimary ? 'primary' : 'row'} href={reportHref}>Send shift report</Button></p>
			</section>
		{/if}
	{/if}

	{@render calSwitch()}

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


	{#snippet ownTimeBand(headingId: string)}
		<section class="paper panel own-time-band" aria-labelledby={headingId}>
			<div class="suggest-box">
				<h2 id={headingId} class="suggest-head">Want to collect on your own time?</h2>
				<p class="suggest-copy">Get sheets now. No shift or set hours needed.</p>
				<div class="own-time-act"><Button variant="action" href={data.ownTimeHref!}>{OWN_TIME_BUTTON}</Button></div>
			</div>
		</section>
	{/snippet}

	{#if data.ownTimeRequests.length > 0}
		<section class="paper panel" id="own-time-sheets" aria-labelledby="h-own-time">
			<div class="plate band"><h2 id="h-own-time">Your own-time sheets</h2><span class="label">{data.ownTimeRequests.length} {data.ownTimeRequests.length === 1 ? 'request' : 'requests'}</span></div>
			<ul class="shift-rows mine">
				{#each data.ownTimeRequests as r (r.id)}
					<li>
						<div class="t"><span class="tag sheets" class:hand={r.delivered} class:way={!r.delivered}>No shift</span></div>
						<div class="what">
							<p class="sheets-line">{ownTimeCardLine(r.count, r.how, r.delivered)}</p>
							<p class="quiet">{ownTimeReturnLine(r.returnHow, r.returnWhere, r.backBy)}</p>
							{#if r.canCancel}
								<div class="buttons">
									<form method="POST" action="?/cancelrequest">
										<input type="hidden" name="ask" value={r.id} />
										<Button variant="row">I don't need these anymore</Button>
									</form>
								</div>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if showMine}
		<section class="paper panel" id="your-shifts">
			<div class="plate band"><h2>Your shifts</h2><span class="label">{live} coming up</span></div>
			<ul class="shift-rows mine">
				{#each data.mine as m (m.bookingKey)}
					<li id={`shift-${encodeURIComponent(m.bookingKey)}`}>
						{@render when(m.day, `${m.from}${m.to ? ` to ${m.to}` : ''}`)}
						<div class="what">
							<!-- A booked card shows only its sheets tag, which already says Booked (mockup); other states keep their word. -->
							{#if m.state !== 'booked'}<span class="state">{stateWord[m.state]}</span>{/if}
							{#if m.state !== 'cancelled'}<span class="tag sheets" class:hand={m.tag === 'in-hand'} class:way={m.tag === 'on-the-way'} class:set={m.tag === 'scheduled'}>{m.tagWords}</span>{/if}
							{@render where({ place: m.place, address: m.shift.toConfirm ? null : m.shift.address })}
							<span class="quiet">{fill(m.shift.filled, m.shift.spots)}</span>
							<!-- B7 (2026-12-12): the sheets line speaks to the volunteer. -->
							{#if data.petitionOn && m.state !== 'cancelled'}<p class="sheets-line">{m.sheets}</p>{/if}
							{#if m.state !== 'cancelled'}
								<div class="buttons">
									{#if m.canConfirm}
										<form method="POST" action="?/confirm">
											<input type="hidden" name="booking" value={m.bookingKey} />
											<Button variant="row">I'll be there</Button>
										</form>
									{/if}
									{#if m.changeHref}<Button variant="row" href={m.changeHref}>Change to a different shift</Button>{/if}
									{#if m.canCancel}<Button variant="row" href={`/v/${data.token}/cant?booking=${encodeURIComponent(m.bookingKey)}`}>I can't make it</Button>{/if}
									<!-- The sheets button follows the booking's answer: have opens the count and the way; no answer opens the two choices.
									     A need answer has none (B9, 2026-12-12): Lea or Dennis put 0 sheets in the workbook if needs change. -->
									{#if data.petitionOn}
										{@const sheetsQs = `booking=${encodeURIComponent(m.bookingKey)}`}
										{#if m.sheetsAnswer === 'have'}
											<Button variant="row" href={`/v/${data.token}/sheets?${sheetsQs}&want=need`}>I actually need sheets</Button>
										{:else if m.sheetsAnswer === null}
											<Button variant="row" href={`/v/${data.token}/sheets?${sheetsQs}`}>Do you have sheets for this shift?</Button>
										{/if}
									{/if}
								</div>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

		{#if data.swapping}
			<p class="swap">
				Pick the new shift. Your {data.swapping.day} shift stays yours until you book the new one. <a class="textlink" href={own}>Never mind</a>
			</p>
		{/if}
		<!-- The booking area (4.1): its own solid band, so it reads as a separate job from Your shifts. -->
		<section class="book-area" id="open-spots" aria-label={data.title}>
			<div class="book-h"><h2>{data.title}</h2></div>
			<!-- Filters at the top, in the order time, ward (P-1). Links read on the server, so they work without script. -->
			<div class="filters" data-sveltekit-reset="false">
				<div class="filter"><span class="label">Time of day</span><SwitchBank label="Time of day" items={data.filters.tod} /></div>
				{#if data.filters.ward.length > 1 || !data.filters.ward[0]?.current}
					<div class="filter"><span class="label">Ward</span><SwitchBank label="Ward" items={data.filters.ward} /></div>
				{/if}
			</div>
			{#if data.filteredOut}<p class="quiet" role="status">No open shifts match these filters. Change a filter to see more.</p>{/if}
			{#if data.emptyWardNote}<p class="quiet" role="status">{data.emptyWardNote}</p>{/if}
			{#if !data.selected && data.priOnly}{@render priFilter('empty')}{/if}
			<p>Pick a day you're available on the calendar to see shifts.</p>
			{@render stepBar('pick', data.steps)}
			<div class="two">
				<div class="left-col">
					<div class="cal-col" data-sveltekit-reset="false">
						<ShiftCalendar days={data.days} month={data.month} today={data.today} selected={data.selected} none={data.none} href={(d) => calLink(`day=${d}`)} monthHref={(m) => calLink(`month=${m}`)} />
					</div>
					{#if data.ownTimeHref}<div class="own-time-side">{@render ownTimeBand('own-time-side-h')}</div>{/if}
				</div>
				<!-- Under an open day sheet on a phone the sheet holds the tray, so this copy is hidden, from screen readers too (final review M7). -->
				<div class="side" class:under-sheet={data.sheetOpen && !!data.selected}>
					<PickTray tray={data.tray} nextHref={data.nextHref} primary={data.spotsPrimary} />
					{#if data.selected}
						<div class="day-side">{@render dayPanel('side')}</div>
					{:else}
						<section class="paper panel suggest-none" aria-labelledby="suggest-none-h">
							{@render suggestBlock({
								heading: data.filteredOut
									? 'No open shifts match these filters'
									: data.none
										? 'No open shifts right now'
										: 'No open shifts this month',
								headingId: 'suggest-none-h',
								empty: true,
								href: `/v/${data.token}/suggest`,
								primary: suggestPrimary
							})}
						</section>
					{/if}
				</div>
			</div>
			<!-- Phone: the first open day's shifts show under the calendar from the start (Dom, 2026-12-17). It reuses the sheet's copy, which is never on the page at the same time. -->
			{#if data.selected && !data.sheetOpen}
				<div class="day-phone">{@render dayPanel('sheet')}</div>
			{/if}
			{#if data.ownTimeHref && (!data.sheetOpen || !data.selected)}
				<div class="own-time-phone">{@render ownTimeBand('own-time-phone-h')}</div>
			{/if}
		</section>
		{#if data.sheetOpen && data.selected}
			<DaySheet label={`Shifts on ${data.selectedWords}`} closeHref={data.closeHref}>
				{#if data.swapping}<p class="swap">Pick the new shift to replace your {data.swapping.day} shift.</p>{/if}
				{@render dayPanel('sheet')}
				{#if data.ownTimeHref}<div class="own-time-sheet">{@render ownTimeBand('own-time-sheet-h')}</div>{/if}
				<PickTray tray={data.tray} nextHref={data.nextHref} primary={data.spotsPrimary} pinned />
			</DaySheet>
		{/if}

	<!-- My usual days (2026-12-08): seen and changed at any time; People H and I in a synced group. -->
	<section class="paper panel" id="usual-days" aria-labelledby="h-usual">
		<div class="plate band"><h2 id="h-usual">My usual days</h2></div>
		<form method="POST" action="?/usualdays" class="usual">
			{#if data.usual.days.length || data.usual.times.length}
				<p class="sr">{data.usual.words}</p>
				<div class="chips" aria-hidden="true">
					{#each data.usual.days as d (d)}<span class="tag usual-chip">{d}</span>{/each}
					{#each data.usual.times as t (t)}<span class="tag usual-chip">{t}</span>{/each}
				</div>
			{:else}
				<p>{data.usual.words}</p>
			{/if}
			<fieldset>
				<legend>Days</legend>
				<div class="chips">
					{#each data.usual.dayTokens as d (d)}
						<label class="choice chip"><input type="checkbox" name="day" value={d} checked={data.usual.days.includes(d)} />{d}</label>
					{/each}
				</div>
			</fieldset>
			<fieldset>
				<legend>Times</legend>
				<div class="chips">
					{#each data.usual.timeTokens as t (t)}
						<label class="choice chip"><input type="checkbox" name="time" value={t} checked={data.usual.times.includes(t)} />{t}</label>
					{/each}
				</div>
			</fieldset>
			<div class="buttons">
				<Button variant="row">Save my usual days</Button>
				{#if data.usualSaved}<span class="saved-tag" role="status"><span aria-hidden="true">✓</span> Saved</span>{/if}
			</div>
		</form>
	</section>
	{#if data.petitionOn}<CollectingHelp {contact} />{/if}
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
	.buttons {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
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
	.suggest-box {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
		padding: var(--space-4);
		background: var(--section-050);
		border-top: 2px solid var(--section-300);
	}
	.suggest-box.suggest-empty {
		background: var(--paper);
		border-top: 0;
	}
	.suggest-head {
		margin: 0;
		font-size: var(--fs-h2);
		line-height: var(--lh-tight);
		color: var(--text-strong);
	}
	.suggest-lead {
		margin: 0;
		font-weight: 700;
		color: var(--text-strong);
	}
	.suggest-copy {
		margin: 0;
		color: var(--text);
	}
	.suggest-act,
	.own-time-act {
		margin-top: var(--space-1);
	}
	.own-time-band {
		overflow: hidden;
	}
	.own-time-band .suggest-box {
		border-top: 0;
	}
	.suggest-none {
		overflow: hidden;
	}
	@media (max-width: 767px) {
		.own-time-side {
			display: none;
		}
		.suggest-act,
		.suggest-act :global(.key),
		.own-time-act,
		.own-time-act :global(.key) {
			width: 100%;
		}
	}
	@media (min-width: 768px) {
		.day-phone,
		.own-time-phone {
			display: none;
		}
	}
	@media (prefers-contrast: more), (forced-colors: active), print {
		.suggest-box {
			background: var(--surface-raised);
			border-top-color: var(--border-strong);
		}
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
	/* The scheduling link's booking area (spec 4.1 to 4.3), after the mockup's calScreen. A desktop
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
	.page-head {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	@media (min-width: 768px) {
		main.roomy .page-head {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: flex-end;
			justify-content: space-between;
			gap: var(--space-3) var(--space-6);
		}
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
	.shift-chip {
		display: flex;
		flex-direction: column;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--limonite-fill);
		border-radius: var(--radius);
		background: var(--surface-raised);
	}
	.end.done-end {
		flex-direction: column;
		align-items: stretch;
	}
	.done-line {
		margin: 0;
		font-weight: 700;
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
	/* The same filter rows as the join page's open spots. */
	.filters {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.filter {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--gap-item);
	}
	.filter > .label {
		flex: 0 0 6rem;
	}
	.two {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.left-col {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		min-width: 0;
	}
	.side {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		min-width: 0;
		order: -1;
	}
	.cal-col {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	/* Phone: a tapped day opens over the calendar (DaySheet); the first open day shows under it (.day-phone). */
	.day-side {
		display: none;
	}
	@media (max-width: 767px) {
		.side.under-sheet {
			visibility: hidden;
		}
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
	.day {
		flex-shrink: 0;
		overflow: hidden;
	}
	/* On a phone the line under the date wraps close to it. */
	.day-date {
		row-gap: 0;
	}
	.day-pri {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--pad-card);
		border-bottom: 1px solid var(--rule);
	}
	.day-pri + div {
		border-top-left-radius: 0;
		border-top-right-radius: 0;
	}
	.pri-filter {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.pri-check {
		font-weight: 700;
		color: var(--limonite-ink);
	}
	.pri-star {
		color: var(--limonite-ink);
	}
	.group-head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-1) var(--space-3);
		margin: 0;
		padding: var(--space-2) var(--pad-card);
		font-size: var(--fs-body);
		font-weight: 700;
		line-height: var(--lh-tight);
		background: var(--bg);
		border-top: 1px solid var(--section-300);
		border-bottom: 1px solid var(--rule);
	}
	.day > .group-head:first-of-type {
		border-top: 0;
	}
	.group-head.pri {
		background: var(--limonite-wash);
		color: var(--limonite-ink);
		border-bottom-color: var(--limonite-fill);
	}
	.group-head .count {
		font-weight: 400;
		color: var(--text-muted);
	}
	.group-head.pri .count {
		color: var(--limonite-ink);
	}
	@media (prefers-contrast: more), (forced-colors: active), print {
		.group-head.pri,
		.place-block.is-priority {
			background: var(--surface-raised);
			color: var(--text-strong);
		}
		.time-key {
			background-image: none !important;
			box-shadow: none !important;
		}
		.time-key:not(.is-picked):not(.is-mine):not(.is-full):not(.is-clash) {
			background-color: var(--surface-raised) !important;
		}
	}
	.place-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.place-block {
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
	}
	.place-list > .place-block:first-child {
		border-top: 0;
	}
	.place-block.is-priority {
		background: var(--limonite-wash);
		border-top-color: var(--limonite-fill);
	}
	.place-block.is-priority .tag.tbc {
		background: var(--paper);
	}
	.place-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0 var(--space-3);
		margin-bottom: var(--space-2);
		line-height: var(--lh-body);
	}
	.place-head strong {
		color: var(--text-strong);
	}
	.time-grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
		gap: var(--space-2);
	}
	.time-item {
		scroll-margin-top: var(--space-4);
		min-width: 0;
	}
	/* In the phone's day sheet a pick lands here: clear of the Close bar, with the place's name in view. */
	.time-item[id^='sheet-pick-'],
	.last-hour-list > li[id^='sheet-pick-'] {
		scroll-margin-top: calc(var(--control-h) * 3.6);
	}
	.time-key {
		width: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0;
		min-height: 50px;
		padding: var(--space-1) var(--space-2);
		font-size: var(--fs-body);
		font-weight: 700;
		line-height: var(--lh-tight);
		text-align: center;
		border-radius: var(--radius);
		text-decoration: none;
		overflow-wrap: break-word;
	}
	.time-main {
		display: block;
	}
	.time-star {
		color: var(--limonite-ink);
	}
	.time-sub {
		display: block;
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
	}
	.time-key.is-picked {
		background: var(--accent-fill);
		border: 1px solid var(--accent-fill);
		color: var(--accent-on-fill);
		box-shadow: var(--primary-shadow);
	}
	.time-key.is-picked:hover {
		background: var(--link-hover);
		border-color: var(--link-hover);
		color: var(--accent-on-fill);
	}
	.time-key.is-picked .time-star,
	.time-key.is-picked .time-sub {
		color: var(--accent-on-fill);
	}
	.time-key.is-mine {
		background: var(--success-wash);
		border: 1px solid var(--success-fill);
		color: var(--text-strong);
		cursor: default;
	}
	.time-key.is-mine .time-sub {
		color: var(--success);
		font-weight: 700;
	}
	.time-key.is-full,
	.time-key.is-clash {
		background: var(--section-100);
		border: 1px solid var(--section-300);
		color: var(--text-muted);
		box-shadow: none;
		cursor: default;
	}
	.place-note {
		margin-top: var(--space-2);
	}
	.place-note .textlink {
		display: inline-flex;
		align-items: center;
		vertical-align: baseline;
	}
	.last-hour-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.last-hour-list > li {
		scroll-margin-top: var(--space-4);
	}
	.shift-rows {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	/* The day column fits "Wednesday," at 18px bold (5.6em), so no day breaks before its comma on a phone (2026-12-12). */
	.shift-rows li {
		display: grid;
		grid-template-columns: 5.7em minmax(0, 1fr);
		align-items: start;
		gap: var(--space-1) var(--space-3);
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
		scroll-margin-top: var(--space-4);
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
	.t {
		font-weight: 700;
		color: var(--text-strong);
		line-height: var(--lh-tight);
	}
	.t small {
		display: block;
		font-weight: 400;
		color: var(--text-muted);
		/* "Due <day>" is information, so body size (final review M6). */
		font-size: var(--fs-body);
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
	.tag.tbc {
		color: var(--limonite-ink);
		background: var(--limonite-wash);
		border-color: var(--limonite-fill);
	}
	/* A5: a label only. Its own text colour on each wash. */
	/* B6 (2026-12-12): the waiting words are a sentence, so the tag wraps inside its column instead of running off a phone. */
	.tag.sheets {
		font-size: var(--fs-body);
		min-height: 0;
		white-space: normal;
		max-width: 100%;
		overflow-wrap: anywhere;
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
	/* B7: the Sheet log shows the drop-off or pickup scheduled: plainly Booked. */
	.tag.sheets.set {
		color: var(--link-hover);
		background: var(--azurite-wash);
		border-color: var(--accent-fill);
	}
	/* B7: the sheets line under a booked shift, on its own line at full width. */
	.sheets-line {
		margin: 0;
		color: var(--text);
	}
	/* B2 and C1, mockup 1B: the last-hour card sits at full width under the time grid. Calm azurite, never cinnabar. */
	.two-ways {
		display: flex;
		flex-direction: column;
		margin-top: var(--space-2);
		border: 1px solid var(--accent-fill);
		border-radius: var(--radius);
		background: var(--surface-raised);
		overflow: hidden;
	}
	.two-ways .head {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		background: var(--accent-fill);
		color: var(--on-fill);
		font-weight: 700;
	}
	.two-ways .path {
		display: grid;
		grid-template-columns: 2.25rem minmax(0, 1fr);
		gap: var(--space-1) var(--space-2);
		padding: var(--space-3);
	}
	.two-ways .path + .path {
		border-top: 1px solid var(--rule);
	}
	.two-ways .n {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: 50%;
		border: 2px solid var(--accent-fill);
		background: var(--azurite-wash);
		color: var(--link-hover);
		font-weight: 700;
	}
	.two-ways .body {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.two-ways h3,
	.two-ways p {
		margin: 0;
		font-size: var(--fs-body);
	}
	.two-ways h3 {
		color: var(--text-strong);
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
	.notice-sheets {
		padding: var(--pad-card) var(--space-4);
		border-radius: var(--radius);
		background: var(--azurite-wash);
		border: 1px solid var(--accent-fill);
		border-left-width: 6px;
		color: var(--text-strong);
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
	/* Spec 7: the runner's switch, after the mockup's calswitch. Each key sets its own text colour (the "Whose runs" white-on-white fix). */
	.calswitch {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
		padding: var(--space-1);
		background: var(--section-100);
		border: 1px solid var(--section-300);
		border-radius: var(--radius);
	}
	.calswitch .key {
		flex: 1 1 10rem;
		flex-direction: column;
		gap: 0;
		min-height: 48px;
		padding: var(--space-1) var(--space-3);
		line-height: 1.2;
		color: var(--text-strong);
		background-color: var(--section-050);
		border: 1px solid var(--section-300);
	}
	.calswitch .key[aria-current='page'] {
		color: var(--text-strong);
		background: var(--surface-raised);
		border: 2px solid var(--accent-fill);
	}
	.calswitch .count {
		display: block;
		font-weight: 400;
		color: var(--text-muted);
	}
	.book-h.run-h {
		background: var(--limonite-fill);
	}
	.tag.drop {
		color: var(--link-hover);
		background: var(--azurite-wash);
		border-color: var(--accent-fill);
	}
	.tag.pick {
		color: var(--limonite-ink);
		background: var(--limonite-wash);
		border-color: var(--limonite-fill);
	}
	.tag.asked {
		color: var(--section-800);
		background: var(--section-100);
		border-style: dashed;
	}
	.agree {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.agree input {
		flex: 1 1 14rem;
		max-width: 22rem;
	}
	.agreed {
		padding: var(--space-1) var(--space-2);
		background: var(--success-wash);
		color: var(--text);
		border-radius: var(--radius);
	}
	/* Change keeps the 36px control height inside the line. */
	.agreed .textlink {
		display: inline-flex;
		align-items: center;
		vertical-align: middle;
	}
	.carryrow {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3) var(--space-4);
		align-items: flex-end;
	}
	.carryrow input {
		width: 7rem;
	}
	.q.first {
		border-top: 0;
	}
	.acts form {
		display: contents;
	}
	.usual {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--pad-card);
	}
	.usual fieldset {
		border: 0;
		margin: 0;
		padding: 0;
	}
	.usual legend {
		font-weight: 700;
		padding: 0;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--gap-item);
	}
	.usual-chip {
		padding: var(--space-1) var(--space-2);
	}
	.saved-tag {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		padding: 0 var(--space-2);
		min-height: var(--control-min);
		border: 1px solid var(--success-fill);
		border-radius: var(--radius-key);
		background: var(--success-wash);
		color: var(--success);
		font-weight: 700;
	}
	.dropped {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--gap-item);
	}
</style>
