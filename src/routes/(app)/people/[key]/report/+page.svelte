<script lang="ts">
	import type { PageProps } from './$types';
	import ReportForm from '../../../../../lib/components/ReportForm.svelte';
	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Enter {data.first}'s report | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href={data.from}>Back</a></p>
	<h1>Enter {data.first}'s report</h1>
	<p>{data.name}, {data.report.shift}. The report goes on the record with your name.</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	{#if data.report.locked}
		<p>{data.report.locked}</p>
	{:else}
		<div class="paper card">
			<ReportForm
				id="report"
				action=""
				first={data.first}
				booking={data.report.booking}
				values={data.report.values}
				spots={data.report.spots}
				members={data.report.members}
				keep={data.report.keep}
				petitionOn={data.report.petitionOn}
				from={data.from}
				primary
			/>
		</div>
	{/if}
</main>
