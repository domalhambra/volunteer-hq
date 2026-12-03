<script lang="ts">
	import type { PageProps } from './$types';
	import CopyBlock from '../../../lib/components/CopyBlock.svelte';
	import MessageCard from '../../../lib/components/MessageCard.svelte';
	import { timeWords } from '../../../lib/schedule/dates';
	let { data }: PageProps = $props();
	const titleOf: Record<string, string> = { booked: "You're booked", changed: 'Shift changed' };
</script>

<svelte:head>
	<title>Messages to send | Volunteer HQ</title>
</svelte:head>

<main class="wide">
	<h1>Messages to send</h1>
	<p class="lead">
		{data.waiting === 0 ? 'Nothing waiting to send.' : `${data.waiting} ${data.waiting === 1 ? 'message is' : 'messages are'} waiting.`}
	</p>
	<p class="quiet">
		The app writes each message. You send it from your own email. Then tap "I sent it", and the date goes on the person's
		contact history.{data.moved ? '' : ' Volunteers answer by replying to you; change the workbook with their answer.'}
	</p>

	{#each data.days as day (day.date)}
		<section class="stack">
			<h2>Reminders for {day.title}</h2>
			{#if day.groups.length === 0}<p class="quiet">Nobody is booked that day.</p>{/if}
			{#each day.groups as g (g.shift.key)}
				<div class="card stack">
					<h3>{g.shift.where.name}, {timeWords(g.shift.start, g.shift.end)}</h3>
					{#if g.together}
						<details>
							<summary>Or send one email to everyone at {g.shift.where.name}, in Bcc</summary>
							<MessageCard message={g.together} title={`Everyone at ${g.shift.where.name}`} sent={data.sent[g.together.about] ?? null} />
						</details>
					{/if}
					{#each g.each as m (m.about)}
						<MessageCard message={m} title={`To ${m.toName ?? 'one person'}`} sent={data.sent[m.about] ?? null} />
					{/each}
					{#if g.shift.people.some((p) => p.state === 'pencilled')}
						<p class="quiet">Pencilled-in people get no reminder until they say yes.</p>
					{/if}
				</div>
			{/each}
		</section>
	{/each}

	{#if data.others.length}
		<section class="stack">
			<h2>After changes you made</h2>
			{#each data.others as m (m.about)}
				<MessageCard message={m} title={`${titleOf[m.kind] ?? 'Message'}, to ${m.toName ?? 'one person'}`} sent={data.sent[m.about] ?? null} />
			{/each}
		</section>
	{/if}

	{#if data.text}
		<section class="card stack">
			<h2>Tomorrow as a text message</h2>
			<CopyBlock label="Text" text={data.text} />
		</section>
	{/if}

	<div class="row">
		<a class="ghost" href="/week/email">Email the week</a>
		<a class="ghost" href="/people/ask-free">Ask who is free</a>
	</div>
</main>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	h3 {
		margin: 0;
	}
</style>
