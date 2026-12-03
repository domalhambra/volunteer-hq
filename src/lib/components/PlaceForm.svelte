<script lang="ts">
	import Button from './Button.svelte';
	let {
		values = {},
		changing = false,
		submit
	}: {
		values?: {
			name?: string;
			address?: string | null;
			area?: string | null;
			days?: number[];
			times?: { start: string; end: string }[];
			spots?: number;
		};
		changing?: boolean;
		submit: string;
	} = $props();
	const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
	const areas = ['Northwest', 'Northeast', 'Southeast', 'Southwest'];
	const times = $derived([...(values.times ?? []), { start: '', end: '' }, { start: '', end: '' }].slice(0, Math.max(3, (values.times?.length ?? 0) + 1)));
</script>

<div class="stack">
	<label class="field" for="pname">What do you call it?<input id="pname" type="text" name="name" value={values.name ?? ''} required /></label>
	<label class="field" for="paddress">Address<span class="quiet">Volunteers see this so they can find it. You can add it later.</span><input id="paddress" type="text" name="address" value={values.address ?? ''} /></label>
	<fieldset>
		<legend>Part of town</legend>
		{#each areas as a (a)}
			<label class="choice"><input type="radio" name="area" value={a} checked={values.area === a} />{a}</label>
		{/each}
	</fieldset>
	{#if !changing}
		<fieldset>
			<legend>How often do people go there?</legend>
			<label class="choice"><input type="radio" name="often" value="weekly" checked />Every week. It repeats on its own.</label>
			<label class="choice"><input type="radio" name="often" value="once" />Just once. A one-time event on one date.</label>
		</fieldset>
	{/if}
	<fieldset>
		<legend>Which days? (for every week)</legend>
		{#each days as d, i (d)}
			<label class="choice"><input type="checkbox" name="day" value={i + 1} checked={values.days?.includes(i + 1)} />{d}</label>
		{/each}
	</fieldset>
	{#if !changing}
		<label class="field" for="pdate">Which date? (for just once)<input id="pdate" type="date" name="date" class="short" /></label>
	{/if}
	<fieldset>
		<legend>What time?</legend>
		<p class="quiet full">
			Long day? Add each shift as its own time, like 8 to 10 am, then 10 am to noon. Leave a row empty if you do not need it.
		</p>
		{#each times as t, i (i)}
			<div class="row full">
				<label for={`start${i}`}>From</label>
				<input id={`start${i}`} type="time" name="start" value={t.start} />
				<label for={`end${i}`}>to</label>
				<input id={`end${i}`} type="time" name="end" value={t.end} />
			</div>
		{/each}
	</fieldset>
	<label class="field" for="pspots">How many people each time?<input id="pspots" type="number" name="spots" min="1" max="99" value={values.spots ?? 2} /></label>
	{#if !changing}
		<fieldset>
			<legend>Who can sign up for it? (for just once)</legend>
			<label class="choice"><input type="radio" name="who" value="open" checked />Volunteers can pick it themselves</label>
			<label class="choice"><input type="radio" name="who" value="private" />Keep it private. You place people yourself.</label>
		</fieldset>
	{/if}
	<p><Button variant="primary">{submit}</Button></p>
	<p class="quiet">You can change any of this later.</p>
</div>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--gap-item);
	}
	.full {
		flex-basis: 100%;
	}
	.short {
		max-width: 14rem;
	}
</style>
