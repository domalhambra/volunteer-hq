<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import CopyBlock from '../../../../lib/components/CopyBlock.svelte';
	import { gmailLink } from '../../../../lib/schedule/messages';
	import { actionFrom } from '../../../../lib/components/jobLink';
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

<main class="wrap narrow">
	<p><a class="back" href="/week">Back to the week's plan</a></p>
	<p class="quiet">For {data.range}</p>
	<h1>Ask who is free next week</h1>
	<p>You send this from your own email. The app gets the addresses and the words ready to copy. It sends nothing itself.</p>

	<section class="paper">
		<div class="plate"><h2>1. Who do you want to ask?</h2></div>
		<div class="card">
			<nav class="bank who-bank" aria-label="Who to ask">
				{#each choices as [key, label, hint] (key)}
					<a href={`/people/ask-free?who=${key}`} aria-current={data.who === key ? 'page' : undefined}>
						<span><strong>{label}</strong> <span class="count">{data.counts[key]}</span><br /><span class="quiet">{hint}</span></span>
					</a>
				{/each}
			</nav>
			{#if data.noEmail.length}
				<details>
					<summary>{data.noEmail.length} of them have no email address</summary>
					<ul>
						{#each data.noEmail as p (p.key)}<li><a href={`/people/${encodeURIComponent(p.key)}`}>{p.name}</a></li>{/each}
					</ul>
				</details>
			{/if}
		</div>
	</section>

	<section class="paper">
		<div class="plate"><h2>2. Copy the {data.message.to.length} addresses</h2></div>
		<div class="card">
			<CopyBlock label="Addresses" text={data.message.to.join(', ')} />
			<p class="quiet">Paste them into Bcc, not To. Then nobody sees anyone else's address.</p>
		</div>
	</section>

	<section class="paper">
		<div class="plate"><h2>3. Copy the words</h2></div>
		<div class="card">
			<CopyBlock label="Subject" text={data.message.subject} />
			<CopyBlock label="Message" text={data.message.body} />
			<p><Button variant="action" href={gmailLink(data.message)} target="_blank">Open in Gmail</Button></p>
			{#if data.moved}
				<p class="quiet">Keep the link: it is how the answers get back to your week's plan.</p>
			{/if}
		</div>
	</section>

	<section class="paper">
		<div class="plate"><h2>4. Sent it?</h2></div>
		<div class="card">
			{#if data.sent}<p class="quiet">You marked this sent on {data.sent}.</p>{/if}
			<form method="POST" action={actionFrom(`?/asked&who=${data.who}`, data.from)}>
				<input type="hidden" name="from" value={data.from} />
				<Button variant="primary">Yes, I sent it</Button>
			</form>
			<p class="quiet">This marks these people as asked today, so the week's plan can show who has answered.</p>
		</div>
	</section>
</main>

<style>
	.who-bank {
		display: flex;
		flex-direction: column;
		align-items: stretch;
	}
	.who-bank > a {
		min-height: var(--control-h);
		padding-top: var(--space-2);
		padding-bottom: var(--space-2);
	}
</style>
