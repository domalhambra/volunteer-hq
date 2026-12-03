<script lang="ts">
	import type { PageProps } from './$types';
	import MessageCard from '../../../../lib/components/MessageCard.svelte';
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Send the link | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href={`/people/${encodeURIComponent(data.key)}`}>Back to {data.name}</a></p>
	<h1>Send {data.name?.split(' ')[0]} their link</h1>
	<MessageCard message={data.message} title="Your link" sent={data.sent} back={`/people/${encodeURIComponent(data.key)}`} />
</main>
