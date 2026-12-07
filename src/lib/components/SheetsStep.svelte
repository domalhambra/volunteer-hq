<script lang="ts">
	// Step 2, Sheets (spec 4.3): one screen for every picked shift. Two large
	// choices; "I need sheets" opens the count and the way to get them, in a GET
	// form, so nothing is saved until Book and Back walks the steps.
	import Button from './Button.svelte';
	import SheetsQuestions from './SheetsQuestions.svelte';

	let {
		action,
		shifts,
		swap = null,
		want,
		needHref,
		haveHref,
		backHref,
		typed,
		error = null
	}: {
		/** The own link's address: the form goes back to it with the answer in the query. */
		action: string;
		/** The picked shift keys, carried as hidden fields. */
		shifts: string[];
		swap?: string | null;
		want: 'need' | 'have' | null;
		needHref: string;
		haveHref: string;
		backHref: string;
		typed: { n: string; how: string };
		error?: string | null;
	} = $props();
	const n = $derived(shifts.length);
</script>

<h1>Petition sheets</h1>
<p>Signatures are collected on official petition sheets, so you need them at every shift.</p>
<p class="quiet">This covers your {n === 1 ? 'shift' : `${n} shifts`}. You can ask for more any time from your page.</p>
<div class="choose" role="group" aria-label="Petition sheets">
	<a class="key key-action big" href={needHref} aria-current={want === 'need' ? 'true' : undefined}>I need sheets</a>
	<a class="key key-action big" href={haveHref} aria-current={want === 'have' ? 'true' : undefined}>I already have sheets</a>
</div>
{#if want === 'need'}
	<form method="GET" {action} class="paper panel">
		{#each shifts as k (k)}<input type="hidden" name="pick" value={k} />{/each}
		{#if swap}<input type="hidden" name="swap" value={swap} />{/if}
		<input type="hidden" name="step" value="check" />
		<input type="hidden" name="want" value="need" />
		<SheetsQuestions {typed} />
		{#if error}<p class="q err" role="alert">{error}</p>{/if}
		<div class="q end">
			<Button variant="primary">Next</Button>
			<a class="back" href={backHref}>Back</a>
		</div>
	</form>
{:else}
	<p><a class="back" href={backHref}>Back</a></p>
{/if}

<style>
	h1,
	p {
		margin: 0;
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
