<script lang="ts">
	// Want a buddy? on Check and book (2026-12-07 call, S3-24/25). Yes or No; Yes
	// opens an optional box for a name. The radios sit before the box so CSS
	// alone opens it: it works without script. Never shows anyone's name.
	// Asked on the Sheets step (S2-9), or on Check and book when there is no Sheets
	// step; `answer` and `mate` fill it in again when the volunteer comes back.
	// `name` false leaves the name box out: the Sheets step's form is a GET, and a
	// typed name must never ride in a page address (Check and book asks it there).
	// Also on the moved group's sign-up form (Dec 8), whose fields join the form by `form`.
	let { answer = null, mate = '', name = true, form }: { answer?: 'yes' | 'no' | null; mate?: string; name?: boolean; form?: string } = $props();
</script>

<fieldset class="q">
	<legend class="l">If somebody is available, would you prefer to go with a buddy or alone?</legend>
	<div class="yn">
		<input type="radio" id="buddy-yes" name="buddy" value="yes" {form} checked={answer === 'yes'} />
		<label class="choice" for="buddy-yes">With a buddy</label>
		<input type="radio" id="buddy-no" name="buddy" value="no" {form} checked={answer === 'no'} />
		<label class="choice" for="buddy-no">Alone</label>
		{#if name}
			<div class="mate">
				<label for="mate">Anyone in mind? <span class="quiet">(optional)</span></label>
				<input id="mate" name="mate" {form} type="text" maxlength="80" autocomplete="off" value={mate} />
			</div>
		{/if}
	</div>
</fieldset>

<style>
	.q {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin: 0;
		padding: var(--pad-card);
		border: 0;
		border-top: 1px solid var(--rule);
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
	.yn {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.yn input[type='radio'] {
		width: 1.25rem;
		height: 1.25rem;
		margin: 0;
	}
	.choice {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		padding-right: var(--space-3);
		color: var(--text);
	}
	.mate {
		display: none;
		flex-basis: 100%;
		flex-direction: column;
		gap: var(--space-1);
	}
	#buddy-yes:checked ~ .mate {
		display: flex;
	}
	.quiet {
		color: var(--text-muted);
	}
</style>
