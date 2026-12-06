<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Add a person | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href="/people">Back to people</a></p>
	<h1>Add a person</h1>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	<form method="POST" class="paper card">
		<input type="hidden" name="from" value={data.from} />
		<label class="field" for="name">Name<input id="name" type="text" name="name" autocomplete="off" required value={data.name} /></label>
		<label class="field" for="phone">Phone (you can leave this empty)<input id="phone" type="tel" name="phone" value={form?.phone ?? ''} /></label>
		<label class="field" for="email">Email (you can leave this empty)<input id="email" type="email" name="email" value={form?.email ?? ''} /></label>
		<p><Button variant="primary">Add this person</Button></p>
	</form>
</main>
