<script lang="ts">
	// Step 2, Sheets (spec 4.3): one screen for every picked shift. Two large
	// choices; "I need sheets" opens the count and the way to get them, in a GET
	// form, so nothing is saved until Book and Back walks the steps.
	import Button from './Button.svelte';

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
		<div class="q">
			<label class="l" for="need">Each sheet has 10 signature rows. How many sheets would you like?</label>
			<input id="need" name="n" type="number" inputmode="numeric" min="1" max="500" value={typed.n} />
		</div>
		<fieldset class="q">
			<legend class="l">How do you want to get them?</legend>
			<label class="choice"><input type="radio" name="how" value="pickup" checked={typed.how === 'pickup'} /><span>I'll pick them up from someone <small>We'll figure out who you can get them from.</small></span></label>
			<label class="choice"><input type="radio" name="how" value="dropoff" checked={typed.how === 'dropoff'} /><span>Please drop them off</span></label>
			<p class="quiet">We message you to set when and where.</p>
		</fieldset>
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
	.l {
		padding: 0;
		font-weight: 700;
		color: var(--text-strong);
	}
	legend.l {
		float: left;
		width: 100%;
	}
	input[type='number'] {
		width: 7rem;
		font-size: var(--fs-h2);
	}
	.choice {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		min-height: var(--control-min);
		color: var(--text);
	}
	.choice small {
		display: block;
		font-size: var(--fs-body);
		color: var(--text-muted);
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
