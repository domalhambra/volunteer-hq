<script lang="ts">
	import type { PageProps } from './$types';
	import SheetsForm from '../../../../../lib/components/SheetsForm.svelte';
	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Answer for {data.first} | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href={data.from}>Back</a></p>
	<h1>Answer for {data.first}</h1>
	<p>{data.name}{data.when ? `, for the shift on ${data.when}` : ''}. Your answer goes on the record with your name.</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	<div class="paper card">
		<SheetsForm
			id="answer"
			action=""
			first={data.first}
			bookings={[{ key: data.booking, label: '', checked: true }]}
			values={data.values}
			spots={data.spots}
			printOwn={data.printOwn}
			from={data.from}
			primary
		/>
	</div>
</main>
