<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import Marks from '../../../lib/components/Marks.svelte';
	import { dateWords, timeWords, whenWords } from '../../../lib/schedule/dates';
	import { priorityPrefix } from '../../../lib/schedule/priorities';
	import { actionFrom } from '../../../lib/components/jobLink';
	import { shown } from '../../../lib/pages';
	let { data, form }: PageProps = $props();
	const keep = (extra: Record<string, string>) => {
		const p = new URLSearchParams();
		if (data.person) p.set('person', data.person.key);
		if (data.moving) p.set('move', data.moving);
		if (data.from) p.set('from', data.from);
		for (const [k, v] of Object.entries(extra)) p.set(k, v);
		return `/book?${p.toString()}`;
	};
	/** Change who: the same shift, or a fresh start, and the way back to where the job began. */
	const changeHref = $derived.by(() => {
		const p = new URLSearchParams();
		if (data.fixedShift) p.set('shift', data.fixedShift.key);
		if (data.from) p.set('from', data.from);
		const qs = p.toString();
		return qs ? `/book?${qs}` : '/book';
	});
	const first = $derived(data.person?.name.split(' ')[0] ?? '');
	const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
</script>

<svelte:head>
	<title>Put someone somewhere | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href="/schedule">Back to the schedule</a></p>
	<h1>{data.moving ? 'Move someone' : 'Put someone somewhere'}</h1>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if !data.person}
		<section class="paper">
			<div class="plate"><h2>Who?</h2></div>
			<div class="card">
				<form method="GET" class="row">
					{#if data.from}<input type="hidden" name="from" value={data.from} />{/if}
					{#if data.fixedShift}<input type="hidden" name="shift" value={data.fixedShift.key} />{/if}
					<label for="q">Type a few letters of the name</label>
					<input id="q" type="search" name="q" value={data.q} class="grow" />
					<Button variant="action">Find</Button>
				</form>
				<ul class="plain">
					{#each data.people as p (p.key)}
						<li>
							<a class="pick" href={keep({ person: p.key, ...(data.fixedShift ? { shift: data.fixedShift.key } : {}) })}>
								<strong>{p.name}</strong>{#if p.line}<span class="quiet">{p.line}</span>{/if}
							</a>
						</li>
					{:else}
						<li class="quiet">Nobody matches.{#if shown('people', data.frame?.hidden)} <a href="/people/new">Add a person</a>.{/if}</li>
					{/each}
				</ul>
			</div>
		</section>
	{:else}
		<section class="paper card row">
			<p class="grow">
				<span class="quiet">Who?</span><br /><strong>{data.person.name}</strong>
				{#if data.person.usual || data.person.labels.length}
					<br /><span class="quiet">Good to know: {[data.person.usual, ...data.person.labels].filter(Boolean).join(' · ')}</span>
				{/if}
			</p>
			{#if !data.moving}<Button variant="row" href={changeHref}>Change</Button>{/if}
		</section>

		{#if data.fixedShift}
			{@const s = data.fixedShift}
			<form method="POST" action={actionFrom('?/book', data.from)} class="paper card">
				<input type="hidden" name="from" value={data.from} />
				<input type="hidden" name="person" value={data.person.key} />
				<input type="hidden" name="shift" value={s.key} />
				{#if data.moving}<input type="hidden" name="move" value={data.moving} />{/if}
				<p><span class="quiet">Where and when?</span><br /><strong>{s.where.name}</strong>, {dateWords(s.date)}, {timeWords(s.start, s.end)}</p>
				<Marks booked={s.people.filter((p) => p.state !== 'pencilled').length} pencilled={s.people.filter((p) => p.state === 'pencilled').length} open={s.open} />
				{#if !data.moving}
					<fieldset>
						<legend>Did {first} say yes?</legend>
						<label class="choice"><input type="radio" name="how" value="book" checked />Yes. Book {first}</label>
						<label class="choice"><input type="radio" name="how" value="pencil" />Not yet. Pencil {first} in</label>
					</fieldset>
					{#if data.moved}<label class="choice"><input type="checkbox" name="plusone" value="1" />{first} is bringing one more person (+1)</label>{/if}
				{/if}
				<p><Button variant="primary">{data.moving ? `Move ${first} here` : 'Book'}</Button></p>
				<p class="quiet">Nothing is saved until you tap {data.moving ? 'Move' : 'Book'}.</p>
			</form>
		{:else if !data.placeKey}
			{#if data.fits.length}
				<section class="paper">
					<div class="plate"><h2>Open spots that fit {first}</h2></div>
					<div class="card">
						<ul class="plain">
							{#each data.fits as f (f.shiftKey)}
								<li>
									<a class="pick" href={keep({ shift: f.shiftKey })}>
										<strong>{priorityPrefix(f.priority)}{f.where}, {dateWords(f.date)}, {timeWords(f.start, f.end)} · {f.open} open</strong>
										<span class="quiet">{f.reasons.join(' · ')}</span>
									</a>
								</li>
							{/each}
						</ul>
					</div>
				</section>
			{/if}
			<section class="paper">
				<div class="plate"><h2>Where?</h2></div>
				<div class="card">
					<form method="GET" class="row">
						{#if data.from}<input type="hidden" name="from" value={data.from} />{/if}
						<input type="hidden" name="person" value={data.person.key} />
						{#if data.moving}<input type="hidden" name="move" value={data.moving} />{/if}
						<label for="wq">Type a few letters</label>
						<input id="wq" type="search" name="wq" value={data.wq} class="grow" />
						<Button variant="action">Find</Button>
					</form>
					<ul class="plain">
						{#each data.places as p (p.key)}
							<li>
								<a class="pick" href={keep({ place: p.key })}><strong>{p.name}</strong><span class="quiet">{p.line}</span></a>
							</li>
						{:else}
							<li class="quiet">No place matches.{#if shown('places', data.frame?.hidden)} <a href="/places/new">Add a place</a>.{/if}</li>
						{/each}
					</ul>
				</div>
			</section>
		{:else}
			<section class="paper card row">
				<p class="grow"><span class="quiet">Where?</span><br /><strong>{data.placeName}</strong></p>
				<Button variant="row" href={keep({})}>Change</Button>
			</section>
			<form method="POST" action={actionFrom('?/book', data.from)} class="paper card">
				<input type="hidden" name="from" value={data.from} />
				<input type="hidden" name="person" value={data.person.key} />
				{#if data.moving}<input type="hidden" name="move" value={data.moving} />{/if}
				<fieldset>
					<legend>When?</legend>
					{#each data.shifts as s (s.key)}
						<label class="choice when">
							<input type="radio" name="shift" value={s.key} disabled={s.open === 0} />
							<span>{['today', 'tomorrow'].includes(whenWords(s.date, data.today)) ? `${cap(whenWords(s.date, data.today))}, ` : ''}{dateWords(s.date)}, {timeWords(s.start, s.end)} · {s.open === 0 ? 'full' : `${s.open} open`}{s.reasons.length ? ` · ${s.reasons.join(' · ')}` : ''}</span>
						</label>
					{:else}
						<p class="quiet">No shifts there in the next 4 weeks.</p>
					{/each}
				</fieldset>
				{#if !data.moving}
					<fieldset>
						<legend>Did {first} say yes?</legend>
						<label class="choice"><input type="radio" name="how" value="book" checked />Yes. Book {first}</label>
						<label class="choice"><input type="radio" name="how" value="pencil" />Not yet. Pencil {first} in</label>
					</fieldset>
					{#if data.moved}<label class="choice"><input type="checkbox" name="plusone" value="1" />{first} is bringing one more person (+1)</label>{/if}
				{/if}
				<p><Button variant="primary">{data.moving ? `Move ${first}` : 'Book'}</Button></p>
				<p class="quiet">Nothing is saved until you tap {data.moving ? 'Move' : 'Book'}.</p>
			</form>
		{/if}
	{/if}
</main>

<style>
	/* A pick is a whole row to tap: name, then its line. */
	.pick {
		display: flex;
		flex-direction: column;
		justify-content: center;
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		background: var(--paper);
		border: 1px solid var(--control-edge);
		border-radius: var(--radius);
		color: var(--text-strong);
		text-decoration: none;
	}
	.pick:hover {
		background: var(--section-050);
		color: var(--text-strong);
	}
	.when {
		flex-basis: 100%;
	}
</style>
