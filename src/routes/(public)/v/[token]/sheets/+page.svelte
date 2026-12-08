<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../../lib/components/Button.svelte';
	import TurnedOff from '../../../../../lib/components/TurnedOff.svelte';
	let { data, form }: PageProps = $props();
	const plural = $derived(!data.off && data.several);
	const asks: Record<string, string> = {
		have: 'About how many blank sheets do you have?',
		print: 'About how many will you print?',
		pickup: 'About how many sheets do you need?',
		dropoff: 'About how many sheets do you need?'
	};
	const answers = [
		['have', 'Yes, I have sheets'],
		['print', "I'll print my own"],
		['pickup', 'I can pick them up'],
		['dropoff', 'I will need them dropped off'],
		['unsure', 'Not sure yet']
	] as const;
</script>

<svelte:head>
	<title>{data.off ? 'This link is turned off' : data.step === 'has' ? 'Petition sheets' : data.step === 'details' ? 'About your sheets' : 'Getting the sheets back'} | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if data.off}
	<TurnedOff off={data} />
{:else}
<main class="wrap">
	<p><a href={`/v/${data.token}`}>Back to your shifts</a></p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if data.step === 'has'}
		{#if data.took}<p class="paper card" role="status">{data.took}</p>{/if}
		{#if data.missed}<p>{data.missed}</p>{/if}
		<h1>Do you have petition sheets for {plural ? 'these shifts' : 'this shift'}?</h1>
		{#if data.sheetsOnRecord}<p>Our record says you have {data.sheetsOnRecord} sheets.</p>{/if}
		{#if data.has === 'have'}<p>You told us you still have your sheets.</p>{/if}
		<form method="POST" action={`?/has&${data.bookingQs}`} class="keys">
			{#each answers as [value, words] (value)}
				{#if value !== 'print' || data.printOwn}
					<span class:picked={data.has === value}><Button variant="row" name="has" {value}>{words}</Button></span>
				{/if}
			{/each}
		</form>
		<p class="quiet">We keep a record of every sheet, so they all come back with their signatures.</p>
	{:else if data.step === 'details' && data.has}
		<h1>{asks[data.has]}</h1>
		<form method="POST" action={`?/details&${data.bookingQs}`} class="column">
			<input type="hidden" name="has" value={data.has} />
			{#if data.has === 'dropoff'}
				<fieldset class="field">
					<legend>Your address</legend>
					{#if data.home}
						<!-- B17: each radio is named by its own words, not its value. -->
						<label class="choice" for="where-home"><input id="where-home" type="radio" name="where" value="home" checked aria-label={`At ${data.home}`} />At {data.home}</label>
						<label class="choice" for="where-other"><input id="where-other" type="radio" name="where" value="other" aria-label="Somewhere else" />Somewhere else</label>
					{:else}
						<input type="hidden" name="where" value="other" />
					{/if}
					<label for="other" class="quiet">{data.home ? 'The other address' : 'The address'}</label>
					<input id="other" type="text" name="other" autocomplete="street-address" required={!data.home} />
				</fieldset>
				<div class="field">
					<label for="sheets">About how many sheets do you need?</label>
					<input id="sheets" type="number" inputmode="numeric" min="0" name="sheets" value={data.count ?? ''} />
					<span class="quiet">A guess is fine.</span>
				</div>
				<div class="field">
					<label for="want_by">By when?</label>
					<input id="want_by" type="date" name="want_by" value={data.wantBy} />
				</div>
				<p>You'll hear from us to schedule pickup or drop-off.</p>
			{:else}
				<div class="field">
					<label for="sheets">{asks[data.has]}</label>
					<input id="sheets" type="number" inputmode="numeric" min="0" name="sheets" value={data.count ?? ''} />
					<span class="quiet">{data.has === 'print' ? 'A guess is fine. Bring them all back after the shift, used or not.' : 'A guess is fine.'}</span>
				</div>
				{#if data.has === 'pickup'}
					<p>Your organizer will text you where and when to pick them up.</p>
					{#if data.spots.length}
						<fieldset class="field">
							<legend>Where is easiest?</legend>
							{#each data.spots as s (s)}
								<label class="choice"><input type="radio" name="pickup_at" value={s} checked={data.pickupAt === s} />{s}</label>
							{/each}
							<label class="choice"><input type="radio" name="pickup_at" value="" checked={!data.spots.includes(data.pickupAt)} />Wherever the organizer says</label>
						</fieldset>
					{/if}
				{/if}
			{/if}
			<div class="actions">
				<Button variant="primary">Next</Button>
				<Button variant="quiet" name="skip" value="1">Skip this</Button>
			</div>
		</form>
	{:else}
		<h1>After your shift, how will the signed sheets get back to us?</h1>
		<form method="POST" action={`?/back&${data.bookingQs}`} class="column">
			<fieldset class="field">
				<legend class="quiet">Choose one</legend>
				<label class="choice"><input type="radio" name="way" value="pickup" checked={data.way.chosen === 'pickup'} />{data.way.pickupAddress ? `Pick them up from me at ${data.way.pickupAddress}` : 'Pick them up from me'}</label>
				{#if data.way.pickupAddress}
					<input type="hidden" name="pickup_where" value={data.way.pickupAddress} />
				{:else}
					<label for="pickup_where" class="quiet">The address to come to</label>
					<input id="pickup_where" type="text" name="pickup_where" autocomplete="street-address" />
				{/if}
				{#if data.way.spots.length}
					{#each data.way.spots as s (s)}
						<label class="choice"><input type="radio" name="way" value={`dropoff:${s}`} checked={data.way.chosen === `dropoff:${s}`} />I'll drop them at the {s}</label>
					{/each}
				{:else}
					<label class="choice"><input type="radio" name="way" value="dropoff" checked={data.way.chosen === 'dropoff'} />I'll drop them off</label>
				{/if}
				<label class="choice"><input type="radio" name="way" value="handover" checked={data.way.chosen === 'handover'} />I'll hand them to the organizer at the shift</label>
				<label class="choice"><input type="radio" name="way" value="later" checked={data.way.chosen === 'later'} />I'll decide after the shift</label>
			</fieldset>
			<p class="quiet">You can change this after the shift.</p>
			<div class="actions">
				<Button variant="primary">Save</Button>
				<Button variant="quiet" name="skip" value="1">Skip this</Button>
			</div>
		</form>
	{/if}
</main>
{/if}

<style>
	main {
		display: flex;
		flex-direction: column;
		gap: var(--gap-row);
	}
	p,
	h1 {
		margin: 0;
	}
	.keys,
	.column {
		display: flex;
		flex-direction: column;
		gap: var(--gap-item);
	}
	.picked {
		display: contents;
	}
	.picked :global(.key) {
		outline: 2px solid var(--link);
		outline-offset: 2px;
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
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}
</style>
