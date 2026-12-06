<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';

	let { data, form }: PageProps = $props();
	const p = $derived(data.pair);
</script>

<svelte:head>
	<title>Sheets back from {p.first} | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href={data.back}>Back</a></p>
	<h1>How many sheets came back?</h1>
	<p>Two sheet counts for {p.first}: {p.reported} reported, {p.taken} picked up by {p.runner}.</p>
	<p class="quiet">Only the sheet count changes. The signatures stay as {p.first} reported them.</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	<section class="paper">
		<div class="card">
			<form method="POST" action="?/other">
				<input type="hidden" name="booking" value={p.bookingKey} />
				<input type="hidden" name="back" value={data.back} />
				<div class="field">
					<label for="sheets">Sheets that came back</label>
					<input id="sheets" type="number" inputmode="numeric" min="0" name="sheets" required value={form?.sheets ?? ''} />
				</div>
				<div class="row">
					<Button variant="primary">Save this count</Button>
				</div>
			</form>
		</div>
	</section>
</main>
