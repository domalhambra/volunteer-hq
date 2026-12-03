<script lang="ts">
	import type { PageProps } from './$types';
	import PlaceForm from '../../../../lib/components/PlaceForm.svelte';
	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>Add a place | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href="/places">Back to places</a></p>
	<h1>Add a place</h1>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	<form method="POST" class="paper card">
		<PlaceForm submit="Add this place" />
	</form>
</main>
