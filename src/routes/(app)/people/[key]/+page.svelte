<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import Menu from '../../../../lib/components/Menu.svelte';
	import SheetTag from '../../../../lib/components/SheetTag.svelte';
	import SheetBadge from '../../../../lib/components/SheetBadge.svelte';
	import SheetsForm from '../../../../lib/components/SheetsForm.svelte';
	import ReportForm from '../../../../lib/components/ReportForm.svelte';
	import { dateWords, monthDayWords, phoneWords, shortDateWords, timeWords } from '../../../../lib/schedule/dates';
	import { priorityPrefix } from '../../../../lib/schedule/priorities';
	import { jobAction, withFrom } from '../../../../lib/components/jobLink';
	import StopDisc from '../../../../lib/components/StopDisc.svelte';
	import StopStrip from '../../../../lib/components/StopStrip.svelte';
	import { hrefShown, shown } from '../../../../lib/pages';

	let { data, form }: PageProps = $props();
	const p = $derived(data.person);
	const name = $derived(p.name ?? p.email ?? 'This person');
	const first = $derived(name.split(' ')[0]);
	const digits = (phone: string) => phone.replace(/\D/g, '');
	const labelsOf = (kind: string) => data.labels.filter((l) => l.kind === kind);
	const offered = (kind: 'good-to-know' | 'area', names: string[]) => {
		const have = labelsOf(kind);
		const extra = names.filter((n) => !have.some((l) => l.name.toLowerCase() === n.toLowerCase()));
		return [...have, ...extra.map((n) => ({ id: '', kind, name: n, on: false }))];
	};
	const upcoming = $derived(data.onShifts.filter((x) => x.shift.date >= data.today));
	const past = $derived(data.onShifts.filter((x) => x.shift.date < data.today).reverse());
	const stateWord: Record<string, string> = {
		confirmed: 'Confirmed',
		booked: 'Booked',
		pencilled: 'Tentative',
		moved: 'Rescheduled',
		cancelled: 'Cancelled',
		declined: 'Said no',
		lapsed: 'Never answered'
	};
	const attendWord: Record<string, string> = { showed: 'Showed up', late: 'Came late', 'no-show': "Didn't show" };
	/** The answers a shift offers: Coming only where the app edits (a synced check-in confirms). */
	const answersFor = (state: string): [string, string][] =>
		state === 'confirmed'
			? [['cancel', "can't make it"]]
			: state === 'booked'
				? [...(data.moved ? [['confirm', 'is coming'] as [string, string]] : []), ['cancel', "can't make it"]]
				: state === 'pencilled'
					? [['yes', 'said yes'], ['no', 'said no']]
					: [];
	const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
	const dayName = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
	/** Where a job opened here returns (G23). */
	const here = $derived(`/people/${encodeURIComponent(data.key)}`);
</script>

<svelte:head>
	<title>{name} | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	<p><a class="back" href="/people">Back to people</a></p>
	<div class="head">
		<div class="head-title">
			<h1>{name}{#if data.isNew}{' '}<span class="tag new">New</span>{/if}</h1>
			<div class="row">
				{#if p.phone}
					<span>{phoneWords(p.phone)}</span>
					<Button variant="row" href={`tel:${digits(p.phone)}`}>Call</Button>
					<Button variant="row" href={`sms:${digits(p.phone)}`}>Text</Button>
				{/if}
				{#if p.email}<a href={`mailto:${encodeURIComponent(p.email.trim())}`}>{p.email}</a>{/if}
				{#if data.moved}<a href="?edit=1#file">Change</a>{/if}
			</div>
			{#if data.stop}
				<div class="where">
					<StopStrip stops={data.stopList} at={data.stop.n} />
					<p>
						<StopDisc n={data.stop.n} name={data.stop.name} sm />
						{data.stop.n}
						{data.stop.name}. Next: {data.stop.next}.
						{#if shown('pipeline', data.frame?.hidden)}<a href={`/pipeline?stop=${data.stop.n}`}>See the pipeline</a>{/if}
					</p>
				</div>
			{/if}
		</div>
		{#if data.held && data.canAnswer}
			<div class="tools">
				<form method="POST" action="?/reviewed">
					<Button variant="primary">Mark reviewed</Button>
				</form>
				{#if data.moved}
					<Button variant="action" href={withFrom(`/book?person=${encodeURIComponent(data.key)}`, here)} job>Put {first} somewhere</Button>
				{/if}
			</div>
		{:else if data.moved}
			<div class="tools">
				<Button variant="primary" href={withFrom(`/book?person=${encodeURIComponent(data.key)}`, here)} job>Put {first} somewhere</Button>
			</div>
		{/if}
	</div>

	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	{#if !data.moved}
		<p class="quiet">To change {first}'s details or shifts, change the workbook. The app shows it within 15 minutes, or at once from Check the workbook now.</p>
	{/if}

	<div class="cols">
		<div class="col">
			<section class="paper">
				<div class="plate"><h2>Talking with {first}</h2></div>
				<div class="card">
					<p>{data.lastWords}</p>
					{#if p.next_step}<p>Next step: {p.next_step}</p>{/if}
					{#if data.followUp}
						<p class:attention={data.followUp.due <= data.today}>
							Your reminder {data.followUp.due <= data.today ? 'for today' : `for ${data.followUp.due}`}: {data.followUp.text}
						</p>
					{/if}
					{#if data.canAnswer}
						<p><strong>What happened just now?</strong></p>
						<div class="row">
							<Button variant="action" href={withFrom(`/book?person=${encodeURIComponent(data.key)}`, here)} job>Said yes: place {first}</Button>
							{#each data.contactKinds as [kind, label] (kind)}
								<form method="POST" action="?/contact">
									<input type="hidden" name="kind" value={kind} />
									<Button variant="row">{label}</Button>
								</form>
							{/each}
						</div>
						<p class="quiet">One tap. Today's date is written down for you.</p>
						<form method="POST" action="?/followup" class="reminder">
							<fieldset>
								<legend>Remind you to reach out again?</legend>
								<div class="bank" role="radiogroup" aria-label="When">
									{#each [['tomorrow', 'Tomorrow'], ['3', 'In 3 days'], ['week', 'Next week'], ['date', 'Pick a date'], ['none', 'No reminder']] as [v, l] (v)}
										<label><input type="radio" name="when" value={v} checked={v === 'tomorrow'} />{l}</label>
									{/each}
								</div>
							</fieldset>
							<div class="two">
								<label class="field" for="fdate">Date, if you pick one<input id="fdate" type="date" name="date" /></label>
								<label class="field" for="ftext">What about? (you can leave this empty)<input id="ftext" type="text" name="text" /></label>
							</div>
							<p><Button variant="action">Save the reminder</Button></p>
						</form>
					{/if}
					{#if data.history.length}
						<h3>History</h3>
						<!-- The 12 newest logged lines, then the workbook's line, which a long log must not push out. -->
						<ul>
							{#each [...data.history.filter((x) => x.by !== 'workbook').slice(0, 12), ...data.history.filter((x) => x.by === 'workbook')] as h, i (`${h.words}|${h.date}|${i}`)}
								<li>{shortDateWords(h.date)} · {h.words} · {h.by === 'workbook' ? 'from the workbook' : h.by === 'you' ? 'logged by you' : `logged by ${h.by}`}</li>
							{/each}
						</ul>
					{/if}
				</div>
			</section>

			<section class="paper">
				<div class="plate"><h2>Shifts</h2><span class="label">{upcoming.length} coming up</span></div>
				<div class="card">
					{#if upcoming.length === 0}<p class="quiet">No shifts coming up.</p>{/if}
					{#each upcoming as { shift, booking } (booking.bookingKey)}
						<div class="shiftrow">
							<span class="who">
								<span class="dot" class:dashed={booking.state === 'pencilled'} aria-hidden="true"></span>
								<span><strong>{shift.where.name}</strong>, {dateWords(shift.date)}, {timeWords(shift.start, shift.end)}</span>
							</span>
							<span class="state">{stateWord[booking.state]}{booking.plusOne ? ' · +1' : ''}</span>
						</div>
						{#if data.canAnswer}
							<div class="row answers">
								{#each answersFor(booking.state) as [action, label] (action)}
									<form method="POST" action={`/book?/${action}`}>
										<input type="hidden" name="booking" value={booking.bookingKey} />
										<input type="hidden" name="back" value={`/people/${encodeURIComponent(data.key)}`} />
										<Button variant="row">{first} {label}</Button>
									</form>
								{/each}
								{#if data.moved}
									<Menu label="More">
										<Button variant="row" href={withFrom(`/book?person=${encodeURIComponent(data.key)}&move=${encodeURIComponent(booking.bookingKey)}`, here)} job>Move to another shift</Button>
										<form method="POST" action={`/book?/${booking.plusOne ? 'noplusone' : 'plusone'}`}>
											<input type="hidden" name="booking" value={booking.bookingKey} />
											<input type="hidden" name="back" value={`/people/${encodeURIComponent(data.key)}`} />
											<Button variant="row">{booking.plusOne ? 'Not bringing +1' : 'Bringing +1'}</Button>
										</form>
									</Menu>
								{/if}
							</div>
						{/if}
					{/each}
					{#if upcoming.length}
						{#if data.canAnswer}
							<p class="hint">Can't make it opens the spot again and offers Find someone for this spot.</p>
						{:else}
							<p class="quiet">Change it in the workbook.</p>
						{/if}
					{/if}
					{#if past.length}
						<details>
							<summary>Past shifts · {past.length}</summary>
							<ul>
								{#each past as { shift, booking } (booking.bookingKey)}
									<li>
										{shortDateWords(shift.date)} · {shift.where.name} · {stateWord[booking.state]}{booking.attendance
											? ` · ${attendWord[booking.attendance]}`
											: ''}{booking.signatures !== null ? ` · ${booking.signatures} signatures` : ''}
									</li>
								{/each}
							</ul>
						</details>
					{/if}
				</div>
			</section>

			{#if data.sheetsPanel}
				{@const sp = data.sheetsPanel}
				<section class="paper" id="sheets">
					<div class="plate"><h2>Petition sheets</h2></div>
					<div class="card">
						{#if !data.canAnswer}<p class="quiet">Change it in the workbook.</p>{/if}
						{#if sp.dropped}
							<p class="gap">{sp.dropped}</p>
							<form method="POST" action="?/linkagain">
								<Button variant="row">Link again</Button>
							</form>
						{/if}
						{#each sp.lines as l (l.bookingKey)}
							<div class="sheetrow">
								<div>
									<p><strong>{l.where}</strong>, {dateWords(l.date)}, {timeWords(l.start, l.end)}</p>
									<p><SheetTag words={l.tag.words} tone={l.tag.tone} /></p>
									{#if l.returnLine}<p class="quiet">{l.returnLine}</p>{/if}
								</div>
								{#if l.key}
									<div class="row">
										{#if 'href' in l.key}
											{#if hrefShown(l.key.href, data.frame?.hidden)}
												<Button variant="row" href={jobAction(l.key.href, here).href} job={jobAction(l.key.href, here).job}>{l.key.label}</Button>
											{/if}
										{:else}
											<form method="POST" action={l.key.post}>
												{#each Object.entries(l.key.fields) as [name, value] (name)}<input type="hidden" {name} {value} />{/each}
												<Button variant="row">{l.key.label}</Button>
											</form>
										{/if}
										{#if l.different}<Button variant="row" href={l.different}>A different number</Button>{/if}
									</div>
								{/if}
							</div>
						{:else}
							<p class="quiet">No shifts coming up.</p>
						{/each}
						<h3>What {sp.first} has</h3>
						<p>
							{#if sp.out > 0}
								{sp.out} {sp.out === 1 ? 'sheet' : 'sheets'} out on the record{sp.since ? ` since ${monthDayWords(sp.since)}` : ''}.
							{:else}
								No sheets out on the record.
							{/if}
						</p>
						{#if sp.says}<p>{sp.says}</p>{/if}
						{#each sp.counts as c (c.bookingKey)}
							{#if c.chosen}
								<!-- W14: the heading, the chosen count as a badge, what stays in the history, then Undo. -->
								<div class="countline">
									<p><strong>{c.heading}</strong></p>
									<SheetBadge badge={{ n: c.chosen.n, unit: c.chosen.n === 1 ? 'sheet' : 'sheets', what: c.chosen.words, tone: 'need' }} />
									<p class="quiet">{c.chosen.other}</p>
									{#if c.chosen.undo && data.moved}
										<form method="POST" action="/changes?/undo">
											<input type="hidden" name="change" value={c.chosen.undo} />
											<Button variant="quiet">Undo</Button>
										</form>
									{/if}
								</div>
							{:else}
								<!-- W14: "Shay's sheets from Saturday: two counts", both counts as sheet badges. -->
								<div class="countline">
									<p><strong>{c.heading}: two counts</strong></p>
									<p class="badges">{#each c.badges as b (b.what)}<SheetBadge badge={b} />{/each}</p>
									<p class="quiet">{c.lower}</p>
									{#if data.moved}
										<div class="row">
											{#each [['run', c.keys.run], ['report', c.keys.report]] as [from, label] (from)}
												<form method="POST" action="/petition/count?/choose">
													<input type="hidden" name="booking" value={c.bookingKey} />
													<input type="hidden" name="from" value={from} />
													<input type="hidden" name="back" value={`/people/${encodeURIComponent(data.key)}`} />
													<Button variant="row">{label}</Button>
												</form>
											{/each}
										</div>
										<p><a href={c.keys.other}>A different number</a></p>
									{/if}
								</div>
							{/if}
						{/each}
						{#if data.gaveWithGap}<p class="gap">{data.gaveWithGap}</p>{/if}
						{#each sp.diffs as d (d)}<p class="ask">{d}</p>{/each}
						{#if sp.lastReport}
							<h3>Last report</h3>
							<p>{sp.lastReport}</p>
						{/if}
						{#if data.canAnswer && sp.form.bookings.length}
							<details id="answer-for">
								<summary>Answer for {sp.first}</summary>
								<SheetsForm id="answer" action="?/sheets" first={sp.first} {...sp.form} />
							</details>
						{/if}
						{#if data.canAnswer && sp.report}
							<details id="enter-report">
								<summary>Enter {sp.first}'s report</summary>
								<p class="quiet">{sp.report.shift}</p>
								<ReportForm
									id="report"
									action="?/report"
									first={sp.first}
									booking={sp.report.booking}
									values={sp.report.values}
									spots={sp.report.spots}
									members={sp.report.members}
									keep={sp.report.keep}
									petitionOn={sp.report.petitionOn}
								/>
							</details>
						{/if}
					</div>
				</section>
			{/if}

			<section class="paper">
				<div class="plate"><h2>Notes</h2></div>
				<div class="card">
					{#if data.canAnswer}
						<form method="POST" action="?/note" class="stack">
							<label class="field" for="note">Add a note<textarea id="note" name="text" rows="3"></textarea></label>
							<p><Button variant="action">Save note</Button></p>
						</form>
					{/if}
					{#each data.notes as n (n.id)}
						<div><p class="quiet">{shortDateWords(n.day)} · {n.by}</p><p>{n.text}</p></div>
					{/each}
					{#if p.notes}
						<div><p class="quiet">From your workbook</p><p>{p.notes}</p></div>
					{/if}
					{#if !data.notes.length && !p.notes}<p class="quiet">No notes yet.</p>{/if}
				</div>
			</section>

			{#if data.availability.length}
				<section class="paper">
					<div class="plate"><h2>When {first} is free</h2></div>
					<ul class="card">
						{#each data.availability as a (a.id)}
							<li>
								Week of {shortDateWords(a.week_of)}: {days.filter((d) => a[d]).map((d) => dayName[d]).join(', ') || 'no days'}{a.times_they_can_do
									? ` · ${a.times_they_can_do}`
									: ''}{a.areas_theyd_go_to ? ` · ${a.areas_theyd_go_to}` : ''}
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<section class="paper" id="spots">
				<div class="plate"><h2>Spots that fit {first}</h2></div>
				<div class="card">
					{#each data.spots as sp (sp.shiftKey)}
						<div class="shiftrow">
							<span>
								<strong>{priorityPrefix(sp.priority)}{sp.where}</strong>, {dateWords(sp.date)}, {timeWords(sp.start, sp.end)} · {sp.open} open
								<br /><span class="quiet">{sp.reasons.join(' · ')}</span>
							</span>
							{#if data.canAnswer}
								<Button variant="row" href={withFrom(`/book?person=${encodeURIComponent(data.key)}&shift=${encodeURIComponent(sp.shiftKey)}`, here)} job>Put {first} here</Button>
							{/if}
						</div>
					{:else}
						<p class="quiet">No open spot fits {first}'s free times in the next two weeks.</p>
					{/each}
					{#if data.canAnswer}
						<p><a href={withFrom(`/book?person=${encodeURIComponent(data.key)}`, here)} data-job>See every open spot, sorted by fit for {first}</a></p>
					{/if}
				</div>
			</section>

			{#if data.answers.length}
				<section class="paper">
					<div class="plate"><h2>Sign-up answers</h2></div>
					<div class="card">
						{#each data.answers as a (a.id)}
							<div>
								<p class="quiet">{a.tab}{a.submitted_on ? ` · ${a.submitted_on}` : ''}</p>
								<ul>
									{#each a.answers as qa (qa.question)}<li><strong>{qa.question}</strong> {qa.answer}</li>{/each}
								</ul>
							</div>
						{/each}
					</div>
				</section>
			{/if}
		</div>

		<div class="col">
			{#if data.canAnswer}
				<section class="paper">
					<div class="plate"><h2>Good to know when you place {first}</h2></div>
					<div class="card">
						<p class="quiet">These show next to the name whenever you put {first} somewhere. Only organizers see them.</p>
						<div class="row">
							{#each offered('good-to-know', data.goodToKnow) as l (l.name)}
								<form method="POST" action="?/label">
									<input type="hidden" name="kind" value="good-to-know" />
									<input type="hidden" name="id" value={l.id} />
									<input type="hidden" name="name" value={l.name} />
									<input type="hidden" name="on" value={l.on ? '0' : '1'} />
									<button class="key key-row" aria-pressed={l.on} type="submit">{l.name}</button>
								</form>
							{/each}
						</div>
						<form method="POST" action="?/label" class="row">
							<input type="hidden" name="kind" value="good-to-know" />
							<input type="hidden" name="on" value="1" />
							<label for="newgtk">Add your own</label>
							<input id="newgtk" type="text" name="name" class="grow" />
							<Button variant="action">Add</Button>
						</form>
					</div>
				</section>

				<section class="paper">
					<div class="plate"><h2>Parts of town {first} will go to</h2></div>
					<div class="card">
						<div class="row">
							{#each offered('area', data.areas) as l (l.name)}
								<form method="POST" action="?/label">
									<input type="hidden" name="kind" value="area" />
									<input type="hidden" name="id" value={l.id} />
									<input type="hidden" name="name" value={l.name} />
									<input type="hidden" name="on" value={l.on ? '0' : '1'} />
									<button class="key key-row" aria-pressed={l.on} type="submit">{l.name}</button>
								</form>
							{/each}
						</div>
						<!-- Moved groups only: a synced group's read writes People over, runner tick included. -->
						{#if data.petitionOn && data.moved}
							<form method="POST" action="?/runner" class="row">
								<input type="hidden" name="on" value={p.can_run_sheets ? '0' : '1'} />
								<button class="key key-row" aria-pressed={p.can_run_sheets} type="submit">
									Can deliver and pick up petition sheets
								</button>
							</form>
						{/if}
					</div>
				</section>

				<section class="paper">
					<div class="plate"><h2>Groups</h2></div>
					<div class="card">
						<p class="quiet">Your own labels for sorting your list.</p>
						<div class="row">
							{#each labelsOf('group').filter((l) => l.on) as l (l.id)}
								<form method="POST" action="?/label">
									<input type="hidden" name="kind" value="group" />
									<input type="hidden" name="id" value={l.id} />
									<input type="hidden" name="on" value="0" />
									<button class="key key-row" type="submit" aria-label={`Take ${first} out of ${l.name}`}>{l.name} ×</button>
								</form>
							{/each}
						</div>
						<form method="POST" action="?/label" class="row">
							<input type="hidden" name="kind" value="group" />
							<input type="hidden" name="on" value="1" />
							<label for="newgroup">Add to a group</label>
							<input id="newgroup" type="text" name="name" list="groups" class="grow" />
							<datalist id="groups">
								{#each labelsOf('group') as l (l.id)}<option value={l.name}></option>{/each}
							</datalist>
							<Button variant="action">Add</Button>
						</form>
					</div>
				</section>
			{/if}
			{#if data.petitionOn && !data.moved}
				<!-- Spec 7, 13.1: outside a moved group the Runner column on People sets the mark; a tick here would be undone by the next read. -->
				<section class="paper">
					<div class="plate"><h2>Sheet runs</h2></div>
					<div class="card">
						<p>{p.can_run_sheets ? `${first} delivers and picks up petition sheets.` : `${first} is not marked as a runner.`} The Runner column on the workbook's People tab sets this.</p>
					</div>
				</section>
			{/if}

			<!-- Requested buddy (Dennis, Dec 6, item 4): saved to People's Requested buddy column. -->
			<section class="paper" id="buddy">
				<div class="plate"><h2>Requested buddy</h2></div>
				<div class="card">
					{#if data.buddy.typed}
						<p>
							{#if data.buddy.match}
								{first} asked to go with <a href={`/people/${encodeURIComponent(data.buddy.match.key)}`}>{data.buddy.match.name}</a>.
							{:else}
								{first} asked for a buddy named "{data.buddy.typed}". It matches no one on People.
							{/if}
						</p>
					{:else if !data.buddy.wantsOn.length}
						<p class="quiet">No buddy requested.</p>
					{/if}
					{#if data.buddy.wantsOn.length}
						<p>{first} wants a buddy on {data.buddy.wantsOn.length === 1 ? 'this shift' : 'these shifts'}:</p>
						<ul>
							{#each data.buddy.wantsOn as w (w.key)}<li>{w.words}</li>{/each}
						</ul>
					{/if}
					{#each data.buddy.askedBy as a (a.key)}
						<p><a href={`/people/${encodeURIComponent(a.key)}`}>{a.name}</a> asked to go with {first}.</p>
					{/each}
					{#if data.moved}
						<form method="POST" action="?/buddy" class="stack">
							<label class="field" for="buddy-name">Pick from People or type a name<input id="buddy-name" type="text" name="buddy" list="buddy-names" autocomplete="off" value={data.buddy.typed ?? ''} /></label>
							<datalist id="buddy-names">
								{#each data.buddy.names as n (n)}<option value={n}></option>{/each}
							</datalist>
							<p class="quiet">Leave it empty and save to clear it.</p>
							<p><Button variant="action">Save</Button></p>
						</form>
					{:else if data.buddy.workbook}
						<p class="quiet">Change it in the workbook, People column Requested buddy. <a href={data.buddy.workbook}>Open the workbook</a></p>
					{/if}
				</div>
			</section>

			<section class="paper" id="file">
				<div class="plate"><h2>Everything else on file</h2><span class="label">Only organizers see this</span></div>
				<div class="card">
					{#if data.editing}
						<form method="POST" action="?/edit" class="stack">
							{#each data.fields as f (f.key)}
								<label class="field" for={`f-${f.key}`}>{f.label}<input id={`f-${f.key}`} type="text" name={f.key} value={f.value ?? ''} /></label>
							{/each}
							<div class="row">
								<Button variant="action">Save changes</Button>
								<a href={`/people/${encodeURIComponent(data.key)}`}>Cancel</a>
							</div>
						</form>
					{:else}
						<dl class="file">
							{#each data.fields.filter((f) => f.value) as f (f.key)}
								<div><dt>{f.label}</dt><dd>{f.value}</dd></div>
							{/each}
							{#if p.ward !== null}<div><dt>Ward</dt><dd>{p.ward}</dd></div>{/if}
							{#if data.petitionOn && p.dc_resident !== null}
								<div><dt>DC resident</dt><dd>{p.dc_resident ? 'Yes' : 'No'}</dd></div>
							{/if}
							{#if p.ankits_category}<div><dt>Category</dt><dd>{p.ankits_category}</dd></div>{/if}
							{#if p.list_year !== null}<div><dt>List year</dt><dd>{p.list_year}</dd></div>{/if}
							<!-- People's Welcome email sent, as the workbook's script stamped it. The app never writes it. -->
							{#if p.welcome_sent}<div><dt>Welcome email sent</dt><dd>{p.welcome_sent}</dd></div>{/if}
						</dl>
					{/if}
				</div>
			</section>

			{#if data.originals.length}
				<details class="paper card">
					<summary>See the original row from your workbook</summary>
					{#each data.originals as o (o.tab + o.row)}
						<p class="quiet">{o.tab} tab, row {o.row}</p>
						<p>{o.cells.filter((c) => c !== null && c !== '').join(' · ')}</p>
					{/each}
				</details>
			{/if}

			{#if data.links}
				<section class="paper" id="link">
					<div class="plate"><h2>{first}'s scheduling link</h2></div>
					<div class="card">
						<p class="quiet">
							With this link {first} sees their shifts, answers reminders and takes open spots. No password. Anyone with
							the link can see {first}'s shifts, so send it only to {first}.
						</p>
						{#if data.link}
							<pre class="window copy">{data.link}</pre>
							<div class="row">
								{#if shown('messages', data.frame?.hidden)}<Button variant="action" href={withFrom(`/messages/link?person=${encodeURIComponent(data.key)}`, here)} job>Write the message with the link</Button>{/if}
								<form method="POST" action="?/newlink"><Button variant="row">Turn this link off and make a new one</Button></form>
							</div>
						{:else}
							<form method="POST" action="?/link"><Button variant="action">Make {first}'s link</Button></form>
						{/if}
					</div>
				</section>
			{/if}

			{#if data.moved}
				<form method="POST" action="?/archive">
					<Button variant="row">Take {first} off the list</Button>
				</form>
			{/if}
		</div>
	</div>
</main>

<style>
	/* W14: heading, the badges, the lower-count line, then the keys, each on its own line. */
	.countline {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
	}
	.countline p {
		margin: 0;
	}
	.countline .badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.gap {
		color: var(--danger);
		font-weight: 700;
	}
	.ask {
		color: var(--limonite-ink);
	}
	.sheetrow {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-2) var(--gap-item);
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
		gap: var(--gap-row);
		align-items: start;
	}
	.col {
		display: flex;
		flex-direction: column;
		gap: var(--gap-row);
		min-width: 0;
	}
	@media (max-width: 899px) {
		.cols {
			grid-template-columns: 1fr;
		}
	}
	h3 {
		font-size: var(--fs-body);
		line-height: var(--lh-tight);
	}
	.shiftrow {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-2) var(--gap-item);
	}
	.reminder {
		display: flex;
		flex-direction: column;
		gap: var(--gap-item);
		border-top: 1px solid var(--rule);
		padding-top: var(--gap-item);
	}
	.two {
		display: flex;
		flex-wrap: wrap;
		gap: var(--gap-item);
	}
	.two > * {
		flex: 1 1 12rem;
	}
</style>
