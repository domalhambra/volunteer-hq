<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import SheetTag from '../../../lib/components/SheetTag.svelte';
	import { phoneWords, shortDateWords } from '../../../lib/schedule/dates';
	import { actionFrom } from '../../../lib/components/jobLink';
	import { shown } from '../../../lib/pages';
	let { data, form }: PageProps = $props();
	const first = (n: string) => n.split(' ')[0];
	const SHOWN = 4;
	type Row = (typeof data.strong)[number];
</script>

<svelte:head>
	<title>{data.heading} | Volunteer HQ</title>
</svelte:head>

{#snippet person(f: Row)}
	<li class="stack">
		<div>
			<p>
				{#if shown('people', data.frame?.hidden)}<a href={`/people/${encodeURIComponent(f.key)}`}><strong>{f.name}</strong></a>{:else}<strong>{f.name}</strong>{/if}
				{#if f.isNew}<span class="tag new">New</span>{/if}
				{f.reasons.filter((r) => !(f.isNew && r.startsWith('New.'))).join(' · ')}
				{#if f.labels.length}<span class="quiet">· {f.labels.join(', ')}</span>{/if}
			</p>
			<p class="quiet">
				{[f.lastHelped ? `Last helped ${shortDateWords(f.lastHelped)}` : null, f.phone ? phoneWords(f.phone) : null].filter(Boolean).join(' · ')}
			</p>
		</div>
		{#if f.pencilled}
			<p>Tentative. The spot is held for {first(f.name)}.</p>
			{#if data.canAnswer}
				<div class="row">
					<form method="POST" action="?/answer">
						<input type="hidden" name="booking" value={f.pencilled} /><input type="hidden" name="answer" value="yes" />
						<Button variant="row">{first(f.name)} said yes</Button>
					</form>
					<form method="POST" action="?/answer">
						<input type="hidden" name="booking" value={f.pencilled} /><input type="hidden" name="answer" value="no" />
						<Button variant="row">{first(f.name)} said no</Button>
					</form>
				</div>
			{/if}
		{:else if data.shift.open > 0}
			<div class="row">
				<Button variant="row" href={`/refill/ask?shift=${encodeURIComponent(data.key)}&person=${encodeURIComponent(f.key)}`}>Ask {first(f.name)}</Button>
				{#if data.canAnswer}
					<form method="POST" action={actionFrom('?/book', data.from)}>
						<input type="hidden" name="from" value={data.from} />
						<input type="hidden" name="person" value={f.key} /><input type="hidden" name="shift" value={data.key} />
						<Button variant="row">Book {first(f.name)}</Button>
					</form>
				{/if}
			</div>
		{/if}
	</li>
{/snippet}

<main class="wrap narrow">
	<p><a class="back" href={`/schedule?day=${data.shift.date}`}>Back to the day</a></p>
	<h1>{data.heading}</h1>
	<p class="lead">{data.when}</p>
	<p class="quiet">
		{data.opened ?? ''}
		{#if data.onShift.length}
			{#each data.onShift as p (p.key)}
				{p.short} is {p.status}{#if p.sheet}{' '}<SheetTag words={p.sheet.words} tone={p.sheet.tone} />{/if}.{' '}
			{/each}
		{:else}
			{data.state}
		{/if}
	</p>
	<p class="quiet">Ask writes a message to send.{#if data.canAnswer}{' '}Book puts them on the shift because they already said yes.{/if}</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	<section class="paper">
		<div class="plate"><h2>Strong fit</h2><span class="label">{data.strong.length}</span></div>
		<p class="card quiet">Free that weekday at a time that fits, and not booked then.</p>
		<ul class="list">
			{#each data.strong as f (f.key)}{@render person(f)}{:else}<li>Nobody is a strong fit yet.</li>{/each}
		</ul>
	</section>

	<section class="paper">
		<div class="plate"><h2>Could work</h2><span class="label">{data.could.length}</span></div>
		<p class="card quiet">Free that day at another time, or usually goes that day.</p>
		<ul class="list">
			{#each data.could.slice(0, SHOWN) as f (f.key)}{@render person(f)}{:else}<li>Nobody else could work.</li>{/each}
		</ul>
		{#if data.could.length > SHOWN}
			<details>
				<summary>Show {data.could.length - SHOWN} more who could work</summary>
				<ul class="list">
					{#each data.could.slice(SHOWN) as f (f.key)}{@render person(f)}{/each}
				</ul>
			</details>
		{/if}
	</section>

	<details class="paper">
		<summary>Everyone else · {data.other.length}</summary>
		<p class="card quiet">Only the part of town or New matches. People who said Can't help now in the last two weeks come last.</p>
		<ul class="list">
			{#each data.other as f (f.key)}{@render person(f)}{:else}<li>Nobody else.{#if shown('people', data.frame?.hidden)} <a href="/people?show=all">Look through everyone</a>.{/if}</li>{/each}
		</ul>
	</details>

	{#if data.shift.open > 0}
		<details class="paper">
			<summary>Leave this spot open</summary>
			<div class="card">
				<p>{data.moved ? 'The spot already shows as open on the sign-up page, so a volunteer may take it.' : 'The spot stays open.'} </p>
				<form method="POST" action="?/leave">
					<input type="hidden" name="shift" value={data.key} />
					<Button variant="action">Leave it open</Button>
				</form>
			</div>
		</details>
	{/if}
</main>
