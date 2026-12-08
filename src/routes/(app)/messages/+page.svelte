<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import MessageCard from '../../../lib/components/MessageCard.svelte';
	import MessageFolds from '../../../lib/components/MessageFolds.svelte';
	import { withFrom } from '../../../lib/components/jobLink';
	import NextStop from '../../../lib/components/NextStop.svelte';
	import { shown } from '../../../lib/pages';
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Messages to send | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	{#if data.single}
		<!-- The single-email job page that Pipeline and People open (spec 5.4): as it was. -->
		<h1>Messages to send</h1>
		<p class="quiet">
			The app writes each message. You send it from your own email. Then tap "I sent it", and the date goes on the person's
			contact history.{data.moved ? '' : ' Volunteers answer by replying to you; change the workbook with their answer.'}
		</p>
		{#if data.one}
			<MessageCard message={data.one} title={`To ${data.one.toName ?? 'one person'}`} sent={data.sent[data.one.about] ?? null} back={data.back} dismissable />
		{:else}
			<p class="quiet">There is nothing to send for that now.</p>
		{/if}
		<p><Button variant="row" href={data.back}>Back</Button></p>
	{:else}
		<!-- The step home (spec 5.1, mockup #grouped). -->
		<div class="intro">
			<h1>Messages to send</h1>
			<p class="quiet">Pick a step. You send one email at a time.</p>
		</div>
		<ul class="step-keys">
			{#each data.steps as s (s.slug)}
				<li>
					{#if s.count && s.next}
						<a class="step-key" href={`/messages/${s.slug}`}>
							<span class="name">{s.name}</span>
							<span class="count">{s.count} to send</span>
							<span class={s.next.soon ? 'next soon' : 'next'}>Next: {s.next.name}. {s.next.words}.</span>
						</a>
					{:else}
						<div class="step-key done">
							<span class="name">{s.name}</span>
							<span>All sent</span>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
		<p class="others quiet">
			Other emails: <a href="/week/email">Write the week's email</a>{#if shown('people', data.frame?.hidden)} · <a href={withFrom('/people/ask-free', '/messages')} data-job="">Ask who is free next week</a>{/if} · <a href="/messages/tomorrow">Tomorrow as a text</a>
		</p>
		<MessageFolds sent={data.sentToday} notSending={data.notSending} back="/messages" />
	{/if}
	{#if data.nextStop && shown('pipeline', data.frame?.hidden)}<NextStop {...data.nextStop} />{/if}
</main>

<style>
	.intro {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.step-keys {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		max-width: 40rem;
	}
	/* A step: a whole-width metal key, as tall as two controls (mockup .mq-tile). */
	.step-key {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-3);
		padding: var(--space-4);
		min-height: calc(var(--control-h) + var(--space-6) - var(--space-2));
		border: 1px solid var(--control-edge);
		border-radius: var(--radius);
		background-color: var(--metal-lo);
		background-image: var(--metal);
		box-shadow: var(--bevel-hi-control), var(--bevel-lo), var(--drop-control);
		color: var(--text-strong);
		text-decoration: none;
	}
	a.step-key:hover {
		background-image: var(--metal-hover);
		color: var(--text-strong);
	}
	a.step-key:hover .name {
		text-decoration: underline;
		text-decoration-color: var(--link);
	}
	a.step-key:active {
		background: var(--sunk);
		box-shadow: var(--inset-key);
	}
	.name {
		flex: 1 1 16rem;
		font-size: var(--fs-h2);
		font-weight: 700;
		line-height: var(--lh-tight);
	}
	.count {
		display: inline-block;
		padding: 0 var(--space-2);
		border-radius: 999px;
		background: var(--azurite-wash);
		color: var(--link);
		font-size: var(--fs-label);
		font-weight: 700;
		line-height: 1.6;
		white-space: nowrap;
	}
	.next {
		flex: 1 1 100%;
		color: var(--text-muted);
		font-size: var(--fs-label);
	}
	.others {
		font-size: var(--fs-label);
	}
	.next.soon {
		color: var(--limonite-ink);
		font-weight: 700;
	}
	.step-key.done {
		background: var(--paper);
		box-shadow: none;
		border-color: var(--rule);
		color: var(--text-muted);
	}
	.step-key.done .name {
		color: var(--text-muted);
	}
</style>
