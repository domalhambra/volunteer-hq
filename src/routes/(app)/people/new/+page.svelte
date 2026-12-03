<script lang="ts">
	import type { PageProps } from './$types';
	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>Add a person | Volunteer HQ</title>
</svelte:head>

<main>
	<p><a href="/people">Back to people</a></p>
	<h1>Add a person</h1>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	<form method="POST" class="card" style="display: flex; flex-direction: column; gap: 0.75rem">
		<label for="name">Name</label>
		<input id="name" type="text" name="name" autocomplete="off" required />
		<label for="phone">Phone (you can leave this empty)</label>
		<input id="phone" type="tel" name="phone" value={form?.phone ?? ''} />
		<label for="email">Email (you can leave this empty)</label>
		<input id="email" type="email" name="email" value={form?.email ?? ''} />
		<p><button class="button" type="submit">Add this person</button></p>
	</form>
</main>
