<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import OpenSpots from '../../../../lib/components/OpenSpots.svelte';
	import SpotPicker from '../../../../lib/components/SpotPicker.svelte';
	import { whatHappensNext } from '../../../../lib/schedule/sheets';
	import { mapsUrl } from '../../../../lib/schedule/maps';
	let { data, form }: PageProps = $props();
	const sheetAnswers = $derived([
		['have', 'Yes, I have sheets'],
		...(data.printOwn ? [['print', "I'll print my own"]] : []),
		['pickup', "I'll pick some up"],
		['dropoff', 'Please drop some off']
	]);
	const dropWords = 'Your organizer will confirm where to bring them.';
	// A matched person is not offered the address; the next page says the organizer will confirm it (S18).
	const sheetsStep = $derived(data.confirmAddress ? dropWords : data.has ? whatHappensNext(data.has) : null);
	const problem = $derived(form && 'error' in form ? form.error : null);
	// After a filter key the page comes back from the form's answer: the typed details, the filter, and its spots.
	const back = $derived(form?.filtered ? form : null);
	const spots = $derived((back?.spots as typeof data.spots | undefined) ?? data.spots);
	const typed = $derived(form && 'name' in form ? form : null);
</script>

<svelte:head>
	<title>Sign up | {data.group}</title>
</svelte:head>

<main class="wrap">
	<p class="quiet">{data.group}</p>
	{#if data.fallback}
		{#if form?.booked}
			<h1>Booked</h1>
			<p class="paper card" role="status">Booked. You'll get a message to confirm.<br />{form.booked.where}, {form.booked.words}</p>
			{#if form.petition}<p>Your organizer will ask about petition sheets when they check the booking.</p>{/if}
			<p>To see your shifts or say if plans change, use the link your organizer sent you.</p>
		{:else if form?.step === 'pick'}
			<h1>Pick one spot</h1>
			{#if problem}<p class="attention" role="alert">{problem}</p>{/if}
			<form method="POST" class="stack">
				<input type="hidden" name="who" value={form.who} />
				<div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" type="text" name="website" tabindex="-1" autocomplete="off" /></div>
				{#if form.spots?.length}
					<SpotPicker spots={form.spots} name="join">
						{#snippet take(s)}
							<Button variant="row" name="shift" value={s.key}>Book this spot</Button>
						{/snippet}
					</SpotPicker>
				{:else}
					<p class="quiet">No open spots right now. The organizer will be in touch.</p>
				{/if}
			</form>
		{:else if form?.setup}
			<!-- Not on People, or on People without the Onboarding form: one answer for both, so the page never says which. -->
			<h1>Fill in the Onboarding form first</h1>
			<section class="paper panel" role="status">
				<div class="plate"><h2>Before your first shift</h2></div>
				<p class="lead">We can’t book a spot for you yet. Every volunteer fills in the Onboarding form once, so your organizer knows how to reach you and how to get petition sheets to you.</p>
				<ol class="steps">
					{#if form.setup.url}
						<li><strong>Open the Onboarding form</strong> with the button below.</li>
					{:else}
						<li>Ask your organizer for the Onboarding form.</li>
					{/if}
					<li>Fill it in and send it.</li>
					<li>Your organizer sends you a link to your own page. Use it to pick your spots.</li>
				</ol>
				{#if form.setup.url}<p class="lead"><Button variant="primary" href={form.setup.url}>Open the Onboarding form</Button></p>{/if}
			</section>
			<p>Already sent it? Check that you typed the phone number or email you gave on the form, and try again. A new form can take a little while to reach your organizer.</p>
			<form method="POST" class="stack">
				<label for="who">Your phone number or email</label>
				<input id="who" type="text" name="who" autocomplete="email" value={form.who ?? ''} required />
				<div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" type="text" name="website" tabindex="-1" autocomplete="off" /></div>
				<p><Button variant={form.setup.url ? 'action' : 'primary'}>Try again</Button></p>
			</form>
		{:else}
			<h1>Pick a shift</h1>
			<p class="note">
				Before the move over, this page is only for people the group already has: it asks for a phone or email and books a Tentative spot. New people go to the {#if data.setupUrl}<a href={data.setupUrl}>Onboarding form</a>{:else}Onboarding form{/if}.
			</p>
			<p>If you have the link your organizer sent you, use that. Here you can book one shift.</p>
			{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
			<form method="POST" class="stack">
				<label for="who">Your phone number or email</label>
				<input id="who" type="text" name="who" autocomplete="email" value={form?.who ?? ''} required />
				<div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" type="text" name="website" tabindex="-1" autocomplete="off" /></div>
				<p><Button variant="primary">Find me</Button></p>
			</form>
		{/if}
	{:else if data.done !== null}
		<h1>{data.first ? `You're in, ${data.first}` : "You're in"}</h1>
		{#each data.notes as n, i (i)}<p class="attention">{n}</p>{/each}
		{#if data.notes.length}<p class="quiet">Pick another from the sign-up page, or the organizer will find you one.</p>{/if}
		{#if data.took.length}
			<section class="paper panel">
				<div class="plate"><h2>Your spots</h2><span class="label">{data.took.length} {data.took.length === 1 ? 'spot' : 'spots'}</span></div>
				<ul class="shifts">
					{#each data.took as t (t.key)}
						<li>
							<div class="head"><strong>{t.where}</strong><span class="state">{t.status}</span></div>
							<p>{t.words}</p>
							<p class="quiet">
								{#if t.address}{t.address} · <a href={mapsUrl(t.address)}>Open in maps</a> · {/if}{t.filled} of {t.spots} spots filled
							</p>
						</li>
					{/each}
				</ul>
			</section>
		{:else}
			<p class="paper card">Thank you. The organizer has your details and will be in touch about spots.</p>
		{/if}
		<section class="paper panel">
			<div class="plate"><h2>What happens next</h2></div>
			<ol class="steps">
				<li><strong>Today or tomorrow:</strong> your organizer sends you a link to your own page. Keep it: it shows your spots and lets you change them.</li>
				<li><strong>Two days before each spot:</strong> a message asks if you are still coming. Answer from the link in it, and the spot is Confirmed.</li>
				{#if sheetsStep}
					<li>{sheetsStep}</li>
				{:else}
					<li><strong>Before your first spot:</strong> your organizer gets petition sheets to you and tells you where to meet.</li>
				{/if}
				<li><strong>Plans change?</strong> Use your link to say you can't make it, so someone else can take the spot.</li>
			</ol>
		</section>
		<p><a href="?">Sign up someone else</a></p>
	{:else}
		<h1>Sign up to volunteer</h1>
		{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
		<section class="paper panel">
			<div class="plate"><h2>About you</h2></div>
			<div class="fields">
				<!-- First submit key in the page, so Enter in a field signs up; the filter keys come after it. -->
				<button type="submit" form="join-form" class="sr" tabindex="-1" aria-hidden="true">Sign me up</button>
				<div class="field"><label for="name">Your name</label><input id="name" type="text" name="name" form="join-form" autocomplete="name" value={typed?.name ?? ''} required /></div>
				<div class="field"><label for="email">Email</label><input id="email" type="email" name="email" form="join-form" autocomplete="email" value={typed?.email ?? ''} /></div>
				<div class="field"><label for="phone">Phone (you can leave this empty)</label><input id="phone" type="tel" name="phone" form="join-form" autocomplete="tel" value={typed?.phone ?? ''} /></div>
				<fieldset class="field">
					<legend>Parts of town you would go to</legend>
					{#each data.areas as a (a)}<label class="choice"><input type="checkbox" name="area" form="join-form" value={a} checked={typed?.areas?.includes(a) ?? false} />{a}</label>{/each}
				</fieldset>
				<div class="field full"><label for="note">Anything the organizer should know? (you can skip this)</label><textarea id="note" name="note" form="join-form" rows="2">{typed?.note ?? ''}</textarea></div>
				<div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" type="text" name="website" form="join-form" tabindex="-1" autocomplete="off" /></div>
			</div>
		</section>
		<OpenSpots {spots} total={back?.total ?? data.total} held={[]} query={{ ...(back?.query ?? data.query), swap: null }} picked={typed?.picked ?? []} action="" formId="join-form" title="Pick spots" hint="You can skip this" />
		{#if data.petition}
			<section class="paper panel">
				<div class="plate"><h2>Petition sheets (if you picked a spot)</h2><span class="label">You can skip this</span></div>
				<div class="fields">
					<fieldset class="field full">
						<legend>Do you have petition sheets?</legend>
						{#each sheetAnswers as [value, words] (value)}
							<label class="choice"><input type="radio" name="has" form="join-form" {value} checked={typed?.has === value} />{words}</label>
						{/each}
					</fieldset>
					<div class="field">
						<label for="sheets">About how many sheets? (you can skip this)</label>
						<input id="sheets" type="number" inputmode="numeric" min="0" name="sheets" form="join-form" value={typed?.sheetsText ?? ''} />
						<span class="quiet">A guess is fine.</span>
					</div>
					<div class="field">
						<label for="address">If you chose "Please drop some off", where should we bring them?</label>
						<input id="address" type="text" name="address" form="join-form" autocomplete="street-address" value={typed?.address ?? ''} />
						<span class="quiet">If you have signed up before, your organizer will confirm where to bring them.</span>
					</div>
				</div>
			</section>
		{/if}
		{#if !spots.length}
			<p><Button variant="primary" form="join-form">Sign me up</Button></p>
		{/if}
	{/if}
</main>

<style>
	main {
		display: flex;
		flex-direction: column;
		gap: var(--gap-row);
	}
	h1,
	p {
		margin: 0;
	}
	.note {
		padding: var(--space-2) var(--space-3);
		border-left: 6px solid var(--limonite-fill);
		background: var(--limonite-wash);
		color: var(--limonite-ink);
	}
	.note a {
		color: inherit;
		text-decoration: underline;
	}
	.fields {
		display: grid;
		grid-template-columns: 1fr;
		gap: var(--gap-item);
		padding: var(--pad-card);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		margin: 0;
		min-width: 0;
	}
	@media (min-width: 768px) {
		.fields {
			grid-template-columns: 1fr 1fr;
		}
		.full {
			grid-column: 1 / -1;
		}
	}
	.shifts {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.shifts li {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
	}
	.shifts li:first-child {
		border-top: 0;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-1) var(--gap-item);
	}
	.steps {
		margin: 0;
		padding: var(--pad-card) var(--pad-card) var(--pad-card) calc(var(--pad-card) + var(--space-4));
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	/* A line inside a panel, set in from its edge like the steps. */
	.lead {
		margin: 0;
		padding: var(--pad-card) var(--pad-card) 0;
	}
	.lead:last-child {
		padding-bottom: var(--pad-card);
	}
</style>
