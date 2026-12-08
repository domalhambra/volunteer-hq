<script lang="ts">
	/**
	 * Highlights (spec 8.3, the mockup's `highHTML` and `hcardHTML`): the
	 * waiting things as a few large sentences, nothing to edit, one key that
	 * shows the waiting cards one at a time, the organizer's own runs, and the
	 * way to the full Pipeline. No stop key, so it stays plain.
	 */
	import type { Card } from '../schedule/cardShape';
	import BoardCard from './BoardCard.svelte';
	import Button from './Button.svelte';

	type Sentence = { bold: string; rest: string };
	type Props = {
		name: string;
		today: { lines: Sentence[]; signed: number; waiting: number };
		mine: { day: string; what: string; whenWhere: string }[];
		card: { n: number; of: number; card: Card | null; next: number | null } | null;
		savedLine: string | null;
		/** Where this visit opened, carried so switching back says nothing. */
		opened: 'highlights' | 'board';
		boardHref: string;
		from: string;
		hidden?: readonly string[] | null;
	};
	let { name, today, mine, card, savedLine, opened, boardHref, from, hidden }: Props = $props();

	const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
	/** Every link here carries `?view=`, which saves the view: never preloaded on hover (I1). */
	const home = $derived(`/pipeline?view=highlights&opened=${opened}`);
	const cardHref = (n: number) => `/pipeline?view=highlights&card=${n}&opened=${opened}`;
</script>

{#if card}
	<p><a class="linkb" href={home} data-sveltekit-preload-data="off">Back to highlights</a></p>
	{#if card.card}
		<p class="quiet">{card.n} of {card.of} waiting</p>
		<div class="hcard"><BoardCard card={card.card} {from} {hidden} big /></div>
		<p><a class="key key-row" href={cardHref(card.n + 1)} data-sveltekit-preload-data="off">{card.n < card.of ? 'Skip, show the next one' : 'Skip this one'}</a></p>
	{:else}
		<h1>That's all of them</h1>
		<p class="lead-big">
			{#if card.of}
				{plural(card.of, 'thing')} you skipped {card.of === 1 ? 'is' : 'are'} still waiting, for later or for someone else.
			{:else}
				Nothing else is waiting on you.
			{/if}
		</p>
		<p><Button variant="row" href={home} preload="off">Back to highlights</Button></p>
	{/if}
{:else}
	<h1>Hi {name}</h1>
	{#if savedLine}<p class="quiet">{savedLine}</p>{/if}
	<section class="hl" aria-labelledby="hl-today">
		<h2 id="hl-today">Sheets today</h2>
		{#if today.waiting}
			<ul>
				{#each today.lines as l (l.bold + l.rest)}<li><b>{l.bold}</b> {l.rest}</li>{/each}
			</ul>
		{:else}
			<p>Nothing is waiting on you.</p>
		{/if}
		{#if today.signed}<p class="good"><b>{plural(today.signed, 'signed sheet')}</b> came back this week.</p>{/if}
		{#if today.waiting}
			<p><Button variant="primary" href={cardHref(1)} preload="off">Show me the first one</Button></p>
			<p class="quiet">{plural(today.waiting, 'thing')} waiting. You see one at a time.</p>
		{/if}
	</section>
	{#if mine.length}
		<section class="hl mine" aria-labelledby="hl-mine">
			<h2 id="hl-mine">Your runs</h2>
			<ul>
				{#each mine as r (r.day + r.what)}<li><b>{r.day}</b>: {r.what}<br /><span class="quiet">{r.whenWhere}</span></li>{/each}
			</ul>
		</section>
	{/if}
	<p><a class="linkb" href={boardHref} data-sveltekit-preload-data="off">See the full Pipeline</a></p>
{/if}

<style>
	h1 {
		margin: 0 0 var(--space-2);
	}
	.hl {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		max-width: 48rem;
		margin-top: var(--space-4);
		padding: var(--space-4);
		background: var(--paper);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		color: var(--text);
	}
	.hl h2,
	.hl p {
		margin: 0;
	}
	.hl ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.hl li {
		font-size: var(--fs-h2);
		line-height: 1.35;
		padding-left: var(--space-3);
		border-left: 4px solid var(--limonite-fill);
	}
	.hl.mine li {
		border-left-color: var(--accent-fill);
	}
	.hl b {
		color: var(--text-strong);
	}
	.good {
		font-size: var(--fs-h2);
		color: var(--success);
		padding-left: var(--space-3);
		border-left: 4px solid var(--success-fill);
	}
	.hl .good b {
		color: var(--success);
	}
	.lead-big {
		font-size: var(--fs-h2);
	}
	.hcard {
		max-width: 48rem;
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
</style>
