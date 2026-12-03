<script lang="ts">
	import type { PageProps } from './$types';
	import { dateWords, phoneWords, shortDateWords, timeWords } from '../../../../lib/schedule/dates';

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
		pencilled: 'Pencilled in',
		moved: 'Moved',
		cancelled: 'Cancelled',
		declined: 'Said no',
		lapsed: 'Never answered'
	};
	const attendWord: Record<string, string> = { showed: 'Showed up', late: 'Came late', 'no-show': "Didn't show" };
	const contactWord: Record<string, string> = {
		talked: 'You talked',
		'left-message': 'You left a message',
		'no-answer': 'No answer',
		'cant-help': "Can't help now",
		texted: 'You sent a text',
		emailed: 'You sent an email'
	};
	const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
	const dayName = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
</script>

<svelte:head>
	<title>{name} | Volunteer HQ</title>
</svelte:head>

<main>
	<p><a href="/people">Back to people</a></p>
	<div>
		<h1>{name}</h1>
		{#if p.is_new}<span class="pill gap">New</span>{/if}
		<div class="row">
			{#if p.phone}
				<span>{phoneWords(p.phone)}</span>
				<a class="ghost" href={`tel:${digits(p.phone)}`}>Call</a>
				<a class="ghost" href={`sms:${digits(p.phone)}`}>Text</a>
			{/if}
			{#if p.email}<a href={`mailto:${p.email}`}>{p.email}</a>{/if}
			{#if data.moved}<a href="?edit=1#file">Change</a>{/if}
		</div>
	</div>

	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if data.moved}
		<p><a class="button" href={`/book?person=${encodeURIComponent(data.key)}`}>Put {first} somewhere</a></p>
	{:else}
		<p class="quiet">To change {first}'s details or shifts, change the workbook. The app shows it within 15 minutes, or at once from Check the workbook now.</p>
	{/if}

	<section class="card stack">
		<h2>Talking with {first}</h2>
		<p>{data.lastWords}</p>
		{#if p.next_step}<p>Next step: {p.next_step}</p>{/if}
		{#if data.followUp}
			<p class:attention={data.followUp.due <= data.today}>
				Your reminder {data.followUp.due <= data.today ? 'for today' : `for ${data.followUp.due}`}: {data.followUp.text}
			</p>
		{/if}
		{#if data.moved}
			<p><strong>What happened just now?</strong></p>
			<div class="row">
				<a class="dark" href={`/book?person=${encodeURIComponent(data.key)}`}>Said yes: place {first}</a>
				{#each data.contactKinds as [kind, label] (kind)}
					<form method="POST" action="?/contact">
						<input type="hidden" name="kind" value={kind} />
						<button class="ghost" type="submit">{label}</button>
					</form>
				{/each}
			</div>
			<p class="quiet">One tap. Today's date is written down for you.</p>
			<form method="POST" action="?/followup" class="stack">
				<fieldset>
					<legend>Remind you to reach out again?</legend>
					{#each [['tomorrow', 'Tomorrow'], ['3', 'In 3 days'], ['week', 'Next week'], ['date', 'Pick a date'], ['none', 'No reminder']] as [v, l] (v)}
						<label class="choice"><input type="radio" name="when" value={v} checked={v === 'tomorrow'} />{l}</label>
					{/each}
				</fieldset>
				<div class="row">
					<label for="fdate">Date, if you pick one</label>
					<input id="fdate" type="date" name="date" style="max-width: 14rem" />
				</div>
				<label for="ftext">What about? (you can leave this empty)</label>
				<input id="ftext" type="text" name="text" />
				<p><button class="ghost" type="submit">Save the reminder</button></p>
			</form>
		{/if}
		{#if data.contacts.length || past.length}
			<h3>So far</h3>
			<ul>
				{#each data.contacts.slice(0, 12) as c (c.id)}
					<li>{shortDateWords(c.at.toISOString().slice(0, 10))} · {contactWord[c.kind] ?? c.kind}</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section class="card stack">
		<h2>Shifts</h2>
		{#if upcoming.length === 0}<p class="quiet">No shifts coming up.</p>{/if}
		<ul class="plain">
			{#each upcoming as { shift, booking } (booking.bookingKey)}
				<li class="who" class:pencil={booking.state === 'pencilled'}>
					<span><strong>{shift.where.name}</strong>, {dateWords(shift.date)}, {timeWords(shift.start, shift.end)}</span>
					<span>{stateWord[booking.state]}{booking.plusOne ? ' · +1' : ''}</span>
				</li>
			{/each}
		</ul>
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
	</section>

	{#if data.moved}
		<section class="card stack">
			<h2>Good to know when you place {first}</h2>
			<p class="quiet">These show next to the name whenever you put {first} somewhere. Only organizers see them.</p>
			<div class="row">
				{#each offered('good-to-know', data.goodToKnow) as l (l.name)}
					<form method="POST" action="?/label">
						<input type="hidden" name="kind" value="good-to-know" />
						<input type="hidden" name="id" value={l.id} />
						<input type="hidden" name="name" value={l.name} />
						<input type="hidden" name="on" value={l.on ? '0' : '1'} />
						<button class="ghost" aria-pressed={l.on} type="submit">{l.on ? `✓ ${l.name}` : l.name}</button>
					</form>
				{/each}
			</div>
			<form method="POST" action="?/label" class="row">
				<input type="hidden" name="kind" value="good-to-know" />
				<input type="hidden" name="on" value="1" />
				<label for="newgtk">Add your own</label>
				<input id="newgtk" type="text" name="name" style="flex: 1 1 12rem" />
				<button class="ghost" type="submit">Add</button>
			</form>

			<h2>Parts of town {first} will go to</h2>
			<div class="row">
				{#each offered('area', data.areas) as l (l.name)}
					<form method="POST" action="?/label">
						<input type="hidden" name="kind" value="area" />
						<input type="hidden" name="id" value={l.id} />
						<input type="hidden" name="name" value={l.name} />
						<input type="hidden" name="on" value={l.on ? '0' : '1'} />
						<button class="ghost" aria-pressed={l.on} type="submit">{l.on ? `✓ ${l.name}` : l.name}</button>
					</form>
				{/each}
			</div>

			{#if data.petitionOn}
				<form method="POST" action="?/runner" class="row">
					<input type="hidden" name="on" value={p.can_run_sheets ? '0' : '1'} />
					<button class="ghost" aria-pressed={p.can_run_sheets} type="submit">
						{p.can_run_sheets ? '✓ ' : ''}Can deliver and pick up petition sheets
					</button>
				</form>
			{/if}

			<h2>Groups</h2>
			<p class="quiet">Your own labels for sorting your list.</p>
			<div class="row">
				{#each labelsOf('group').filter((l) => l.on) as l (l.id)}
					<form method="POST" action="?/label">
						<input type="hidden" name="kind" value="group" />
						<input type="hidden" name="id" value={l.id} />
						<input type="hidden" name="on" value="0" />
						<button class="ghost" type="submit" aria-label={`Take ${first} out of ${l.name}`}>{l.name} ×</button>
					</form>
				{/each}
			</div>
			<form method="POST" action="?/label" class="row">
				<input type="hidden" name="kind" value="group" />
				<input type="hidden" name="on" value="1" />
				<label for="newgroup">Add to a group</label>
				<input id="newgroup" type="text" name="name" list="groups" style="flex: 1 1 12rem" />
				<datalist id="groups">
					{#each labelsOf('group') as l (l.id)}<option value={l.name}></option>{/each}
				</datalist>
				<button class="ghost" type="submit">Add</button>
			</form>
		</section>
	{/if}

	<section class="card stack">
		<h2>Notes</h2>
		{#if data.moved}
			<form method="POST" action="?/note" class="stack">
				<label for="note">Add a note</label>
				<textarea id="note" name="text" rows="3"></textarea>
				<p><button class="ghost" type="submit">Save note</button></p>
			</form>
		{/if}
		{#each data.notes as n (n.id)}
			<div><p class="quiet">{shortDateWords(n.at.toISOString().slice(0, 10))} · {n.by}</p><p>{n.text}</p></div>
		{/each}
		{#if p.notes}
			<div><p class="quiet">From your workbook</p><p>{p.notes}</p></div>
		{/if}
		{#if !data.notes.length && !p.notes}<p class="quiet">No notes yet.</p>{/if}
	</section>

	<section class="card stack" id="file">
		<h2>Everything else on file</h2>
		<p class="quiet">Only organizers see this.</p>
		{#if data.editing}
			<form method="POST" action="?/edit" class="stack">
				{#each data.fields as f (f.key)}
					<label for={`f-${f.key}`}>{f.label}</label>
					<input id={`f-${f.key}`} type="text" name={f.key} value={f.value ?? ''} />
				{/each}
				<div class="row">
					<button class="button" type="submit">Save changes</button>
					<a href={`/people/${encodeURIComponent(data.key)}`}>Cancel</a>
				</div>
			</form>
		{:else}
			<dl>
				{#each data.fields.filter((f) => f.value) as f (f.key)}
					<div class="pair"><dt>{f.label}</dt><dd>{f.value}</dd></div>
				{/each}
				{#if p.ward !== null}<div class="pair"><dt>Ward</dt><dd>{p.ward}</dd></div>{/if}
				{#if data.petitionOn && p.dc_resident !== null}
					<div class="pair"><dt>DC resident</dt><dd>{p.dc_resident ? 'Yes' : 'No'}</dd></div>
				{/if}
				{#if p.ankits_category}<div class="pair"><dt>Category</dt><dd>{p.ankits_category}</dd></div>{/if}
				{#if p.list_year !== null}<div class="pair"><dt>List year</dt><dd>{p.list_year}</dd></div>{/if}
			</dl>
		{/if}
	</section>

	{#if data.availability.length}
		<section class="card stack">
			<h2>When {first} is free</h2>
			<ul>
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

	{#if data.answers.length}
		<section class="card stack">
			<h2>Sign-up answers</h2>
			{#each data.answers as a (a.id)}
				<div>
					<p class="quiet">{a.tab}{a.submitted_on ? ` · ${a.submitted_on}` : ''}</p>
					<ul>
						{#each a.answers as qa (qa.question)}<li><strong>{qa.question}</strong> {qa.answer}</li>{/each}
					</ul>
				</div>
			{/each}
		</section>
	{/if}

	{#if data.originals.length}
		<details class="card">
			<summary>See the original row from your workbook</summary>
			{#each data.originals as o (o.tab + o.row)}
				<p class="quiet">{o.tab} tab, row {o.row}</p>
				<p>{o.cells.filter((c) => c !== null && c !== '').join(' · ')}</p>
			{/each}
		</details>
	{/if}

	{#if data.moved}
		<section class="card stack" id="link">
			<h2>{first}'s own link</h2>
			<p class="quiet">
				With this link {first} sees their shifts, answers reminders and takes open spots. No password. Anyone with
				the link can see {first}'s shifts, so send it only to {first}.
			</p>
			{#if data.link}
				<pre class="copy">{data.link}</pre>
				<div class="row">
					<a class="ghost" href={`/messages/link?person=${encodeURIComponent(data.key)}`}>Write the message with the link</a>
					<form method="POST" action="?/newlink"><button class="ghost" type="submit">Turn this link off and make a new one</button></form>
				</div>
			{:else}
				<form method="POST" action="?/link"><button class="ghost" type="submit">Make {first}'s link</button></form>
			{/if}
		</section>

		<form method="POST" action="?/archive">
			<button class="link" type="submit">Take {first} off the list</button>
		</form>
	{/if}
</main>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	dl {
		margin: 0;
	}
	.pair {
		display: flex;
		gap: 1rem;
		padding: 0.375rem 0;
		border-top: 1px solid #e6e8ed;
	}
	dt {
		flex: 0 0 12rem;
		color: #4a4f5a;
	}
	dd {
		margin: 0;
	}
	h3 {
		margin: 0;
		font-size: 1.125rem;
	}
	button[aria-pressed='true'] {
		border: 2px solid #1d4ed8;
		background: #e8eefb;
		font-weight: 700;
	}
</style>
