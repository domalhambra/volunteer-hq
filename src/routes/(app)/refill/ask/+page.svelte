<script lang="ts">
	import type { PageProps } from './$types';
	import MessageCard from '../../../../lib/components/MessageCard.svelte';
	let { data, form }: PageProps = $props();
	const self = $derived(`/refill/ask?shift=${encodeURIComponent(data.shiftKey)}&person=${encodeURIComponent(data.personKey)}`);
</script>

<svelte:head>
	<title>Ask {data.first} | Volunteer HQ</title>
</svelte:head>

<main>
	<p><a href={`/refill?shift=${encodeURIComponent(data.shiftKey)}`}>Back to people who fit</a></p>
	<h1>Ask {data.first}</h1>
	<p class="lead">{data.when}</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if data.moved && !data.held}
		<p>Asking pencils {data.first} in. The spot is held while you wait, and no "You're booked" message is written until {data.first} says yes.</p>
		<form method="POST" action={`?/pencil&shift=${encodeURIComponent(data.shiftKey)}&person=${encodeURIComponent(data.personKey)}`}>
			<button class="button" type="submit">Pencil {data.first} in and show the words</button>
		</form>
	{:else}
		{#if data.held}<p>{data.first} is pencilled in. The link lets {data.first} answer with one tap, and the answer shows up here.</p>{/if}
		{#if !data.moved}<p class="quiet">{data.first} answers by replying to you. Then change the workbook.</p>{/if}
		{#if data.sms}
			<p><a class="ghost" href={data.sms}>Copy into a text to {data.first} ({data.phone})</a></p>
		{/if}
		<MessageCard message={data.message} title={`Message to ${data.first}`} sent={data.sent} back={self} />
	{/if}
</main>
