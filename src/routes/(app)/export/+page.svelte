<script lang="ts">
	import Button from '../../../lib/components/Button.svelte';
</script>

<svelte:head>
	<title>Take a copy | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<h1>Take a copy of everything</h1>
	<p class="lead">One spreadsheet with all of it: people, shifts, places, events, availability, priorities, the petition tabs, and the history of every change (Excel keeps the name History for itself, so that tab is Change history).</p>
	<p>It opens in Excel or Google Sheets. The tabs have the same names as your workbook.</p>
	<p class="attention">It holds phone numbers and home addresses. Keep it somewhere private.</p>
	<p><Button variant="primary" href="/export/file">Download the spreadsheet</Button></p>
</main>
