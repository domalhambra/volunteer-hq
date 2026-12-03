<script lang="ts">
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Set the priorities | Volunteer HQ</title>
</svelte:head>

<main>
	<p><a href={`/week?week=${data.monday}`}>Back to the week</a></p>
	<h1>Set the priorities</h1>
	<p>For the week that starts {data.range}. Up to 4 places or events, most important first.</p>
	<form method="POST" class="card" style="display: flex; flex-direction: column; gap: 0.75rem">
		{#each [1, 2, 3, 4] as r (r)}
			<label for={`p${r}`}>Priority {r}</label>
			<select id={`p${r}`} name={`p${r}`}>
				<option value="">None</option>
				{#each data.choices as c (c.key)}
					<option value={c.key} selected={data.current[r - 1] === c.key}>{c.name}</option>
				{/each}
			</select>
		{/each}
		<label for="note">A note for whoever places people (you can leave this empty)</label>
		<textarea id="note" name="note" rows="3">{data.note}</textarea>
		<p><button class="button" type="submit">Save the priorities</button></p>
	</form>
</main>
