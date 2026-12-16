<script lang="ts">
	let {
		back = '',
		showPickupWhere = false,
		addressOnFile = null,
		returnPlace = 'address',
		returnOther = '',
		backError = null,
		pickupWhereError = null
	}: {
		back?: string;
		showPickupWhere?: boolean;
		addressOnFile?: string | null;
		returnPlace?: 'address' | 'other' | string;
		returnOther?: string;
		backError?: string | null;
		pickupWhereError?: string | null;
	} = $props();
</script>

<fieldset class="q return-q">
	<legend><strong>Signed sheets are precious. How should they get back to us?</strong></legend>
	{#if backError}<p class="err" role="alert">{backError}</p>{/if}
	<label class="choice"><input type="radio" name="back" value="pickup" checked={back === 'pickup'} />Please pick them up from me</label>
	{#if showPickupWhere}
		<div class="pickup-where">
			<fieldset class="subq">
				<legend class="subl">Where should we pick them up?</legend>
				{#if pickupWhereError}<p class="err" role="alert">{pickupWhereError}</p>{/if}
				{#if addressOnFile}
					<label class="choice">
						<input type="radio" name="returnPlace" value="address" checked={returnPlace !== 'other'} />
						<span>My address: {addressOnFile}</span>
					</label>
					<label class="choice">
						<input type="radio" name="returnPlace" value="other" checked={returnPlace === 'other'} />
						<span>
							Somewhere else
							<small class="quiet">(please contact us if this changes, and we'll confirm with you before picking them up)</small>
						</span>
					</label>
					<div class="other-box">
						<label class="subl" for="return-other">Where?</label>
						<input id="return-other" name="returnOther" type="text" maxlength="300" value={returnOther} />
					</div>
				{:else}
					<label class="subl" for="return-other">Address or place</label>
					<input id="return-other" name="returnOther" type="text" maxlength="300" value={returnOther} />
					<p class="quiet">(please contact us if this changes, and we'll confirm with you before picking them up)</p>
				{/if}
			</fieldset>
		</div>
	{/if}
	<label class="choice"><input type="radio" name="back" value="bring" checked={back === 'bring'} />I'll bring them to you</label>
	<p class="quiet">You'll hear from us soon to schedule pickup or drop-off. Only an organizer collects signed sheets.</p>
</fieldset>

<style>
	p {
		margin: 0;
	}
	.q {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
		margin: 0;
		padding: var(--pad-card);
		border: 0;
		border-top: 1px solid var(--rule);
		color: var(--text);
	}
	.q > legend {
		float: left;
		width: 100%;
		padding: 0;
		margin-bottom: var(--space-2);
		color: var(--text-strong);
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
	.pickup-where {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding-left: var(--space-4);
		border-left: 2px solid var(--rule);
	}
	.subq {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		border: 0;
	}
	.subl {
		padding: 0;
		font-weight: 700;
		color: var(--text-strong);
	}
	.other-box {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.pickup-where input[type='text'] {
		max-width: 28rem;
		width: 100%;
		box-sizing: border-box;
	}
	.err {
		color: var(--danger);
		font-weight: 700;
	}
	@supports selector(:has(*)) {
		.return-q:not(:has(input[name='back'][value='pickup']:checked)) .pickup-where {
			display: none;
		}
		.pickup-where:not(:has(input[name='returnPlace'][value='other']:checked)) .other-box {
			display: none;
		}
	}
</style>
