<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../../lib/components/Button.svelte';
	import { phoneWords } from '../../../../../lib/schedule/dates';
	import { actionFrom } from '../../../../../lib/components/jobLink';

	let { data, form }: PageProps = $props();
	const digits = $derived((data.phone ?? '').replace(/\D/g, ''));
	let copied = $state(false);
	const copy = async () => {
		await navigator.clipboard?.writeText(data.text);
		copied = true;
	};
</script>

<svelte:head>
	<title>Call {data.name} | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href={`/people/${encodeURIComponent(data.key)}`}>Back to {data.first}</a></p>
	<p class="quiet">Calling a new volunteer</p>
	<h1>Call {data.name} <span class="tag new">New</span></h1>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	<section class="paper">
		<div class="card">
			{#if data.phone}
				<p class="number">{phoneWords(data.phone)}</p>
				<div class="row">
					<Button variant="primary" href={`tel:${digits}`}>Call {phoneWords(data.phone)}</Button>
					<Button variant="row" href={`sms:${digits}`}>Text instead</Button>
				</div>
			{:else}
				<p class="attention">No phone number on file.</p>
			{/if}
		</div>
	</section>

	<section class="paper">
		<div class="plate"><h2>A way to start</h2></div>
		<div class="card">
			<p>{data.script}</p>
			{#if data.told.length}<p class="quiet">What {data.first} told the group: {data.told.join(' · ')}</p>{/if}
		</div>
	</section>

	<section class="paper">
		<div class="plate"><h2>What happened?</h2></div>
		<div class="card">
			{#if data.moved}
				<div class="row">
					{#each data.outcomes as [kind, label] (kind)}
						<form method="POST" action={actionFrom('?/outcome', data.from)}>
							<input type="hidden" name="from" value={data.from} />
							<input type="hidden" name="kind" value={kind} />
							<Button variant="row">{label}</Button>
						</form>
					{/each}
				</div>
				<p class="hint">One tap writes down today's date on {data.first}'s history.</p>
			{:else}
				<p class="quiet">To write down this call, type the Status, Last contact and Next step on the People tab in the workbook.</p>
			{/if}
		</div>
	</section>

	<details class="paper card" id="text">
		<summary>If you text instead</summary>
		<pre class="window copy">{data.text}</pre>
		<div class="row">
			<button class="key key-row" type="button" onclick={copy}>{copied ? 'Copied' : 'Copy the text'}</button>
			{#if data.moved}
				<form method="POST" action={actionFrom('?/outcome', data.from)}>
					<input type="hidden" name="from" value={data.from} />
					<input type="hidden" name="kind" value="texted" />
					<Button variant="row">I texted</Button>
				</form>
			{/if}
		</div>
	</details>
</main>

<style>
	.number {
		font-size: var(--fs-title);
		line-height: var(--lh-tight);
		font-weight: 700;
	}
</style>
