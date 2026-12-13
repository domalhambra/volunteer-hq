<script lang="ts">
	// The count question and the two ways to get sheets (spec 4.3), in the words
	// of spec 11 and N7. Shared by the Sheets step, booked-shift Change, and More sheets.
	// The count box starts empty and is required, so a volunteer types a number rather than
	// taking a default; the server rejects an empty count too (Dom, 2026-12-09). No grey example
	// number: a grey 4 read as an answer, so Next looked dead (Dennis, 2026-12-12).
	// For no-JS support, the drop-off details block is always rendered inside the drop-off option
	// and revealed via CSS `:has()` when "I will need them dropped off" is checked.
	let {
		typed,
		addressOnFile = null
	}: {
		typed: { n: string; how: string; instructions?: string };
		addressOnFile?: string | null;
	} = $props();
</script>

<div class="q">
	<label class="l" for="need">Each sheet has 10 signature rows. How many sheets would you like?</label>
	<p class="quiet" id="need-hint">Most people use 3 to 5 sheets a shift.</p>
	<input id="need" name="n" type="number" inputmode="numeric" min="1" max="500" required aria-describedby="need-hint" value={typed.n} />
</div>
<fieldset class="q">
	<legend class="l">How do you want to get them?</legend>
	<label class="choice"><input type="radio" name="how" value="pickup" checked={typed.how === 'pickup'} /><span>I can pick them up <small>We'll figure out who you can get them from.</small></span></label>
	<label class="choice"><input type="radio" name="how" value="dropoff" checked={typed.how === 'dropoff'} /><span>I will need them dropped off <small>We'll message you soon.</small></span></label>
	<div class="dropoff-details">
		{#if addressOnFile}
			<p class="quiet">Address we have on file: {addressOnFile}</p>
			<p class="quiet">If this address changed, let us know in the box below.</p>
		{:else}
			<p class="quiet">We don't have an address on file for you yet. Type your drop-off address below, or we'll ask for it when we call to schedule drop-off.</p>
		{/if}
		<div class="dropoff-note">
			<label class="l" for="drop-instructions">Anything we should know to drop them off? (you can skip this)</label>
			<textarea
				id="drop-instructions"
				name="instructions"
				rows="2"
				maxlength="500"
				placeholder="Gate code, apartment number, where to leave them, or a different drop-off address"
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
	.dropoff-note textarea {
		max-width: 28rem;
	}
	@supports selector(:has(*)) {
		.q:not(:has(input[value='dropoff']:checked)) .dropoff-details {
			display: none;
		}
	}
</style>
