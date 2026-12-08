<script lang="ts">
	import type { PlaceDay } from '../schedule/byPlace';
	import { timeWords } from '../schedule/dates';
	import { placeAnchor } from '../schedule/placeAnchor';
	import { statusWord } from '../schedule/personWords';
	import Button from './Button.svelte';
	import SheetTag from './SheetTag.svelte';
	import { withFrom } from './jobLink';
	import StopDisc from './StopDisc.svelte';

	// One place on one day as a card: the place, then a line per time slot (the
	// time, how full, Put someone here), then the people in two columns. Each
	// person has a status word and one Change menu holding what they can do now.
	// `moved` is appEdits (Coming, Move, +1); `canAnswer` is canChange (the answers).
	let {
		place,
		organizer,
		moved,
		canAnswer,
		today,
		zone = 'UTC',
		from,
		stops = {},
		showPeople = true
	}: {
		place: PlaceDay;
		organizer: boolean;
		moved: boolean;
		canAnswer: boolean;
		today: string;
		zone?: string;
		from?: string;
		/** Each person's stop, for the marker beside the name (Task 15). */
		stops?: Record<string, { n: number; name: string }>;
		showPeople?: boolean;
	} = $props();

	const first = (short: string) => short.split(' ')[0];
	const WORD_CLASS = { Confirmed: 'tag ok', Tentative: 'tag', Booked: 'tag', New: 'tag new' } as const;
	/** Whether a person has anything to put in their Change menu in this mode. */
	const hasMenu = (state: string) => canAnswer && (moved || state === 'pencilled' || state === 'booked' || state === 'confirmed');
</script>

<section class="place" id={placeAnchor(place.placeKey)} aria-label={place.name}>
	<header>
		<h2>{place.name}</h2>
		<span class="quiet">{place.area ? `${place.area} · ` : ''}{place.filled} of {place.spots} filled</span>
	</header>
	{#each place.slots as slot (slot.key)}
		{@const back = `/schedule?day=${slot.date}`}
		<div class="slot">
			<div class="slot-head">
				<strong class="when">{timeWords(slot.start, slot.end)}{slot.where.kind === 'event' ? ' · One-time event' : ''}{slot.where.private ? ' · Private' : ''}</strong>
				<span class="grow">{slot.spots - slot.open} of {slot.spots}</span>
				{#if slot.open > 0}
					<span class="lateness">{slot.open} open</span>
					{#if organizer && canAnswer}
						<Button variant="row" href={withFrom(`/book?shift=${encodeURIComponent(slot.key)}`, from ?? back)} job>Put someone here</Button>
					{:else if organizer}
						<Button variant="row" href={withFrom(`/refill?shift=${encodeURIComponent(slot.key)}`, from ?? back)} job>Who could fill it</Button>
					{/if}
				{:else}
					<span class="tag ok">Full</span>
				{/if}
			</div>
			{#if slot.people.length}
				<ul class="people">
					{#each slot.people as p (p.bookingKey)}
						{@const word = statusWord(p, today, zone)}
						<li>
							<span class="grow">
								{#if organizer && stops[p.personKey]}<StopDisc n={stops[p.personKey].n} name={stops[p.personKey].name} sm />{/if}
								{#if organizer && showPeople}<a href={`/people/${encodeURIComponent(p.personKey)}`}>{p.name}</a>{:else if organizer}{p.name}{:else}{p.short}{/if}
								{#if p.plusOne}<span class="plus" title="Bringing one more person">+1</span>{/if}
								{#if p.buddy}<span class="quiet">with {p.buddy}</span>{:else if p.wantsBuddy}<span class="quiet">wants a buddy</span>{/if}
							</span>
							{#if word === 'No reply' && organizer && showPeople}
								<a class="key key-action reach" href={withFrom(`/people/${encodeURIComponent(p.personKey)}/call`, from ?? back)} data-job>
									<span class="lamp" aria-hidden="true"></span><span class="reach-word">No reply</span> · Call{' '}<span class="sr">or text {p.name}</span>
								</a>
							{:else if word === 'No reply'}
								<span class="tag alert">No reply</span>
							{:else}
								<span class={WORD_CLASS[word]}>{word}</span>
							{/if}
							{#if organizer && p.sheet}<SheetTag words={p.sheet.words} tone={p.sheet.tone} />{/if}
							{#if organizer && hasMenu(p.state)}
								<details class="menu">
									<summary class="key key-row">Change{' '}<span class="sr">{p.name}</span></summary>
									<div>
										{#if p.state === 'pencilled'}
											{@render answer('yes', p, `${first(p.short)} said yes`, back)}
											{@render answer('no', p, `${first(p.short)} said no`, back)}
										{:else}
											{#if p.state === 'booked' && moved}{@render answer('confirm', p, `${first(p.short)} is coming`, back)}{/if}
											{@render answer('cancel', p, `${first(p.short)} can't make it`, back)}
										{/if}
										{#if moved}
											<Button variant="row" href={withFrom(`/book?person=${encodeURIComponent(p.personKey)}&move=${encodeURIComponent(p.bookingKey)}`, from ?? back)} job>Move to another shift</Button>
											{@render answer(p.plusOne ? 'noplusone' : 'plusone', p, p.plusOne ? 'No +1' : 'Bringing +1', back)}
										{/if}
									</div>
								</details>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/each}
</section>

{#snippet answer(action: string, p: { bookingKey: string }, label: string, back: string)}
	<form method="POST" action={`/book?/${action}`}>
		<input type="hidden" name="booking" value={p.bookingKey} />
		<input type="hidden" name="back" value={back} />
		<Button variant="row">{label}</Button>
	</form>
{/snippet}

<style>
	.place {
		background: var(--paper);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
	}
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-3);
		padding: var(--space-3) var(--space-4);
		background-color: var(--metal-lo);
		background-image: var(--metal);
		border-bottom: 1px solid var(--rule);
		border-radius: var(--radius) var(--radius) 0 0;
	}
	h2 {
		font-size: var(--fs-h2);
		line-height: var(--lh-tight);
	}
	.slot {
		padding: var(--space-2) var(--space-4) var(--space-3);
		border-top: 1px solid var(--rule);
	}
	.slot:first-of-type {
		border-top: 0;
	}
	.slot-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		min-height: var(--control-h);
	}
	.when {
		min-width: 9em;
	}
	.people {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0 var(--gap-row);
	}
	.people > li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-h);
		border-top: 1px solid var(--rule);
	}
	.menu > summary {
		min-height: var(--control-min);
	}
	.reach {
		white-space: nowrap;
	}
	.lamp {
		flex: none;
		width: var(--space-2);
		height: var(--space-2);
		border-radius: 50%;
		background: var(--danger-fill);
		box-shadow: 0 0 0 var(--space-1) var(--danger-wash);
	}
	.reach-word {
		color: var(--danger);
	}
	@media (min-width: 900px) {
		.people {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		}
	}
</style>
