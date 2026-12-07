<script lang="ts">
	// I need more sheets (spec 4.5; mockup moreHTML): the count and how
	// questions of 4.3, then Send. Works without JavaScript.
	import type { PageProps } from './$types';
	import TurnedOff from '../../../../../lib/components/TurnedOff.svelte';
	import Button from '../../../../../lib/components/Button.svelte';
	import SheetsQuestions from '../../../../../lib/components/SheetsQuestions.svelte';
	let { data, form }: PageProps = $props();
	const typed = $derived(form?.typed ?? { n: '', how: '' });
</script>

<svelte:head>
	<title>{data.off ? 'This link is turned off' : 'More sheets'} | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if data.off}
	<TurnedOff off={data} />
{:else}
	<main class="wrap">
		<p><a class="back" href={`/v/${data.token}`}>Back</a></p>
		<h1>More sheets</h1>
		<form method="POST" action="?/send" class="paper panel">
			<SheetsQuestions {typed} />
			{#if form?.error}<p class="q err" role="alert">{form.error}</p>{/if}
			<div class="q end">
				<Button variant="primary">Send</Button>
				<a class="back" href={`/v/${data.token}`}>Back</a>
			</div>
		</form>
	</main>
{/if}

<style>
	h1,
	p {
		margin: 0;
	}
	main {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.q {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin: 0;
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
	}
	.err {
		color: var(--danger);
		font-weight: 700;
	}
	.end {
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		column-gap: var(--space-4);
	}
	.back {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		color: var(--link);
	}
</style>
