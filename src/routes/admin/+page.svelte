<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../lib/components/Button.svelte';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Admin | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<h1>Admin</h1>

	<section class="paper">
		<div class="plate"><h2>Create a group</h2></div>
		<div class="card">
			{#if form?.createError}<p class="attention" role="alert">{form.createError}</p>{/if}
			{#if form?.created}<p>Created {form.created}.</p>{/if}
			<form method="POST" action="?/createGroup" class="stack">
				<label class="field">Name <input type="text" name="name" required /></label>
				<label class="field">Time zone <input type="text" name="time_zone" value="America/New_York" required /></label>
				<p><Button variant="primary">Create group</Button></p>
			</form>
		</div>
	</section>

	<section class="paper">
		<div class="plate"><h2>Add someone</h2></div>
		<div class="card">
			{#if form?.addError}<p class="attention" role="alert">{form.addError}</p>{/if}
			{#if form?.added}<p>Added {form.added}.</p>{/if}
			<form method="POST" action="?/addPerson" class="stack">
				<label class="field">
					Group
					<select name="org_id" required>
						{#each data.groups as group (group.id)}
							<option value={group.id}>{group.name}</option>
						{/each}
					</select>
				</label>
				<label class="field">Google address <input type="email" name="email" required /></label>
				<label class="field">
					Role
					<select name="role" required>
						<option value="organizer">Organizer</option>
						<option value="viewer">Viewer</option>
					</select>
				</label>
				<p><Button variant="action">Add person</Button></p>
			</form>
		</div>
	</section>

	<form method="POST" action="/sign-out">
		<Button variant="row">Sign out</Button>
	</form>
</main>
