<script lang="ts">
	import type { ShiftView } from '../server/app/schedule';
	import { daysBetween, timeWords } from '../schedule/dates';
	import { personWords } from '../schedule/personWords';
	import Button from './Button.svelte';
	import Marks from './Marks.svelte';

	// One place on one day as a compact row (audit row 4): where and when, the
	// marks, then each person with fuller words, then the open spots as one line.
	let {
		shift,
		organizer,
		moved,
		today,
		zone = 'UTC'
	}: { shift: ShiftView; organizer: boolean; moved: boolean; today: string; zone?: string } = $props();

	/** Booked, not yet confirmed, and the shift is within 2 days: the Home tab's Check in. */
	const checkIn = (p: { state: string; shiftDate: string }) => p.state === 'booked' && daysBetween(today, p.shiftDate) >= 0 && daysBetween(today, p.shiftDate) <= 2;
	const booked = $derived(shift.people.filter((p) => p.state !== 'pencilled').length);
	const pencilled = $derived(shift.people.filter((p) => p.state === 'pencilled').length);
	const filled = $derived(shift.spots - shift.open);
	const first = (short: string) => short.split(' ')[0];
	const back = $derived(`/schedule?day=${shift.date}`);
</script>

<li class="shift" id={`shift-${shift.key}`}>
	<div class="shift-where">
		<h2>{shift.where.name}</h2>
		<p class="quiet">
			{timeWords(shift.start, shift.end)}{shift.where.kind === 'event' ? ' · One-time event' : ''}{shift.where.private
				? ' · Private'
				: ''}
		</p>
	</div>
	<div class="shift-fill">
		<Marks {booked} {pencilled} open={shift.open} />
		<span class:lateness={shift.open > 0}>
			{shift.open === 0 ? `Full: ${filled} of ${shift.spots}` : `${filled} of ${shift.spots} spots filled`}
		</span>
	</div>
	<ul class="shift-people">
		{#each shift.people as p (p.bookingKey)}
			<li class="person">
				<span class="who">
					<span class="dot" class:dashed={p.state === 'pencilled'} aria-hidden="true"></span>
					{#if organizer}
						<a href={`/people/${encodeURIComponent(p.personKey)}`}><strong>{p.name}</strong></a>
					{:else}
						<strong>{p.short}</strong>
					{/if}
					{#if p.plusOne}<span class="plus" title="Bringing one more person">+1</span>{/if}
					<span class="state">{personWords(p, today, zone)}</span>
					{#if organizer && checkIn(p)}<span class="pill act">Check in</span>{/if}
				</span>
				{#if organizer && moved}
					<details class="change">
						<summary class="key key-row">Change</summary>
						<div class="row">
							{#if p.state === 'booked'}
								<form method="POST" action="/book?/confirm">
									<input type="hidden" name="booking" value={p.bookingKey} /><input type="hidden" name="back" value={back} />
									<Button variant="row">{first(p.short)} is coming</Button>
								</form>
							{/if}
							<Button variant="row" href={`/book?person=${encodeURIComponent(p.personKey)}&move=${encodeURIComponent(p.bookingKey)}`}>Move to another shift</Button>
							<form method="POST" action={p.plusOne ? '/book?/noplusone' : '/book?/plusone'}>
								<input type="hidden" name="booking" value={p.bookingKey} /><input type="hidden" name="back" value={back} />
								<Button variant="row">{p.plusOne ? 'No +1' : 'Bringing +1'}</Button>
							</form>
							<form method="POST" action={p.state === 'pencilled' ? '/book?/no' : '/book?/cancel'}>
								<input type="hidden" name="booking" value={p.bookingKey} /><input type="hidden" name="back" value={back} />
								<Button variant="row">{first(p.short)} can't make it</Button>
							</form>
						</div>
					</details>
				{/if}
				{#if organizer && moved && p.state === 'pencilled'}
					<span class="row">
						<form method="POST" action="/book?/yes">
							<input type="hidden" name="booking" value={p.bookingKey} />
							<input type="hidden" name="back" value={back} />
							<Button variant="row">{first(p.short)} said yes</Button>
						</form>
						<form method="POST" action="/book?/no">
							<input type="hidden" name="booking" value={p.bookingKey} />
							<input type="hidden" name="back" value={back} />
							<Button variant="row">{first(p.short)} said no</Button>
						</form>
					</span>
				{/if}
			</li>
		{/each}
		{#if shift.open > 0}
			<li class="person">
				<span class="who">
					<span class="dot ring" aria-hidden="true"></span>
					<span>{shift.open === 1 ? 'Open spot' : `${shift.open} open spots`}</span>
				</span>
				{#if organizer && moved}
					<Button variant="row" href={`/book?shift=${encodeURIComponent(shift.key)}`}>Put someone here</Button>
				{:else if organizer}
					<Button variant="row" href={`/refill?shift=${encodeURIComponent(shift.key)}`}>Who could fill it</Button>
				{/if}
			</li>
		{/if}
	</ul>
</li>

<style>
	.shift {
		display: grid;
		grid-template-columns: minmax(0, 15rem) 13rem minmax(0, 1fr);
		gap: var(--space-2) var(--gap-row);
		align-items: start;
	}
	h2 {
		font-size: var(--fs-body);
		line-height: var(--lh-tight);
	}
	.shift-fill {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.shift-people {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: 0;
	}
	.person {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--gap-item);
	}
	.change {
		display: inline-block;
	}
	.change[open] {
		display: block;
		flex-basis: 100%;
	}
	.change[open] > .row {
		margin-top: var(--space-2);
	}
	.change > summary {
		list-style: none;
		min-height: var(--control-min);
		color: var(--text-strong);
	}
	.change > summary::-webkit-details-marker {
		display: none;
	}
	@media (max-width: 899px) {
		.shift {
			grid-template-columns: 1fr;
		}
	}
</style>
