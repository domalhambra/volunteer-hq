<script lang="ts">
	// I need more sheets for this shift (spec 4.5, D2b, N7): the count and how
	// questions of 4.3 (with drop-off details), then Send. Works without JavaScript.
	import type { PageProps } from './$types';
	import TurnedOff from '../../../../../lib/components/TurnedOff.svelte';
	import Button from '../../../../../lib/components/Button.svelte';
	import SheetsQuestions from '../../../../../lib/components/SheetsQuestions.svelte';
	let { data, form }: PageProps = $props();
	const typed = $derived(form?.typed ?? { n: '', how: '', instructions: '' });
</script>

<svelte:head>
	<title>{data.off ? 'This link is turned off' : 'More sheets for your shift'} | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if data.off}
	<TurnedOff off={data} />
{:else}
	<main class="wrap">
		<p><a class="back" href={`/v/${data.token}`}>Back</a></p>
		<h1>More sheets for your shift</h1>
		<p class="quiet">{data.subline}</p>
		{#if data.sameDay}
			<p class="attention" role="status">Your shift is today, so timing is tight. We'll do our best to get extra sheets to you in time, and we'll let you know right away if we can't.</p>
		{/if}
		<form method="POST" action={`?/send&shift=${encodeURIComponent(data.shiftKey)}`} class="paper panel" novalidate>
			<input type="hidden" name="shift" value={data.shiftKey} />
			<SheetsQuestions {typed} addressOnFile={data.addressOnFile} countError={form && 'countError' in form ? String(form.countError) : null} />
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
