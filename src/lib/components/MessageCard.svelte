<script lang="ts">
	import type { Message } from '../schedule/messages';
	import { gmailLink } from '../schedule/messages';
	import Button from './Button.svelte';
	import CopyBlock from './CopyBlock.svelte';
	let {
		message,
		title,
		sent = null,
		back = '',
		dismissable = false
	}: { message: Message; title: string; sent?: string | null; back?: string; dismissable?: boolean } = $props();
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
			<Button variant="row" href={gmailLink(message)} target="_blank">Open in Gmail</Button>
			<form method="POST" action="/messages?/sent">
				<input type="hidden" name="about" value={message.about} />
				<input type="hidden" name="kind" value={message.kind} />
				<input type="hidden" name="person" value={message.personKey ?? ''} />
				<input type="hidden" name="back" value={back} />
				<Button variant="row">I sent it</Button>
			</form>
			{#if dismissable}
			<form method="POST" action="/messages?/dismiss">
				<input type="hidden" name="about" value={message.about} />
				<input type="hidden" name="kind" value={message.kind} />
				<input type="hidden" name="back" value={back} />
				<Button variant="row">Dismiss</Button>
			</form>
			{/if}
		</div>
	{/if}
</article>

<style>
	h3 {
		font-size: var(--fs-h2);
		line-height: var(--lh-tight);
	}
	.done {
		opacity: 0.85;
	}
</style>
