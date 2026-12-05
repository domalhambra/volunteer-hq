<script lang="ts">
	import Button from './Button.svelte';

	// The sheets questions as one form (8.2): the same form on the person page's
	// "Answer for <first>" fold and on its own job page. It posts with no script.
	type Booking = { key: string; label: string; checked: boolean };
	type Values = { has: string | null; sheets: number | null; deliverTo: string; wantBy: string; pickupAt: string };
	let {
		id,
		action,
		first,
		bookings,
		values,
		spots,
		printOwn,
		from = null,
		primary = false
	}: {
		id: string;
		action: string;
		first: string;
		bookings: Booking[];
		values: Values;
		spots: string[];
		printOwn: boolean;
		from?: string | null;
		primary?: boolean;
	} = $props();

	const answers = $derived([
		['have', `${first} has sheets`],
		...(printOwn ? [['print', `${first} prints their own`]] : []),
		['pickup', `${first} will pick some up`],
		['dropoff', `Someone drops some off`],
		['unsure', 'Not sure yet']
	]);
</script>

<form method="POST" {action} class="column">
	{#if from}<input type="hidden" name="from" value={from} />{/if}
	{#if bookings.length === 1}
		<input type="hidden" name="booking" value={bookings[0].key} />
	{:else}
		<fieldset class="field">
			<legend>Which shifts</legend>
			{#each bookings as b (b.key)}
				<label class="choice"><input type="checkbox" name="booking" value={b.key} checked={b.checked} />{b.label}</label>
			{/each}
		</fieldset>
	{/if}
	<fieldset class="field">
		<legend>Does {first} have petition sheets?</legend>
		{#each answers as [value, words] (value)}
			<label class="choice"><input type="radio" name="has" {value} checked={values.has === value} required />{words}</label>
		{/each}
	</fieldset>
	<div class="field">
		<label for={`${id}-sheets`}>About how many sheets</label>
		<input id={`${id}-sheets`} type="number" inputmode="numeric" min="0" name="sheets" value={values.sheets ?? ''} />
		<span class="quiet">A guess is fine.</span>
	</div>
	<div class="field">
		<label for={`${id}-deliver`}>If someone drops them off, the address</label>
		<input id={`${id}-deliver`} type="text" name="deliver_to" autocomplete="street-address" value={values.deliverTo} />
	</div>
	<div class="field">
		<label for={`${id}-by`}>By when</label>
		<input id={`${id}-by`} type="date" name="want_by" value={values.wantBy} />
	</div>
	{#if spots.length}
		<fieldset class="field">
			<legend>If {first} picks them up, where is easiest</legend>
			{#each spots as s (s)}
				<label class="choice"><input type="radio" name="pickup_at" value={s} checked={values.pickupAt === s} />{s}</label>
			{/each}
			<label class="choice"><input type="radio" name="pickup_at" value="" checked={!spots.includes(values.pickupAt)} />Wherever you say</label>
		</fieldset>
	{/if}
	<p><Button variant={primary ? 'primary' : 'action'}>Save the answer</Button></p>
</form>

<style>
	.column {
		display: flex;
		flex-direction: column;
		gap: var(--gap-item);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		margin: 0;
		min-width: 0;
		padding: 0;
		border: 0;
	}
	.field input[type='text'],
	.field input[type='number'],
	.field input[type='date'] {
		max-width: 100%;
		box-sizing: border-box;
	}
	p {
		margin: 0;
	}
</style>
