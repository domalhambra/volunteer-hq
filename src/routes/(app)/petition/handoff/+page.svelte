<script lang="ts">
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Log a handoff | Volunteer HQ</title>
</svelte:head>

<main>
	<p><a href="/petition/sheets">Back to who has sheets</a></p>
	<h1>Log a handoff</h1>
	<p>Sheets changing hands, when no plan covered it.</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	<form method="POST" class="card stack">
		<label for="person">Whose sheets? (the volunteer who holds them)</label>
		<select id="person" name="person">
			{#each data.people as p (p.key)}<option value={p.key} selected={p.key === data.person}>{p.name}</option>{/each}
		</select>
		<fieldset>
			<legend>What happened?</legend>
			<label class="choice"><input type="radio" name="what" value="Dropped off" checked />Sheets given to them</label>
			<label class="choice"><input type="radio" name="what" value="Picked up" />Sheets taken back from them</label>
		</fieldset>
		<label for="other">Handed by or to (you can leave this empty)</label>
		<input id="other" type="text" name="other" />
		<label for="date">Date</label>
		<input id="date" type="date" name="date" value={data.today} style="max-width: 14rem" />
		<label for="sheets">Sheets</label>
		<input id="sheets" type="number" name="sheets" min="0" style="max-width: 8rem" />
		<label for="signatures">Signatures on them (when taken back)</label>
		<input id="signatures" type="number" name="signatures" min="0" style="max-width: 8rem" />
		<label for="where">Where (you can leave this empty)</label>
		<input id="where" type="text" name="where" />
		<p><button class="button" type="submit">Save the handoff</button></p>
	</form>
</main>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
</style>
