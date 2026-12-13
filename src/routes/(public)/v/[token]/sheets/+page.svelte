<script lang="ts">
	// Change on a booked shift (2026-12-09): the Sheets step's screen for a booking already made.
	// The two large choices as on booking; I need sheets goes on by GET and opens the count and the
	// way to get them, then Save. I already have sheets is a POST that saves at once. No buddy
	// question and no way-back question: the after-shift report asks how the sheets get back.
	import type { PageProps } from './$types';
	import Button from '../../../../../lib/components/Button.svelte';
	import SheetsQuestions from '../../../../../lib/components/SheetsQuestions.svelte';
	import TurnedOff from '../../../../../lib/components/TurnedOff.svelte';
	import CallDennis from '../../../../../lib/components/CallDennis.svelte';
	import { MORE_SHEETS_BUTTON, SHEETS_INTRO } from '../../../../../lib/schedule/moreWords';
	import { CONTACT, reachAction } from '../../../../../lib/schedule/contact';
	let { data, form }: PageProps = $props();
	const contact = $derived(data.contact ?? CONTACT);
	// A Save refused for a missing count or way keeps what was typed, with the questions open.
	const sent = $derived<{ n: string; how: string; instructions?: string } | null>(form && 'typed' in form ? (form.typed as { n: string; how: string; instructions?: string }) : null);
	// B2: a shift within the hour never opens the questions; the call card stands in for them.
	const lastHour = $derived(data.off ? null : data.lastHour);
	const want = $derived(data.off || lastHour !== null ? null : sent ? 'need' : data.want);
	const countError = $derived(form && 'countError' in form ? (form.countError as string) : null);
	const typed = $derived<{ n: string; how: string; instructions?: string }>(sent ?? (data.off ? { n: '', how: '', instructions: '' } : data.typed));
	const backHref = $derived(`/v/${data.token}`);
</script>

<svelte:head>
	<title>{data.off ? 'This link is turned off' : 'Petition sheets'} | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if data.off}
	<TurnedOff off={data} />
{:else}
	<main class="wrap">
		<h1>Petition sheets</h1>
		<p>{SHEETS_INTRO}</p>
		<!-- B18 (2026-12-12): the Sheets step's line about more sheets, in place of "This covers your shift...". -->
		<p class="quiet">Whenever you need more sheets, please tell us! You can go to your Volunteer Scheduling Page and tap '{MORE_SHEETS_BUTTON}.'</p>
		{#if form?.error && !sent}<p class="err" role="alert">{form.error}</p>{/if}
		{#if lastHour !== null}
			<div class="call-card">
				<h2>I need sheets</h2>
				<p>Your shift starts in {lastHour} {lastHour === 1 ? 'minute' : 'minutes'}, too soon for us to get sheets to you online. {reachAction(contact)}.</p>
				<CallDennis {contact} />
			</div>
		{/if}
		<form method="GET" class="choose" aria-label="Petition sheets">
			{#each data.keys as k (k)}<input type="hidden" name="booking" value={k} />{/each}
			{#if lastHour === null}<button class="key key-action big" name="want" value="need" formnovalidate aria-current={want === 'need' ? 'true' : undefined}>I need sheets</button>{/if}
			<button class="key key-action big" formmethod="POST" formaction={`?/have&${data.bookingQs}`} formnovalidate aria-current={want === 'have' ? 'true' : undefined}>I already have sheets</button>
		</form>
		{#if want === 'need'}
			<form method="POST" action={`?/need&${data.bookingQs}`} class="paper panel" novalidate>
				<SheetsQuestions {typed} addressOnFile={data.addressOnFile} {countError} />
				{#if form?.error && sent}<p class="q err" role="alert">{form.error}</p>{/if}
				<div class="q end">
					<Button variant="primary">Save</Button>
					<a class="back" href={backHref}>Back</a>
				</div>
			</form>
		{:else}
			<p><a class="back" href={backHref}>Back</a></p>
		{/if}
	</main>
{/if}

<style>
	h1,
	p {
		margin: 0;
	}
	main {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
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
	.call-card h2 {
		margin: 0;
		color: var(--text-strong);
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
		border-top: 1px solid var(--rule);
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
