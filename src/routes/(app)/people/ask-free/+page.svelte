<script lang="ts">
	import type { PageProps } from './$types';
	import CopyBlock from '../../../../lib/components/CopyBlock.svelte';
	import { gmailLink } from '../../../../lib/schedule/messages';
	let { data }: PageProps = $props();
	const choices = [
		['noshift', 'People with no shift next week', 'Helped or signed up in the last 30 days, and not placed yet.'],
		['recent', 'Everyone who helped in the last 30 days', 'Includes people already placed next week.'],
		['all', 'Everyone with an email address', 'Your whole list.']
	] as const;
</script>

<svelte:head>
	<title>Ask who is free | Volunteer HQ</title>
</svelte:head>

<main>
	<p><a href="/week">Back to the week's plan</a></p>
	<p class="quiet">For {data.range}</p>
	<h1>Ask who is free next week</h1>
	<p>You send this from your own email. The app gets the addresses and the words ready to copy. It sends nothing itself.</p>

	<section class="card stack">
		<h2>1. Who do you want to ask?</h2>
		<div class="stack">
			{#each choices as [key, label, hint] (key)}
				<a class="ghost choicelink" href={`/people/ask-free?who=${key}`} aria-current={data.who === key ? 'true' : undefined}>
					<span><strong>{label} · {data.counts[key]}</strong><br /><span class="hint">{hint}</span></span>
				</a>
			{/each}
		</div>
		{#if data.noEmail.length}
			<details>
				<summary>{data.noEmail.length} of them have no email address</summary>
				<ul>
					{#each data.noEmail as p (p.key)}<li><a href={`/people/${encodeURIComponent(p.key)}`}>{p.name}</a></li>{/each}
				</ul>
			</details>
		{/if}
	</section>

	<section class="card stack">
		<h2>2. Copy the {data.message.to.length} addresses</h2>
		<CopyBlock label="Addresses" text={data.message.to.join(', ')} />
		<p class="quiet">Paste them into Bcc, not To. Then nobody sees anyone else's address.</p>
	</section>

	<section class="card stack">
		<h2>3. Copy the words</h2>
		<CopyBlock label="Subject" text={data.message.subject} />
		<CopyBlock label="Message" text={data.message.body} />
		<p><a class="ghost" href={gmailLink(data.message)} target="_blank" rel="noopener">Open in Gmail</a></p>
		{#if data.moved}
			<p class="quiet">Keep the link: it is how the answers get back to your week's plan.</p>
		{/if}
	</section>

	<section class="card stack">
		<h2>4. Sent it?</h2>
		{#if data.sent}<p class="quiet">You marked this sent on {data.sent}.</p>{/if}
		<form method="POST" action={`?/asked&who=${data.who}`}>
			<button class="button" type="submit">Yes, I sent it</button>
		</form>
		<p class="quiet">This marks these people as asked today, so the week's plan can show who has answered.</p>
	</section>
</main>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.choicelink {
		min-height: 3.5rem;
		padding: 0.5rem 1rem;
	}
	.hint {
		font-weight: 400;
		font-size: 1rem;
	}
</style>
