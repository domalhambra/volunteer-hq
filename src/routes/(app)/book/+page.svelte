<script lang="ts">
	import type { PageProps } from './$types';
	import Marks from '../../../lib/components/Marks.svelte';
	import { dateWords, timeWords, whenWords } from '../../../lib/schedule/dates';
	let { data, form }: PageProps = $props();
	const keep = (extra: Record<string, string>) => {
		const p = new URLSearchParams();
		if (data.person) p.set('person', data.person.key);
		if (data.moving) p.set('move', data.moving);
		for (const [k, v] of Object.entries(extra)) p.set(k, v);
		return `/book?${p.toString()}`;
	};
	const first = $derived(data.person?.name.split(' ')[0] ?? '');
	const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
</script>

<svelte:head>
	<title>Put someone somewhere | Volunteer HQ</title>
</svelte:head>

<main>
	<p><a href="/schedule">Back to the schedule</a></p>
	<h1>{data.moving ? 'Move someone' : 'Put someone somewhere'}</h1>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if !data.person}
		<section class="card stack">
			<h2>Who?</h2>
			<form method="GET" class="row">
				{#if data.fixedShift}<input type="hidden" name="shift" value={data.fixedShift.key} />{/if}
				<label for="q">Type a few letters of the name</label>
				<input id="q" type="search" name="q" value={data.q} style="flex: 1 1 14rem" />
				<button class="ghost" type="submit">Find</button>
			</form>
			<ul class="plain">
				{#each data.people as p (p.key)}
					<li>
						<a class="ghost pick" href={keep({ person: p.key, ...(data.fixedShift ? { shift: data.fixedShift.key } : {}) })}>
							<span><strong>{p.name}</strong>{#if p.line}<br /><span class="hint">{p.line}</span>{/if}</span>
						</a>
					</li>
				{:else}
					<li class="quiet">Nobody matches. <a href="/people/new">Add a person</a>.</li>
				{/each}
			</ul>
		</section>
	{:else}
		<section class="card row">
			<p style="flex: 1 1 16rem">
				<span class="quiet">Who?</span><br /><strong>{data.person.name}</strong>
				{#if data.person.usual || data.person.labels.length}
					<br /><span class="quiet">Good to know: {[data.person.usual, ...data.person.labels].filter(Boolean).join(' · ')}</span>
				{/if}
			</p>
			{#if !data.moving}<a class="ghost" href={data.fixedShift ? `/book?shift=${encodeURIComponent(data.fixedShift.key)}` : '/book'}>Change</a>{/if}
		</section>

		{#if data.fixedShift}
			{@const s = data.fixedShift}
			<form method="POST" action="?/book" class="card stack">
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
					<label class="choice"><input type="checkbox" name="plusone" value="1" />{first} is bringing one more person (+1)</label>
				{/if}
				<p><button class="button" type="submit">{data.moving ? `Move ${first} here` : 'Book'}</button></p>
				<p class="quiet">Nothing is saved until you tap {data.moving ? 'Move' : 'Book'}.</p>
			</form>
		{:else if !data.placeKey}
			<section class="card stack">
				<h2>Where?</h2>
				<form method="GET" class="row">
					<input type="hidden" name="person" value={data.person.key} />
					{#if data.moving}<input type="hidden" name="move" value={data.moving} />{/if}
					<label for="wq">Type a few letters</label>
					<input id="wq" type="search" name="wq" value={data.wq} style="flex: 1 1 14rem" />
					<button class="ghost" type="submit">Find</button>
				</form>
				<ul class="plain">
					{#each data.places as p (p.key)}
						<li>
							<a class="ghost pick" href={keep({ place: p.key })}><span><strong>{p.name}</strong><br /><span class="hint">{p.line}</span></span></a>
						</li>
					{:else}
						<li class="quiet">No place matches. <a href="/places/new">Add a place</a>.</li>
					{/each}
				</ul>
			</section>
		{:else}
			<section class="card row">
				<p style="flex: 1 1 16rem"><span class="quiet">Where?</span><br /><strong>{data.placeName}</strong></p>
				<a class="ghost" href={keep({})}>Change</a>
			</section>
			<form method="POST" action="?/book" class="card stack">
				<input type="hidden" name="person" value={data.person.key} />
				{#if data.moving}<input type="hidden" name="move" value={data.moving} />{/if}
				<fieldset>
					<legend>When?</legend>
					{#each data.shifts as s (s.key)}
						<label class="choice when">
							<input type="radio" name="shift" value={s.key} disabled={s.open === 0} />
							<span>{['today', 'tomorrow'].includes(whenWords(s.date, data.today)) ? `${cap(whenWords(s.date, data.today))}, ` : ''}{dateWords(s.date)}, {timeWords(s.start, s.end)} · {s.open === 0 ? 'full' : `${s.open} open`}</span>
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
					<label class="choice"><input type="checkbox" name="plusone" value="1" />{first} is bringing one more person (+1)</label>
				{/if}
				<p><button class="button" type="submit">{data.moving ? `Move ${first}` : 'Book'}</button></p>
				<p class="quiet">Nothing is saved until you tap {data.moving ? 'Move' : 'Book'}.</p>
			</form>
		{/if}
	{/if}
</main>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.pick {
		width: 100%;
		box-sizing: border-box;
		min-height: 3.5rem;
		padding: 0.5rem 1rem;
	}
	.hint {
		font-size: 1rem;
		font-weight: 400;
		color: #4a4f5a;
	}
	.when {
		flex-basis: 100%;
	}
</style>
