<script lang="ts">
	import type { Message } from '../schedule/messages';
	import { gmailLink } from '../schedule/messages';
	import CopyBlock from './CopyBlock.svelte';
	let {
		message,
		title,
		sent = null,
		back = ''
	}: { message: Message; title: string; sent?: string | null; back?: string } = $props();
</script>

<article class="card msg" class:done={!!sent}>
	<h3>{title}</h3>
	{#if sent}
		<p class="quiet">You marked this sent on {sent}.</p>
	{:else}
		{#if message.to.length}
			<CopyBlock label={message.bcc ? 'Addresses for Bcc' : 'Address'} text={message.to.join(', ')} />
			{#if message.bcc}<p class="quiet">Paste them into Bcc, not To. Then nobody sees anyone else's address.</p>{/if}
		{:else}
			<p class="attention">No email address on file. Text or call instead.</p>
		{/if}
		<CopyBlock label="Subject" text={message.subject} />
		<CopyBlock label="Message" text={message.body} />
		<div class="row">
			<a class="ghost" href={gmailLink(message)} target="_blank" rel="noopener">Open in Gmail</a>
			<form method="POST" action="/messages?/sent">
				<input type="hidden" name="about" value={message.about} />
				<input type="hidden" name="kind" value={message.kind} />
				<input type="hidden" name="person" value={message.personKey ?? ''} />
				<input type="hidden" name="back" value={back} />
				<button class="dark" type="submit">I sent it</button>
			</form>
		</div>
	{/if}
</article>

<style>
	.msg {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	h3 {
		margin: 0;
		font-size: 1.25rem;
	}
	.done {
		opacity: 0.85;
	}
</style>
