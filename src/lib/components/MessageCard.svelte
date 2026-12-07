<script lang="ts">
	import type { Message } from '../schedule/messages';
	import { gmailLink, smsText } from '../schedule/messages';
	import { heldCount } from '../schedule/dennisWords';
	import Button from './Button.svelte';
	import CopyButton from './CopyButton.svelte';
	let {
		message,
		title,
		sent = null,
		back = '',
		dismissable = false,
		before = null
	}: {
		message: Message;
		title: string;
		sent?: string | null;
		back?: string;
		dismissable?: boolean;
		/** P4: the volunteer's stop before a plan was saved, so I sent it names the move as Just save does. */
		before?: string | null;
	} = $props();
	const address = $derived(message.to.join(', '));
	const held = $derived(heldCount(message.lines));
	const firstLine = $derived(message.body.split('\n').find((l) => l.trim() !== '') ?? '');
</script>

<article class="card msg" class:done={!!sent}>
	{#if sent}
		<h3>{title}</h3>
		<p class="quiet">You marked this sent on {sent}.</p>
	{:else}
		<div class="row to-line">
			<h3 class="grow">{title}</h3>
			<Button variant="row" href={gmailLink(message)} target="_blank">Open in Gmail</Button>
			<form method="POST" action="/messages?/sent">
				<input type="hidden" name="about" value={message.about} />
				<input type="hidden" name="kind" value={message.kind} />
				<input type="hidden" name="person" value={message.personKey ?? ''} />
				<input type="hidden" name="back" value={back} />
				{#if before !== null}<input type="hidden" name="before" value={before} />{/if}
				<Button variant="row">I sent it</Button>
			</form>
			{#if dismissable}
				<form method="POST" action="/messages?/dismiss">
					<input type="hidden" name="about" value={message.about} />
					<input type="hidden" name="kind" value={message.kind} />
					<input type="hidden" name="person" value={message.personKey ?? ''} />
					<input type="hidden" name="back" value={back} />
					<Button variant="row">Dismiss</Button>
				</form>
			{/if}
		</div>
		{#if message.to.length}
			<p class="quiet tight">{message.bcc ? 'Bcc: ' : ''}{address} · Subject: {message.subject}</p>
			{#if message.bcc}<p class="quiet tight">Paste them into Bcc, not To. Then nobody sees anyone else's address.</p>{/if}
		{:else}
			<p class="attention tight">No email address on file. Text or call instead.</p>
			<p class="quiet tight">Subject: {message.subject}</p>
		{/if}
		<p class="first-line">{firstLine}</p>
		<div class="row">
			<CopyButton label="Message" text={message.to.length ? message.body : smsText(message)} />
			<CopyButton label="Subject" text={message.subject} />
			{#if message.to.length}<CopyButton label="Address" text={address} />{/if}
		</div>
		<details class="fold">
			<summary class="key key-row">Show full message</summary>
			{#if message.lines && held}
				<p class="held-note"><span class="held-tag">{held} {held === 1 ? 'line waits' : 'lines wait'} for Dennis</span> Left out of the email until Dennis fills {held === 1 ? 'it' : 'them'} in.</p>
				<pre class="window copy">{#each message.lines as l, i}{#if l.held}<span class="held">{l.text}</span>{:else}{l.text}{/if}{i < message.lines.length - 1 ? '\n' : ''}{/each}</pre>
			{:else}
				<pre class="window copy">{message.body}</pre>
			{/if}
		</details>
	{/if}
</article>

<style>
	h3 {
		font-size: var(--fs-h2);
		line-height: var(--lh-tight);
	}
	.tight {
		margin: 0;
	}
	.first-line {
		margin: var(--space-1) 0 var(--space-2);
	}
	.fold {
		margin: var(--space-3) 0 0;
	}
	.fold > summary {
		display: inline-flex;
	}
	.fold[open] > summary {
		margin-bottom: var(--space-2);
	}
	.held-note {
		margin: 0 0 var(--space-2);
	}
	.held-tag {
		display: inline-block;
		padding: 0 0.5em;
		border-radius: 6px;
		background: var(--limonite-wash);
		color: var(--limonite-ink);
		font-weight: 700;
	}
	.held {
		background: var(--limonite-wash);
		color: var(--limonite-ink);
	}
	.done {
		opacity: 0.85;
	}
</style>
