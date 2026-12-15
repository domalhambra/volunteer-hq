<script lang="ts">
	// Step 2, Sheets (spec 4.3): one screen for every picked shift. Want a buddy?
	// sits above the two large choices, and all three are one form, so the buddy
	// answer goes with either key (S2-9). "I need sheets" goes on by GET: it opens
	// the count and the way to get them, then Next carries the answers to Check and
	// book, and nothing is saved until Book. Once those questions are open the form
	// posts (`?/sheets`), so a drop-off note never rides in the address; the server
	// sends the rest on by GET (2026-12-11). "I already have sheets" is a POST to
	// Book: it books the picked shift at once, so a link preview or a reload never can.
	// A shift that starts within the hour (B2 and C1, 2026-12-12) shows a call-or-text
	// card where "I need sheets" was; "I already have sheets" still books.
	import Button from './Button.svelte';
	import CallDennis from './CallDennis.svelte';
	import { SHEETS_INTRO } from '../schedule/moreWords';
	import { CONTACT, reachAction, type Contact } from '../schedule/contact';
	import { lateSheets } from '../schedule/lastHour';
	import BuddyQuestion from './BuddyQuestion.svelte';
	import SheetsQuestions from './SheetsQuestions.svelte';
	import { MORE_SHEETS_BUTTON } from '../schedule/moreWords';

	let {
		action,
		shifts,
		swap = null,
		replaces = null,
		want,
		heldSheets = null,
		buddy = null,
		backHref,
		typed,
		addressOnFile = null,
		error = null,
		countError = null,
		lastHour = null,
		contact = CONTACT
	}: {
		/** The scheduling link's address: the form goes back to it with the answer in the query (by way of `?/sheets` once the questions are open). */
		action: string;
		/** The picked shift keys, carried as hidden fields. */
		shifts: string[];
		swap?: string | null;
		/** Changing a shift: the one the booking replaces. */
		replaces?: { day: string; where: string } | null;
		want: 'need' | 'have' | null;
		/** For someone who holds sheets, one plain line saying which sheets they hold. */
		heldSheets?: string | null;
		/** Want a buddy?, when this step books a shift; its answer so far. */
		buddy?: { answer: 'yes' | 'no' | null } | null;
		backHref: string;
		typed: { n: string; how: string; instructions?: string };
		addressOnFile?: string | null;
		error?: string | null;
		/** B4: under the count box, when Next was pressed with it empty or unusable. */
		countError?: string | null;
		/** B2: the picked shift starts within the hour; `refused` when a sheets request was just turned away. */
		lastHour?: { minutes: number; start: string; where: string; refused: boolean } | null;
		contact?: Contact;
	} = $props();
	const n = $derived(shifts.length);
	const havePrimary = $derived(!!heldSheets && (want !== 'need' || !!lastHour));
	const haveVariant = $derived(havePrimary ? 'primary' : 'action');
</script>

{#snippet haveButton()}
	<button
		class="key key-{haveVariant} big"
		formmethod="POST"
		formaction="?/book"
		name="have"
		value="1"
		formnovalidate
		aria-current={!havePrimary && want === 'have' ? 'true' : undefined}>I already have sheets</button
	>
{/snippet}

{#snippet needButton()}
	<button class="key key-action big" name="step" value="sheets" formnovalidate aria-current={want === 'need' ? 'true' : undefined}>I need sheets</button>
{/snippet}

<h1>Petition sheets</h1>
{#if heldSheets}<p class="held">{heldSheets}</p>{/if}
<p>{SHEETS_INTRO}</p>
<p class="quiet">Whenever you need more sheets, please tell us! You can go to your Volunteer Scheduling Page and tap '{MORE_SHEETS_BUTTON}.'</p>
{#if replaces}<p>This replaces your {replaces.day} shift at {replaces.where}. Your old shift opens for someone else.</p>{/if}
<form method={want === 'need' ? 'POST' : 'GET'} action={want === 'need' ? '?/sheets' : action} class="sheets" novalidate>
	<!-- Enter in a box with the count open means Next, never a sheets choice: the first key in the form is the one Enter presses. -->
	{#if want === 'need'}<button class="enter" name="step" value="check" tabindex="-1" aria-hidden="true">Next</button>{/if}
	{#each shifts as k (k)}<input type="hidden" name="pick" value={k} />{/each}
	{#if swap}<input type="hidden" name="swap" value={swap} />{/if}
	<input type="hidden" name="want" value="need" />
	{#if buddy}
		<section class="paper panel buddy" aria-labelledby="buddy-heading">
			<div class="plate"><h2 id="buddy-heading">Want a buddy?</h2></div>
			<BuddyQuestion answer={buddy.answer} />
		</section>
	{/if}
	<h2 id="sheets-have">Do you have petition sheets?</h2>
	{#if lastHour}
		<p class="soon"><b>Your shift at {lastHour.where} starts at {lastHour.start}, in {lastHour.minutes} {lastHour.minutes === 1 ? 'minute' : 'minutes'}.</b></p>
		{#if lastHour.refused}<p class="attention" role="alert">{lateSheets(contact)}</p>{/if}
		<div class="call-card">
			<h3>I need sheets</h3>
			<p>It starts too soon for us to get sheets to you online. {reachAction(contact)} to book this shift.</p>
			<CallDennis {contact} />
		</div>
		<div class="choose" role="group" aria-labelledby="sheets-have">
			{@render haveButton()}
		</div>
	{:else}
		<div class="choose" role="group" aria-labelledby="sheets-have">
			{#if heldSheets}
				{@render haveButton()}
				{@render needButton()}
			{:else}
				{@render needButton()}
				{@render haveButton()}
			{/if}
		</div>
	{/if}
	<p class="quiet">Tapping 'I already have sheets' books your {n === 1 ? 'shift' : 'shifts'} right away.</p>
	{#if want === 'need' && !lastHour}
		<div class="paper panel">
			<SheetsQuestions {typed} {addressOnFile} {countError} />
			{#if error}<p class="q err" role="alert">{error}</p>{/if}
			<div class="q end">
				<Button variant="primary" name="step" value="check">Next</Button>
				<a class="back" href={backHref}>Back</a>
			</div>
		</div>
	{:else}
		<p><a class="back" href={backHref}>Back</a></p>
	{/if}
</form>

<style>
	h1,
	h2,
	p {
		margin: 0;
	}
	.held {
		padding: var(--space-3);
		border-radius: var(--radius);
		background: var(--success-wash);
		border-left: 6px solid var(--success-fill);
		color: var(--text-strong);
		font-weight: 700;
	}
	.sheets {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.buddy :global(.q) {
		border-top: 0;
	}
	/* Off screen, not display: none, so Enter still presses it in every browser. */
	.enter {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.choose {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
	}
	.big {
		flex: 1 1 14rem;
		min-height: 56px;
		font-size: var(--fs-h2);
		justify-content: center;
		text-decoration: none;
	}
	.call-card {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		border: 2px solid var(--accent-fill);
		border-radius: var(--radius);
		background: var(--azurite-wash);
	}
	.call-card h3 {
		margin: 0;
		font-size: var(--fs-h2);
		color: var(--text-strong);
	}
	.soon {
		color: var(--text-strong);
	}
	.big[aria-current='true'] {
		background: var(--azurite-wash);
		border: 2px solid var(--accent-fill);
		box-shadow: none;
		color: var(--link-hover);
	}
	.q {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin: 0;
		padding: var(--pad-card);
		border: 0;
		border-top: 1px solid var(--rule);
	}
	.q:first-of-type {
		border-top: 0;
	}
	.err {
		color: var(--danger);
		font-weight: 700;
	}
	.end {
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		column-gap: var(--space-4);
	}
	.back {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		color: var(--link);
	}
</style>
