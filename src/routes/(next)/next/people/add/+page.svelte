<script lang="ts">
	import AddPerson from '../../../../../lib/next/AddPerson.svelte';
</script>

<svelte:head>
	<title>Add a Person · Volunteer HQ</title>
</svelte:head>

<main class="wrap add-page">
	<div class="back-row">
		<a class="key next-key" href="/next/people">Back to People</a>
	</div>

	<h1>Add a Person</h1>

	<AddPerson standalone />
</main>

<style>
	.add-page {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding-top: var(--space-3);
		padding-bottom: var(--space-6);
	}
	.back-row {
		display: flex;
		align-items: center;
	}
</style>
