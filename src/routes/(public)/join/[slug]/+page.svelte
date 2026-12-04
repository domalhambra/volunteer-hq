<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	let { data, form }: PageProps = $props();
	const problem = $derived(form && 'error' in form ? form.error : null);
</script>

<svelte:head>
	<title>Sign up | {data.group}</title>
</svelte:head>

<main class="wrap">
	<p class="quiet">{data.group}</p>
	{#if data.fallback}
		{#if form?.booked}
			<h1>You're booked, {form.booked.first}</h1>
			<p class="paper card" role="status">{form.booked.where}, {form.booked.words}. The organizer will check in with you before the shift.</p>
			<p>To see your shifts or say if plans change, use the link your organizer sent you.</p>
		{:else if form?.step === 'pick'}
			<h1>Hi {form.first}</h1>
			{#if problem}<p class="attention" role="alert">{problem}</p>{/if}
			<form method="POST" class="stack">
				<input type="hidden" name="who" value={form.who} />
				<div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" type="text" name="website" tabindex="-1" autocomplete="off" /></div>
				<h2>Pick one spot</h2>
				{#each form.spots ?? [] as s (s.key)}
					<label class="choice spot">
						<input type="radio" name="shift" value={s.key} required />
						<span><strong>{s.where}</strong><br />{s.words}{#if s.address}<br /><span class="quiet">{s.address}</span>{/if}</span>
					</label>
				{:else}
					<p class="quiet">No open spots right now. The organizer will be in touch.</p>
				{/each}
				{#if form.spots?.length}<p><Button variant="primary">Book this spot</Button></p>{/if}
			</form>
		{:else}
			<h1>Pick a shift</h1>
			<p>If you have the link your organizer sent you, use that. Here you can book one shift.</p>
			{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
			<form method="POST" class="stack">
				<label for="who">Your phone number or email</label>
				<input id="who" type="text" name="who" autocomplete="email" value={form?.who ?? ''} required />
				<div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" type="text" name="website" tabindex="-1" autocomplete="off" /></div>
				<p><Button variant="primary">Find me</Button></p>
			</form>
		{/if}
	{:else if data.done !== null}
		<h1>You're in</h1>
		<p class="paper card">
			{Number(data.done) > 0
				? `You picked ${data.done} ${data.done === '1' ? 'spot' : 'spots'}. Thank you.`
				: 'Thank you. The organizer has your details.'}
		</p>
		{#if data.missed}<p class="attention">{data.missed} {data.missed === 1 ? 'spot was' : 'spots were'} taken before you. Pick another below, or the organizer will find you one.</p>{/if}
		<p>The organizer will email you a link to your own page, where you can see your shifts and say if plans change.</p>
		<p><a href={`?`}>Sign up someone else</a></p>
	{:else}
		<h1>Sign up to volunteer</h1>
		{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
		<form method="POST" class="stack">
			<h2>About you</h2>
			<label for="name">Your name</label>
			<input id="name" type="text" name="name" autocomplete="name" value={form?.name ?? ''} required />
			<label for="email">Email</label>
			<input id="email" type="email" name="email" autocomplete="email" value={form?.email ?? ''} />
			<label for="phone">Phone (you can leave this empty)</label>
			<input id="phone" type="tel" name="phone" autocomplete="tel" value={form?.phone ?? ''} />
			<fieldset>
				<legend>Parts of town you would go to</legend>
				{#each data.areas as a (a)}<label class="choice"><input type="checkbox" name="area" value={a} />{a}</label>{/each}
			</fieldset>
			<label for="note">Anything the organizer should know? (you can skip this)</label>
			<textarea id="note" name="note" rows="2"></textarea>
			<div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" type="text" name="website" tabindex="-1" autocomplete="off" /></div>

			<h2>Pick spots (you can skip this)</h2>
			{#each data.spots as s (s.key)}
				<label class="choice spot">
					<input type="checkbox" name="shift" value={s.key} />
					<span><strong>{s.where}</strong><br />{s.words}{#if s.address}<br /><span class="quiet">{s.address}</span>{/if}</span>
				</label>
			{:else}
				<p class="quiet">No open spots right now. Sign up anyway, and the organizer will be in touch.</p>
			{/each}
			<p><Button variant="primary">Sign me up</Button></p>
		</form>
	{/if}
</main>

<style>
	.spot {
		min-height: var(--control-h);
		padding-top: var(--space-2);
		padding-bottom: var(--space-2);
		align-items: flex-start;
	}
	.spot input {
		margin-top: var(--space-1);
	}
</style>
