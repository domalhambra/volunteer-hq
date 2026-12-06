<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import CopyBlock from '../../../lib/components/CopyBlock.svelte';
	import MessageCard from '../../../lib/components/MessageCard.svelte';
	import { timeWords } from '../../../lib/schedule/dates';
	import { withFrom } from '../../../lib/components/jobLink';
	import NextStop from '../../../lib/components/NextStop.svelte';
	let { data }: PageProps = $props();
	const titleOf: Record<string, string> = { booked: "You're booked", changed: 'Shift changed' };
</script>

<svelte:head>
	<title>Messages to send | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	<div class="head">
		<div class="head-title">
			{#if !('single' in data && data.single)}<p class="quiet">
				{data.waiting === 0 ? 'Nothing waiting to send.' : `${data.waiting} ${data.waiting === 1 ? 'message is' : 'messages are'} waiting.`}
			</p>{/if}
			<h1>Messages to send</h1>
		</div>
		{#if !('single' in data && data.single)}<div class="tools">
			<Button variant="action" href="/week/email">Write the week's email</Button>
			<Button variant="action" href={withFrom('/people/ask-free', '/messages')} job>Write an ask-who-is-free email</Button>
		</div>{/if}
	</div>
	<p class="quiet">
		The app writes each message. You send it from your own email. Then tap "I sent it", and the date goes on the person's
		contact history.{data.moved ? '' : ' Volunteers answer by replying to you; change the workbook with their answer.'}
	</p>

	{#if data.one || data.back}
		{#if data.one}
			<MessageCard message={data.one} title={`To ${data.one.toName ?? 'one person'}`} sent={data.sent[data.one.about] ?? null} back={data.back} dismissable />
		{:else}
			<p class="quiet">There is nothing to send for that now.</p>
		{/if}
		<p><Button variant="row" href={data.back}>Back</Button></p>
	{/if}

	{#each data.days as day (day.date)}
		<section class="group">
			<h2>Reminders for {day.title}</h2>
			{#if day.groups.length === 0}<p class="quiet">Nobody is booked that day.</p>{/if}
			{#each day.groups as g (g.shift.key)}
				<div class="stack">
					<h3>{g.shift.where.name}, {timeWords(g.shift.start, g.shift.end)}</h3>
					{#if g.together}
						<details>
							<summary>Or send one email to everyone at {g.shift.where.name}, in Bcc</summary>
							<MessageCard message={g.together} title={`Everyone at ${g.shift.where.name}`} sent={data.sent[g.together.about] ?? null} dismissable />
						</details>
					{/if}
					{#each g.each as m (m.about)}
						<MessageCard message={m} title={`To ${m.toName ?? 'one person'}`} sent={data.sent[m.about] ?? null} dismissable />
					{/each}
					{#if g.shift.people.some((p) => p.state === 'pencilled')}
						<p class="quiet">Tentative people get no reminder until they say yes.</p>
					{/if}
				</div>
			{/each}
		</section>
	{/each}

	{#if data.reports.length}
		<section class="group">
			<h2>Signature collection reports to ask for · {data.reports.length}</h2>
			{#each data.reports as m (m.about)}
				<MessageCard message={m} title={`To ${m.toName ?? 'one person'}`} sent={data.sent[m.about] ?? null} dismissable />
			{/each}
		</section>
	{/if}

	{#if data.others.length}
		<section class="group">
			<h2>After changes you made</h2>
			{#each data.others as m (m.about)}
				<MessageCard message={m} title={`${titleOf[m.kind] ?? 'Message'}, to ${m.toName ?? 'one person'}`} sent={data.sent[m.about] ?? null} dismissable />
			{/each}
		</section>
	{/if}

	{#if data.text}
		<section class="paper">
			<div class="plate"><h2>Tomorrow as a text message</h2></div>
			<div class="card"><CopyBlock label="Text" text={data.text} /></div>
		</section>
	{/if}
	{#if data.nextStop}<NextStop {...data.nextStop} />{/if}
</main>

<style>
	h3 {
		font-size: var(--fs-h2);
		line-height: var(--lh-tight);
	}
</style>
