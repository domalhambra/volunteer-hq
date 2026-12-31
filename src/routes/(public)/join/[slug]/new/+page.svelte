<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../../lib/components/Button.svelte';
	import OpenSpots from '../../../../../lib/components/OpenSpots.svelte';
	import BuddyQuestion from '../../../../../lib/components/BuddyQuestion.svelte';
	import ContactFooter from '../../../../../lib/components/ContactFooter.svelte';
	import { whatHappensNext } from '../../../../../lib/schedule/sheets';
	import { mapsUrl } from '../../../../../lib/schedule/maps';
	let { data, form }: PageProps = $props();
	const sheetAnswers = $derived([
		['have', 'I already have sheets'],
		...(data.printOwn ? [['print', "I'll print my own"]] : []),
		['pickup', 'I can pick them up'],
		['dropoff', 'I will need them dropped off']
	]);
	const dropWords = 'Your organizer will confirm where to bring them.';
	// No address is asked (Dec 8); a matched person's drop-off reads that the organizer will confirm where (S18).
	const sheetsStep = $derived(data.confirmAddress ? dropWords : data.has ? whatHappensNext(data.has) : null);
	// After a filter key the page comes back from the form's answer: the typed details, the filter, and its spots.
	const back = $derived(form?.filtered ? form : null);
	const spots = $derived((back?.spots as typeof data.spots | undefined) ?? data.spots);
	const typed = $derived(form && 'name' in form ? form : null);
	const formAction = $derived('formAction' in data && typeof data.formAction === 'string' ? data.formAction : '');
</script>

<svelte:head>
	<title>Sign up | {data.group}</title>
</svelte:head>

<main class="wrap">
	{#snippet pageHead(title: string)}
		<div class="page-head">
			<div class="head-title">
				<p class="quiet">{data.group}</p>
				<h1>{title}</h1>
			</div>
			<ContactFooter contact={data.contact} place="head" />
		</div>
	{/snippet}

	{#if data.done !== null}
		{@render pageHead(data.first ? `You're in, ${data.first}` : "You're in")}
		{#each data.notes as n, i (i)}<p class="attention">{n}</p>{/each}
		{#if data.notes.length}<p class="quiet">Pick a different one from this form, or the organizer will find you one.</p>{/if}
		{#if data.buddy}<p>{data.buddy}</p>{/if}
		{#if data.took.length}
			<section class="paper panel">
				<div class="plate"><h2>Your shifts</h2><span class="label">{data.took.length} {data.took.length === 1 ? 'shift' : 'shifts'}</span></div>
				<ul class="shifts">
					{#each data.took as t (t.key)}
						<li>
							<div class="head"><strong>{t.where}</strong><span class="state">{t.status}</span></div>
							<p>{t.words}</p>
							<p class="quiet">
								{#if t.address}{t.address} · <a href={mapsUrl(t.address)}>Open in maps</a> · {/if}{t.filled} of {t.spots} volunteers booked
							</p>
						</li>
					{/each}
				</ul>
			</section>
		{:else}
			<p class="paper card">Thank you. The organizer has your details and will be in touch about shifts.</p>
		{/if}
		<section class="paper panel">
			<div class="plate"><h2>What happens next</h2></div>
			<ol class="steps">
				<li><strong>Today or tomorrow:</strong> your organizer sends you your scheduling link. Keep it: it shows your shifts and lets you change them.</li>
				<li><strong>Two days before each shift:</strong> a message asks if you are still coming. Answer from the link in it, and the shift is Confirmed.</li>
				{#if sheetsStep}
					<li>{sheetsStep}</li>
				{:else}
					<li><strong>Before your first shift:</strong> your organizer gets petition sheets to you and tells you where to meet.</li>
				{/if}
				<li><strong>Plans change?</strong> Use your link to say you can't make it, so someone else can take the shift.</li>
			</ol>
			<p class="email-note quiet">Our emails come from a JainForDC.com address. Check your spam folder if you don't see your scheduling link or shift emails.</p>
		</section>
		<p><a href="?">Sign up someone else</a></p>
	{:else}
		{@render pageHead('Sign up to volunteer')}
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
		<OpenSpots {spots} total={back?.total ?? data.total} held={[]} query={{ ...(back?.query ?? data.query), swap: null }} wards={back?.wards ?? data.wards} picked={typed?.picked ?? []} action={formAction} formId="join-form" title="Pick shifts" hint="You can skip this" />
		<section class="paper panel buddy">
			<div class="plate"><h2>A buddy (if you picked a shift)</h2><span class="label">You can skip this</span></div>
			<BuddyQuestion form="join-form" answer={typed?.buddy ?? null} />
		</section>
		{#if data.petition}
			<section class="paper panel">
				<div class="plate"><h2>Petition sheets (if you picked a shift)</h2><span class="label">You can skip this</span></div>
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
	.page-head {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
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
	.buddy :global(.q) {
		border-top: 0;
	}
	.steps {
		margin: 0;
		padding: var(--pad-card) var(--pad-card) var(--pad-card) calc(var(--pad-card) + var(--space-4));
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.email-note {
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
	}
</style>
