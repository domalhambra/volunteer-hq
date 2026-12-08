<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import { actionFrom } from '../../../lib/components/jobLink';
	import { shown } from '../../../lib/pages';
	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Bring in a list | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	{#if shown('people', data.frame?.hidden)}<p><a class="back" href="/people">Back to people</a></p>{/if}
	<h1>Bring in a list</h1>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	{#if form && 'step' in form && form.step === 'match'}
		<p class="lead">{form.count} {form.count === 1 ? 'person' : 'people'} in the file. Say where each column goes.</p>
		<p class="quiet">A column with no match is kept as a note on the person. A column you leave out is stored nowhere. Columns about contributions or donations start as Leave out.</p>
		<form method="POST" action={actionFrom('?/bring', form?.from || data.from)} class="stack">
			<input type="hidden" name="from" value={form.from || data.from} />
			<input type="hidden" name="data" value={form.data} />
			<input type="hidden" name="headers" value={JSON.stringify(form.headers)} />
			{#each form.headers as h, i (i)}
				<div class="paper card">
					<label for={`col${i}`}>{h || `Column ${i + 1}`}</label>
					<p class="quiet">{form.sample.map((r) => r[i]).filter(Boolean).join(' · ') || 'Empty in the first rows'}</p>
					<select id={`col${i}`} name={`col${i}`}>
						{#each data.fields as [k, label] (k)}<option value={k} selected={form.guesses[i] === k}>{label}</option>{/each}
					</select>
				</div>
			{/each}
			<p><Button variant="primary">Bring them in</Button></p>
			<p class="quiet">Someone already on your list is matched by email, then phone. What you have for them stays; the new columns are kept as notes.</p>
		</form>
	{:else}
		<p>A CSV or an Excel file with one person per row and a header row on top.</p>
		<form method="POST" action={actionFrom('?/read', data.from)} enctype="multipart/form-data" class="paper card">
			<input type="hidden" name="from" value={data.from} />
			<label for="file">The file</label>
			<input id="file" type="file" name="file" accept=".csv,.xlsx" />
			<p><Button variant="primary">Read the file</Button></p>
			<p class="quiet">Nothing is saved until you say where each column goes.</p>
		</form>
	{/if}
</main>
