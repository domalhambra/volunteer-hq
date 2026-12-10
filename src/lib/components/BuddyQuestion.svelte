<script lang="ts">
	// The buddy question (2026-12-07 call, S3-24/25; reworded 2026-12-09): with a
	// buddy or alone, if somebody is available. Choices Wants Buddy / No Buddy Wanted
	// with Lea's explanation under the question (Dom, 2026-12-09). No name is asked: Shifts Buddy
	// holds only Yes or No (Dom, 2026-12-09). Asked on the Sheets step (S2-9), or on
	// Check and book when there is no Sheets step; `answer` fills it in again when
	// the volunteer comes back. Also on the moved group's sign-up form (Dec 8),
	// whose fields join the form by `form`.
	let { answer = null, form }: { answer?: 'yes' | 'no' | null; form?: string } = $props();
</script>

<fieldset class="q" aria-describedby="buddy-help">
	<legend class="l">If somebody is available, would you prefer to go with a buddy or alone?</legend>
	<p class="help" id="buddy-help">Petitioning alone can feel intimidating, especially the first time. If another volunteer is free for the same shift, we'll try to pair you up. We can't promise a buddy.</p>
	<div class="yn">
		<input type="radio" id="buddy-yes" name="buddy" value="yes" {form} checked={answer === 'yes'} />
		<label class="choice" for="buddy-yes">Wants Buddy</label>
		<input type="radio" id="buddy-no" name="buddy" value="no" {form} checked={answer === 'no'} />
		<label class="choice" for="buddy-no">No Buddy Wanted</label>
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
	.help {
		margin: 0;
		color: var(--text);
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
</style>
