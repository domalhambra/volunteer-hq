<script lang="ts">
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Admin | Volunteer HQ</title>
</svelte:head>

<main>
	<h1>Admin</h1>

	<section>
		<h2>Create a group</h2>
		{#if form?.createError}<p class="attention" role="alert">{form.createError}</p>{/if}
		{#if form?.created}<p>Created {form.created}.</p>{/if}
		<form method="POST" action="?/createGroup">
			<label>Name <input name="name" required /></label>
			<label>Time zone <input name="time_zone" value="America/New_York" required /></label>
			<button class="primary" type="submit">Create group</button>
		</form>
	</section>

	<section>
		<h2>Add someone</h2>
		{#if form?.addError}<p class="attention" role="alert">{form.addError}</p>{/if}
		{#if form?.added}<p>Added {form.added}.</p>{/if}
		<form method="POST" action="?/addPerson">
			<label>
				Group
				<select name="org_id" required>
					{#each data.groups as group (group.id)}
						<option value={group.id}>{group.name}</option>
					{/each}
				</select>
			</label>
			<label>Google address <input name="email" type="email" required /></label>
			<label>
				Role
				<select name="role" required>
					<option value="organizer">Organizer</option>
					<option value="viewer">Viewer</option>
				</select>
			</label>
			<button class="secondary" type="submit">Add person</button>
		</form>
	</section>

	<form method="POST" action="/sign-out">
		<button class="secondary" type="submit">Sign out</button>
	</form>
</main>

<style>
	main {
		max-width: 36rem;
		margin: 0 auto;
		padding: 3rem 1.5rem;
	}

	section {
		margin-bottom: 2.5rem;
	}

	label {
		display: block;
		margin-bottom: 1rem;
		color: #4a4f5a;
	}

	input,
	select {
		display: block;
		width: 100%;
		margin-top: 0.25rem;
		padding: 0.5rem;
		border: 1px solid #4a4f5a;
		border-radius: 0.375rem;
		background: #fff;
		color: #16181d;
		font: inherit;
	}

	button {
		padding: 0.75rem 1.5rem;
		border-radius: 0.5rem;
		font: inherit;
		font-weight: 700;
		cursor: pointer;
	}

	.primary {
		border: 0;
		background: #1d4ed8;
		color: #fff;
	}

	.secondary {
		border: 2px solid #1d4ed8;
		background: transparent;
		color: #1d4ed8;
	}

	.attention {
		padding: 0.75rem 1rem;
		border-radius: 0.5rem;
		background: #fff4e5;
		color: #7a3e00;
	}
</style>
