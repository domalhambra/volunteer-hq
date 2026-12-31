<script lang="ts">
	import AddPerson from '../../../../../lib/next/AddPerson.svelte';
	import EmailHistory from '../../../../../lib/next/emails/EmailHistory.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Email History · Emails · Volunteer HQ</title></svelte:head>

<main class="wrap history-page">
	<div class="sub-head">
		<a class="key next-key back-btn" href="/next/emails">Back to Emails</a>
		<h1 class="history-title">Email History</h1>
		<div class="sub-head-adder">
			<AddPerson />
		</div>
	</div>

	<EmailHistory data={data.history} />
</main>

<style>
	.history-page {
		display: grid;
		gap: var(--space-3);
		padding-top: var(--space-4);
	}
	.sub-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	.sub-head-adder {
		margin-inline-start: auto;
	}
	.back-btn {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		text-decoration: none;
	}
	.history-title {
		margin: 0;
		font-size: var(--fs-title);
		font-weight: 600;
		color: var(--text);
	}
</style>
