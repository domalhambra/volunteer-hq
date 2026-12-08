<script lang="ts">
	/**
	 * One Pipeline board card (spec 8.2, the mockup's `bCard`): its kind and
	 * when, the title, where, the reason, the runner and When and where, the
	 * last call, then its actions. Every action is a form or a link, so it works
	 * without script; Give it to and When and where open in place on the card.
	 * Organizer pages only: a card carries names and phone numbers.
	 */
	import { hrefShown } from '../pages';
	import type { Card, CardAction } from '../schedule/cardShape';
	import { mapsUrl } from '../schedule/maps';

	let { card, from, big = false, hidden }: { card: Card; from: string; big?: boolean; hidden?: readonly string[] | null } = $props();

	const TAG: Record<Card['kind'], string> = {
		drop: 'Drop off',
		collect: 'Blank sheets to collect',
		pick: 'Pick up',
		bring: 'Pick up',
		shift: 'Shift dropped',
		report: 'No report yet'
	};
	const late = $derived(card.column === 'need' && card.stuckDays !== null && card.stuckDays >= 2);
	const run = $derived(card.kind === 'drop' || card.kind === 'pick' || card.kind === 'collect');
	const toShift = $derived(card.place.address ? (card.kind === 'pick' || card.kind === 'bring' ? 'from the shift at ' : run ? 'for the shift at ' : '') : '');
	const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
	/** The When and where box's id, unique on the page. */
	const slug = $derived(card.id.replace(/[^\w-]/g, '-'));
	const field = $derived(`ww-${slug}`);
	const POSTS: Partial<Record<CardAction['kind'], string>> = { done: 'done', fetch: 'fetch', keep: 'keep', gotThem: 'gotthem', hasThem: 'hasthem' };
	/** A one-press action that reads as a key; the rest read as links, as the mockup draws them. */
	const QUIET: CardAction['kind'][] = ['keep', 'people', 'self', 'whenWhere'];
</script>

{#snippet whenWhere(a: CardAction, post: string)}
	<details class="open-in">
		<summary class="linkb">{a.label}</summary>
		<form method="POST" action={`?/${post}`} class="ww">
			<input type="hidden" name="card" value={card.id} />
			<input type="hidden" name="from" value={from} />
			<label for={field}>When and where?</label>
			<input id={field} name="when" type="text" maxlength="200" placeholder="Mon 9 am, at Sam's door" value={card.whenWhere ?? ''} />
			<div class="acts"><button class="key key-action">Save</button><a class="linkb" href={from} data-sveltekit-preload-data="off">Never mind</a></div>
		</form>
	</details>
{/snippet}

<article class="bcard" class:late class:big id={`card-${slug}`}>
	<div class="top"><span class="tag {card.kind}">{TAG[card.kind]}</span><span class="quiet">{card.when}</span></div>
	<h3>{card.title}</h3>
	<p class="bwhere">
		{#if card.place.part}<strong>{card.place.part}</strong>{' · '}{/if}{toShift}{card.place.name}{#if card.place.address}, {card.place.address}{' · '}<a
				href={mapsUrl(card.place.address)}>Open in maps</a
			>{/if}
	</p>
	{#if card.column === 'need' && card.why}<p class="why">{card.why}</p>{/if}
	{#if run || card.lastCall}
		<div class="meta">
			{#if run}
				{#if card.runner}<span>Runner: <strong>{card.runner}</strong></span>{:else}<span>No runner yet</span>{/if}
				{#if card.runner && card.whenWhere}
					<span>When and where: <strong>{card.whenWhere}</strong></span>
				{:else if card.runner && card.stuckDays !== null}
					<span class:late>No when and where yet, {plural(card.stuckDays, 'day')}</span>
				{/if}
			{/if}
			{#if card.lastCall}<span class="quiet">Last call, from People: {card.lastCall}</span>{/if}
		</div>
	{/if}
	{#if card.actions.length}
		<div class="acts">
			{#each card.actions as a (a.kind + a.label)}
				{#if a.kind === 'call'}
					<a class="key key-action" href={`tel:${a.tel}`}>{a.label}</a>
				{:else if a.kind === 'people'}
					{#if hrefShown(a.href, hidden)}<a class="linkb" href={a.href}>{a.label}</a>{/if}
				{:else if a.kind === 'give'}
					<details class="open-in">
						<summary class="key key-action">{a.label}</summary>
						<form method="POST" action="?/give" class="pickrun">
							<input type="hidden" name="card" value={card.id} />
							<input type="hidden" name="from" value={from} />
							<p><strong>Give it to</strong></p>
							<div class="row">
								{#each a.choices as c (c.kind + c.who)}<button class="key key-row" name="choice" value={`${c.kind}:${c.who}`}>{c.label}</button>{/each}
							</div>
							<a class="linkb" href={from} data-sveltekit-preload-data="off">Never mind</a>
						</form>
					</details>
				{:else if a.kind === 'self'}
					{@render whenWhere(a, 'self')}
				{:else if a.kind === 'whenWhere'}
					{@render whenWhere(a, 'whenwhere')}
				{:else}
					<form method="POST" action={`?/${POSTS[a.kind]}`}>
						<input type="hidden" name="card" value={card.id} />
						<input type="hidden" name="from" value={from} />
						<button class={QUIET.includes(a.kind) ? 'linkb' : 'key key-action'}>{a.label}</button>
					</form>
				{/if}
			{/each}
		</div>
	{/if}
</article>

<style>
	.bcard {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		background: var(--paper);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		color: var(--text);
	}
	.bcard.late {
		border-left: 6px solid var(--danger-fill);
	}
	.bcard p {
		margin: 0;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-3);
	}
	.tag {
		border: 1px solid var(--section-300);
		background: var(--section-100);
		color: var(--section-800);
	}
	.tag.drop,
	.tag.collect {
		color: var(--link-hover);
		background: var(--azurite-wash);
		border-color: var(--accent-fill);
	}
	.tag.pick,
	.tag.bring {
		color: var(--limonite-ink);
		background: var(--limonite-wash);
		border-color: var(--limonite-fill);
	}
	h3 {
		margin: 0;
		font-size: var(--fs-h2);
		color: var(--text-strong);
	}
	.bwhere strong {
		color: var(--text-strong);
	}
	.why {
		color: var(--text-strong);
	}
	.meta {
		display: flex;
		flex-direction: column;
		gap: 0;
	}
	.meta .late {
		color: var(--danger);
		font-weight: 700;
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.acts form {
		margin: 0;
	}
	/* Give it to and When and where open in place, on a line of their own. */
	.open-in[open] {
		flex-basis: 100%;
	}
	.open-in > summary {
		width: fit-content;
	}
	.open-in > summary::-webkit-details-marker {
		display: none;
	}
	/* A link opens in place, as the mockup draws it: no caret. */
	.open-in > summary.linkb::after {
		content: none;
	}
	.pickrun,
	.ww {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin-top: var(--space-2);
		padding: var(--space-2);
		border: 1px dashed var(--section-600);
		border-radius: var(--radius);
	}
	.pickrun .row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.ww input[type='text'] {
		width: 100%;
	}
	/* The mockup's link-styled buttons: plain, underlined, in the link colour, 36px tall. */
	.linkb,
	.open-in > summary.linkb {
		display: inline-flex;
		align-items: center;
		align-self: flex-start;
		min-height: var(--control-min);
		padding: 0;
		border: 0;
		background: none;
		box-shadow: none;
		font: inherit;
		color: var(--link);
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
		list-style: none;
	}
	.linkb:hover {
		color: var(--link-hover);
	}
	/* Highlights draws the one card full width and larger. */
	.big {
		padding: var(--space-4);
	}
	.big h3 {
		font-size: var(--fs-title);
	}
</style>
