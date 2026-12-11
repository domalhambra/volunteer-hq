<script lang="ts">
	// The count question and the two ways to get sheets (spec 4.3), in the words
	// of spec 11. Shared by the Sheets step and I need more sheets (4.5), which
	// put them in their own forms. The count box starts empty with a grey 4 and is
	// required, so a volunteer types a number rather than taking a default; the
	// server rejects an empty count too (Dom, 2026-12-09).
	let { typed }: { typed: { n: string; how: string } } = $props();
</script>

<div class="q">
	<label class="l" for="need">Each sheet has 10 signature rows. How many sheets would you like?</label>
	<p class="quiet" id="need-hint">Most people use 3 to 5 sheets a shift.</p>
	<input id="need" name="n" type="number" inputmode="numeric" min="1" max="500" placeholder="4" required aria-describedby="need-hint" value={typed.n} />
</div>
<fieldset class="q">
	<legend class="l">How do you want to get them?</legend>
	<label class="choice"><input type="radio" name="how" value="pickup" checked={typed.how === 'pickup'} /><span>I can pick them up <small>We'll figure out who you can get them from.</small></span></label>
	<label class="choice"><input type="radio" name="how" value="dropoff" checked={typed.how === 'dropoff'} /><span>I will need them dropped off</span></label>
	<p class="quiet">You'll hear from us soon to schedule pickup or drop-off.</p>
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
</style>
