<script lang="ts">
	import type { ShiftView } from '../server/app/schedule';
	import { timeWords } from '../schedule/dates';
	import Marks from './Marks.svelte';

	let {
		shift,
		organizer,
		moved
	}: { shift: ShiftView; organizer: boolean; moved: boolean } = $props();

	const booked = $derived(shift.people.filter((p) => p.state !== 'pencilled').length);
	const pencilled = $derived(shift.people.filter((p) => p.state === 'pencilled').length);
	const filled = $derived(shift.spots - shift.open);
	const first = (short: string) => short.split(' ')[0];
</script>

<article class="card shift" id={`shift-${shift.key}`}>
	<div>
		<h2>{shift.where.name}</h2>
		<p class="quiet">
			{timeWords(shift.start, shift.end)}{shift.where.kind === 'event' ? ' · One-time event' : ''}{shift.where.private
				? ' · Private'
				: ''}
		</p>
	</div>
	<div class="row">
		<Marks {booked} {pencilled} open={shift.open} />
		<p class="pill" class:gap={shift.open > 0}>
			{shift.open === 0 ? `Full: ${filled} of ${shift.spots}` : `${filled} of ${shift.spots} spots filled`}
		</p>
	</div>
	<ul class="plain">
		{#each shift.people as p (p.bookingKey)}
			<li class="who" class:pencil={p.state === 'pencilled'}>
				<span>
					{#if organizer}
						<a href={`/people/${encodeURIComponent(p.personKey)}`}><strong>{p.name}</strong></a>
					{:else}
						<strong>{p.short}</strong>
					{/if}
					{#if p.plusOne}<span class="plus" title="Bringing one more person">+1</span>{/if}
				</span>
				<span>
					{#if p.state === 'confirmed'}Confirmed{:else if p.state === 'booked'}Booked{:else}Pencilled in{/if}
				</span>
				{#if organizer && moved && p.state === 'pencilled'}
					<span class="row">
						<form method="POST" action="/book?/yes">
							<input type="hidden" name="booking" value={p.bookingKey} />
							<button class="dark" type="submit">{first(p.short)} said yes</button>
						</form>
						<form method="POST" action="/book?/no">
							<input type="hidden" name="booking" value={p.bookingKey} />
							<button class="ghost" type="submit">{first(p.short)} said no</button>
						</form>
					</span>
				{/if}
			</li>
		{/each}
		{#each { length: shift.open } as _, i (i)}
			<li class="who open">
				<span>Open spot</span>
				{#if organizer && moved}
					<a class="ghost" href={`/book?shift=${encodeURIComponent(shift.key)}`}>Put someone here</a>
				{:else if organizer && i === 0}
					<a class="ghost" href={`/refill?shift=${encodeURIComponent(shift.key)}`}>Who could fill it</a>
				{/if}
			</li>
		{/each}
	</ul>
</article>

<style>
	.shift {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	h2 {
		font-size: 1.5rem;
	}
</style>
