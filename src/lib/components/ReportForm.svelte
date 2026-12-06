<script lang="ts">
	import Button from './Button.svelte';

	// The signature collection report as one form (8.2): the volunteer's report
	// questions, for an organizer entering it, on the person page's fold and on
	// its own job page. It posts with no script.
	type Values = {
		went: 'yes' | 'no' | null;
		signatures: number | null;
		sheets: number | null;
		busy: string | null;
		goBack: string | null;
		note: string;
		way: string;
		pickupWhere: string;
		pickupWhen: string;
		dropoffWhen: string;
		givenName: string;
	};
	let {
		id,
		action,
		first,
		booking,
		values,
		spots,
		members,
		keep,
		petitionOn,
		from = null,
		primary = false
	}: {
		id: string;
		action: string;
		first: string;
		booking: string;
		values: Values;
		spots: string[];
		members: { id: string; name: string }[];
		keep: { key: string; day: string } | null;
		petitionOn: boolean;
		from?: string | null;
		primary?: boolean;
	} = $props();

	const busy = [
		['busy', 'Busy, good for signing'],
		['some', 'Some people'],
		['quiet', 'Quiet']
	] as const;
	const goBack = [
		['yes', 'Yes'],
		['maybe', 'Maybe'],
		['no', 'No']
	] as const;
</script>

<form method="POST" {action} class="column">
	{#if from}<input type="hidden" name="from" value={from} />{/if}
	<input type="hidden" name="booking" value={booking} />
	<fieldset class="field">
		<legend>Did {first} go?</legend>
		<label class="choice"><input type="radio" name="went" value="yes" checked={values.went === 'yes'} required />Yes, {first} went</label>
		<label class="choice"><input type="radio" name="went" value="no" checked={values.went === 'no'} />No, {first} could not go</label>
	</fieldset>
	<div class="field">
		<label for={`${id}-signatures`}>About how many signatures? <span class="quiet">(when {first} went)</span></label>
		<input id={`${id}-signatures`} type="number" inputmode="numeric" min="0" name="signatures" value={values.signatures ?? ''} />
		<span class="quiet">A guess is fine. Type 0 for none.</span>
	</div>
	<div class="field">
		<label for={`${id}-sheets`}>About how many sheets have signatures? <span class="quiet">(you can skip this)</span></label>
		<input id={`${id}-sheets`} type="number" inputmode="numeric" min="0" name="sheets" value={values.sheets ?? ''} />
		<span class="quiet">A guess is fine.</span>
	</div>
	<fieldset class="field">
		<legend>How busy was it? <span class="quiet">(you can skip this)</span></legend>
		{#each busy as [value, words] (value)}
			<label class="choice"><input type="radio" name="busy" {value} checked={values.busy === value} />{words}</label>
		{/each}
	</fieldset>
	<fieldset class="field">
		<legend>Worth going back if it happens again?</legend>
		{#each goBack as [value, words] (value)}
			<label class="choice"><input type="radio" name="go_back" {value} checked={values.goBack === value} />{words}</label>
		{/each}
	</fieldset>
	<div class="field">
		<label for={`${id}-note`}>Anything to know about the place?</label>
		<textarea id={`${id}-note`} name="note" rows="2">{values.note}</textarea>
	</div>
	{#if petitionOn}
		<fieldset class="field">
			<legend>How do the sheets get back? <span class="quiet">(signed sheets, or blank sheets given back)</span></legend>
			<label class="choice"><input type="radio" name="way" value="pickup" checked={values.way === 'pickup'} />Pick them up from {first}</label>
			<label for={`${id}-pickup-where`} class="quiet">Where should we pick them up?</label>
			<input id={`${id}-pickup-where`} type="text" name="pickup_where" autocomplete="street-address" value={values.pickupWhere} />
			<label for={`${id}-pickup-when`} class="quiet">When is a good time? (a guess is fine)</label>
			<input id={`${id}-pickup-when`} type="text" name="pickup_when" value={values.pickupWhen} />
			{#each spots as s, i (s)}
				<label class="choice"><input type="radio" name="way" value={`dropoff:${s}`} checked={values.way === `dropoff:${s}`} />{first} drops them at the {s}</label>
				<label for={`${id}-dropoff-${i}`} class="quiet">When?</label>
				<input id={`${id}-dropoff-${i}`} type="text" name={`dropoff_when_${i}`} value={values.way === `dropoff:${s}` ? values.dropoffWhen : ''} />
			{/each}
			{#each members as m (m.id)}
				<label class="choice"><input type="radio" name="way" value={`member:${m.id}`} checked={values.way === `member:${m.id}`} />{first} hands them to {m.name}</label>
			{/each}
			<label class="choice"><input type="radio" name="way" value="given" checked={values.way === 'given'} />{first} already gave them to someone</label>
			<label for={`${id}-given`} class="quiet">Who?</label>
			<input id={`${id}-given`} type="text" name="given_name" value={values.givenName} />
			{#if keep}
				<label class="choice"><input type="radio" name="way" value={`keep:${keep.key}`} checked={values.way === `keep:${keep.key}`} />{first} keeps the signed sheets for the shift on {keep.day}</label>
			{/if}
			<label class="choice"><input type="radio" name="way" value="unsure" checked={values.way === 'unsure'} />Not sure yet</label>
		</fieldset>
		<fieldset class="field">
			<legend>With no signatures <span class="quiet">(got none, or did not go)</span></legend>
			<label class="choice"><input type="radio" name="way" value="blank-keep" checked={values.way === 'blank-keep'} />{first} keeps the blank sheets for the next shift</label>
			<label class="choice"><input type="radio" name="way" value="blank-none" checked={values.way === 'blank-none'} />{first} has no sheets</label>
		</fieldset>
	{/if}
	<p><Button variant={primary ? 'primary' : 'action'}>Save the report</Button></p>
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
	.field textarea {
		max-width: 100%;
		box-sizing: border-box;
	}
	p {
		margin: 0;
	}
</style>
