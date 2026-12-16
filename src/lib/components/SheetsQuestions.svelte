<script lang="ts">
	// The count question and the two ways to get sheets (spec 4.3), in the words
	// of spec 11 and N7. Shared by the Sheets step, booked-shift Change, and More sheets.
	// The count box starts empty, so a volunteer types a number rather than taking a default.
	// The server checks the count and sends back "How many sheets? Type a number." to show under
	// the box (B4, 2026-12-12); the browser's own check is off (`novalidate` on each form), so the
	// message reads the same with or without script. No grey example
	// number: a grey 4 read as an answer, so Next looked dead (Dennis, 2026-12-12).
	// For no-JS support, the drop-off details block is always rendered inside the drop-off option
	// and revealed via CSS `:has()` when "I will need them dropped off" is checked.
	let {
		typed,
		addressOnFile = null,
		countError = null,
		howError = null
	}: {
		typed: { n: string; how: string; deliverTo?: string; instructions?: string };
		addressOnFile?: string | null;
		/** B4: the server's message for an empty or unusable count, shown under the box. */
		countError?: string | null;
		howError?: string | null;
	} = $props();
</script>

<div class="q">
	<label class="l" for="need">Each sheet has 10 signature rows. How many sheets would you like?</label>
	<p class="quiet" id="need-hint">Most people take 3 to 5 sheets.</p>
	<input
		id="need"
		name="n"
		type="number"
		inputmode="numeric"
		min="1"
		max="500"
		aria-required="true"
		aria-invalid={countError ? 'true' : undefined}
		aria-describedby={countError ? 'need-hint need-err' : 'need-hint'}
		value={typed.n}
	/>
	{#if countError}<p class="err" id="need-err" role="alert">{countError}</p>{/if}
</div>
<fieldset class="q">
	<legend class="l">How do you want to get them?</legend>
	{#if howError}<p class="err" role="alert">{howError}</p>{/if}
	<label class="choice"><input type="radio" name="how" value="pickup" checked={typed.how === 'pickup'} /><span>I can pick them up <small>We'll message you soon with where and when.</small></span></label>
	<label class="choice"><input type="radio" name="how" value="dropoff" checked={typed.how === 'dropoff'} /><span>I will need them dropped off <small>We'll message you soon.</small></span></label>
	<div class="dropoff-details">
		<div class="dropoff-note">
			<label class="l" for="drop-to">Drop-off address</label>
			<input
				id="drop-to"
				name="deliverTo"
				type="text"
				maxlength="300"
				value={typed.deliverTo ?? addressOnFile ?? ''}
				placeholder={addressOnFile ? undefined : 'Street, unit, city, ZIP (or leave blank and we will ask)'}
			/>
		</div>
		<div class="dropoff-note">
			<label class="l" for="drop-instructions">Delivery instructions <span class="quiet">(optional)</span></label>
			<textarea
				id="drop-instructions"
				name="instructions"
				rows="2"
				maxlength="500"
				placeholder="Gate code, unit number, or where to leave them"
			>{typed.instructions ?? ''}</textarea>
		</div>
	</div>
</fieldset>

<style>
	p {
		margin: 0;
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
	.err {
		color: var(--danger);
		font-weight: 700;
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
	.dropoff-details {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding-left: var(--space-4);
		border-left: 2px solid var(--rule);
	}
	.dropoff-note {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.dropoff-note input[type='text'],
	.dropoff-note textarea {
		max-width: 28rem;
		width: 100%;
		box-sizing: border-box;
	}
	@supports selector(:has(*)) {
		.q:not(:has(input[value='dropoff']:checked)) .dropoff-details {
			display: none;
		}
	}
</style>
