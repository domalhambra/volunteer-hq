<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	let { data, form }: PageProps = $props();
	const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
</script>

<svelte:head>
	<title>When are you free? | {data.group}</title>
</svelte:head>

<main class="wrap">
	<p class="quiet">{data.group}</p>
	{#if data.done}
		<h1>Thank you</h1>
		<p class="paper card">Your organizer has your days. You'll hear back about where to go.</p>
	{:else}
		<h1>When are you free?</h1>
		<p>For {data.range}.</p>
		{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
		<form method="POST" class="stack">
			<label for="email">Your email</label>
			<input id="email" type="email" name="email" autocomplete="email" required />
			<label for="name">Your name (you can skip this if the organizer knows you)</label>
			<input id="name" type="text" name="name" autocomplete="name" />
			<fieldset>
				<legend>Which days?</legend>
				{#each days as d, i (d)}<label class="choice"><input type="checkbox" name="day" value={i + 1} />{d}</label>{/each}
			</fieldset>
			<fieldset>
				<legend>What time of day?</legend>
				{#each data.times as t (t)}<label class="choice"><input type="checkbox" name="time" value={t} />{t}</label>{/each}
			</fieldset>
			<fieldset>
				<legend>Parts of town</legend>
				{#each data.areas as a (a)}<label class="choice"><input type="checkbox" name="area" value={a} />{a}</label>{/each}
			</fieldset>
			<div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" type="text" name="website" tabindex="-1" autocomplete="off" /></div>
			<p><Button variant="primary">Send my days</Button></p>
		</form>
	{/if}
</main>
