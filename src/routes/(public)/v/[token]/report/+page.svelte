<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../../lib/components/Button.svelte';
	import TurnedOff from '../../../../../lib/components/TurnedOff.svelte';
	let { data, form }: PageProps = $props();
	const action = (name: string) => (data.off ? '' : `?/${name}&booking=${encodeURIComponent(data.bookingKey)}`);
	const heads: Record<string, string> = {
		went: 'Your report',
		count: 'Signatures',
		place: 'About the place',
		back: 'Getting the signed sheets back',
		blank: 'Your blank sheets',
		thanks: 'Thank you',
		locked: 'Your report'
	};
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

<svelte:head>
	<title>{data.off ? 'This link is turned off' : heads[data.step]} | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if data.off}
	<TurnedOff off={data} />
{:else}
<main class="wrap">
	<p><a href={`/v/${data.token}`}>Back to your shifts</a></p>
	<p class="quiet">Your signature collection report</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if data.step === 'locked'}
		<h1>{data.locked}</h1>
		<p>{data.where}, {data.when}</p>
	{:else if data.step === 'went'}
		<h1>How did it go at {data.where} on {data.day}?</h1>
		<p>{data.when}</p>
		<h2>Did you go?</h2>
		<form method="POST" action={action('went')} class="keys">
			<Button variant="row" name="went" value="yes">Yes, I went</Button>
			<Button variant="row" name="went" value="no">No, I couldn't go</Button>
		</form>
	{:else if data.step === 'count'}
		<form method="POST" action={action('count')} class="column">
			<div class="field">
				<label for="signatures"><h1>About how many signatures did you get?</h1></label>
				<input id="signatures" type="number" inputmode="numeric" min="0" name="signatures" value={data.signatures ?? ''} required />
				<span class="quiet">A guess is fine. We count them again when they come back.</span>
			</div>
			<div class="field">
				<label for="sheets">About how many sheets have signatures? <span class="quiet">(you can skip this)</span></label>
				<input id="sheets" type="number" inputmode="numeric" min="0" name="sheets" value={data.sheets ?? ''} />
				<span class="quiet">A guess is fine.</span>
			</div>
			<div class="actions">
				<Button variant="primary">Next</Button>
				<Button variant="row" formaction={action('none')} formnovalidate>I got none</Button>
			</div>
		</form>
	{:else if data.step === 'place'}
		<h1>Tell us about the place <span class="quiet">(you can skip this)</span></h1>
		<form method="POST" action={action('place')} class="column">
			<fieldset class="field">
				<legend>How busy was it?</legend>
				{#each busy as [value, words] (value)}
					<label class="choice"><input type="radio" name="busy" {value} checked={data.busy === value} />{words}</label>
				{/each}
			</fieldset>
			<fieldset class="field">
				<legend>Worth going back if it happens again?</legend>
				{#each goBack as [value, words] (value)}
					<label class="choice"><input type="radio" name="go_back" {value} checked={data.goBack === value} />{words}</label>
				{/each}
			</fieldset>
			<div class="field">
				<label for="note">Anything we should know about it?</label>
				<textarea id="note" name="note" rows="2">{data.note}</textarea>
			</div>
			<div class="actions">
				<Button variant="primary">Next</Button>
				<Button variant="quiet" name="skip" value="1">Skip this</Button>
			</div>
		</form>
	{:else if data.step === 'back'}
		<h1>How will the signed sheets get back to us?</h1>
		<form method="POST" action={action('back')} class="column">
			<fieldset class="field">
				<legend class="quiet">Choose one</legend>
				<label class="choice"><input type="radio" name="way" value="pickup" checked={data.way?.chosen === 'pickup'} />{data.way?.pickupAddress ? `Pick them up from me at ${data.way.pickupAddress}` : 'Pick them up from me'}</label>
				{#if data.way?.pickupAddress}
					<input type="hidden" name="pickup_where" value={data.way.pickupAddress} />
				{:else}
					<label for="pickup_where" class="quiet">Where should we pick them up?</label>
					<input id="pickup_where" type="text" name="pickup_where" autocomplete="street-address" />
				{/if}
				<label for="pickup_when" class="quiet">When is a good time? (a guess is fine)</label>
				<input id="pickup_when" type="text" name="pickup_when" />
				{#each data.way?.spots ?? [] as s, i (s)}
					<label class="choice"><input type="radio" name="way" value={`dropoff:${s}`} checked={data.way?.chosen === `dropoff:${s}`} />I'll drop them at the {s}</label>
					<label for={`dropoff_when_${i}`} class="quiet">When?</label>
					<input id={`dropoff_when_${i}`} type="text" name={`dropoff_when_${i}`} />
				{/each}
				{#each data.way?.members ?? [] as m (m.id)}
					<label class="choice"><input type="radio" name="way" value={`member:${m.id}`} checked={data.way?.chosen === `member:${m.id}`} />I'll hand them to {m.name} at the shift</label>
				{/each}
				<label class="choice"><input type="radio" name="way" value="given" />I already gave them to someone</label>
				<label for="given_name" class="quiet">Who?</label>
				<input id="given_name" type="text" name="given_name" />
				{#if data.way?.keep}
					<label class="choice"><input type="radio" name="way" value={`keep:${data.way.keep.key}`} />Keep them for my shift on {data.way.keep.day}</label>
				{/if}
				<label class="choice"><input type="radio" name="way" value="unsure" checked={data.way?.chosen === 'unsure'} />Not sure yet</label>
			</fieldset>
			<div class="actions"><Button variant="primary">Save</Button></div>
		</form>
	{:else if data.step === 'blank'}
		<h1>Do you still have the blank sheets?</h1>
		<form method="POST" action={action('blank')} class="keys">
			<Button variant="row" name="blank" value="keep">Yes, I'll keep them for my next shift</Button>
			<Button variant="row" name="blank" value="give-back">Yes, and I'll give them back</Button>
			<Button variant="row" name="blank" value="none">No, I don't have any</Button>
		</form>
	{:else}
		<h1>{data.went ? `Thank you, ${data.first}.` : "Sorry you couldn't make it. Thanks for telling us."}</h1>
		{#if data.summary}<p>{data.summary}</p>{/if}
		{#if data.pickupFrom}<p>{data.pickupFrom}</p>{/if}
		{#if data.nextWords?.length}
			<section class="column">
				<h2>What happens next</h2>
				<ol>
					{#each data.nextWords as line (line)}<li>{line}</li>{/each}
				</ol>
			</section>
		{/if}
		<section class="column">
			{#if data.ahead}
				<h2>Your next shift</h2>
				<p>{data.ahead.where}, {data.ahead.words}</p>
				<div class="actions"><Button variant="primary" href={`/v/${data.token}`}>See your shifts</Button></div>
			{:else}
				<h2>Go again?</h2>
				{#each data.again ?? [] as s (s.key)}
					<form method="POST" action={`/v/${data.token}?/take`} class="spot">
						<input type="hidden" name="shift" value={s.key} />
						{#if data.kept}<input type="hidden" name="has" value="have" />{/if}
						<span>{s.words}</span>
						<Button variant="row">Take this spot</Button>
					</form>
				{/each}
				<div class="actions"><Button variant="primary" href={`/v/${data.token}#open-spots`}>Pick your next shift</Button></div>
			{/if}
		</section>
		<form method="POST" action={action('places')} class="column">
			<div class="field">
				<label for="places">Know a good place to petition? <span class="quiet">(you can skip this)</span></label>
				<textarea id="places" name="places" rows="2">{data.places}</textarea>
			</div>
			<div class="actions"><Button variant="row">Send this place</Button></div>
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
	h1,
	h2 {
		margin: 0;
	}
	.keys,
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
	.actions,
	.spot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}
</style>
