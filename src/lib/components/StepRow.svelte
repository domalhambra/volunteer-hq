<script lang="ts">
	import Button from './Button.svelte';
	import CopyButton from './CopyButton.svelte';
	import { gmailLink, smsLink, smsText, type Message } from '../schedule/messages';
	import { heldCount } from '../schedule/dennisWords';
	import { KIND_WORDS } from '../schedule/steps';
	import { phoneWords } from '../schedule/dates';
	import type { Due } from '../schedule/due';
	/**
	 * One email in Show all under a step (spec 5.2, mockup row): when it is due,
	 * what it is and who, the shift, then Open in Gmail (or Text), Sent and
	 * Dismiss. Show the message opens the whole email. For Lea.
	 */
	let {
		message: m,
		due,
		what,
		note,
		phone,
		together = null,
		togetherNames = null,
		back
	}: {
		message: Message;
		due: Due;
		what: string;
		note: string | null;
		phone: string | null;
		/** The one email to everyone on a shared shift, in Bcc, when two or more of them have an email. */
		together?: Message | null;
		togetherNames?: string | null;
		back: string;
	} = $props();
	const first = $derived(m.toName ?? 'one person');
	const held = $derived(heldCount(m.lines));
	const hasEmail = $derived(m.to.length > 0);
</script>

<li class="step-row">
	<p class={due.soon ? 'due soon' : 'due'}>{due.words}</p>
	<div class="main">
		<p><span class="kind">{KIND_WORDS[m.kind] ?? 'Message'}</span> <strong>{first}</strong></p>
		<p class="quiet">{what}{#if note}{' '}· {note}{/if}</p>
		{#if !hasEmail}
			<p class="attention">{phone ? `No email on file. Text ${first} at ${phoneWords(phone)} instead.` : 'No email or phone on file.'}</p>
		{/if}
		<details class="open-msg">
			<summary class="key key-row">Show the message</summary>
			<div class="msg">
				<p class="quiet line">{hasEmail ? `${m.bcc ? 'Bcc' : 'To'}: ${m.to.join(', ')} · ` : ''}Subject: {m.subject}</p>
				{#if m.lines && held}
					<p class="line"><span class="tag">{held} {held === 1 ? 'line waits' : 'lines wait'} for Dennis</span> Left out of the email until Dennis fills {held === 1 ? 'it' : 'them'} in.</p>
					<pre class="email">{#each m.lines as l, i}{#if l.held}<span class="held">{l.text}</span>{:else}{l.text}{/if}{i < m.lines.length - 1 ? '\n' : ''}{/each}</pre>
				{:else}
					<pre class="email">{m.body}</pre>
				{/if}
				<div class="acts">
					<CopyButton label="Message" text={hasEmail ? m.body : smsText(m)} />
					<CopyButton label="Subject" text={m.subject} />
					{#if hasEmail}<CopyButton label="Address" text={m.to.join(', ')} />{/if}
				</div>
			</div>
		</details>
	</div>
	<div class="acts">
		{#if hasEmail}
			<Button variant="row" href={gmailLink(m)} target="_blank">Open in Gmail</Button>
		{:else if phone}
			<Button variant="row" href={smsLink(phone, smsText(m))}>Text {first}</Button>
		{/if}
		<form method="POST" action="/messages?/sent">
			<input type="hidden" name="about" value={m.about} />
			<input type="hidden" name="kind" value={m.kind} />
			<input type="hidden" name="person" value={m.personKey ?? ''} />
			<input type="hidden" name="back" value={back} />
			<Button variant="row">Sent</Button>
		</form>
		<form method="POST" action="/messages?/dismiss">
			<input type="hidden" name="about" value={m.about} />
			<input type="hidden" name="kind" value={m.kind} />
			<input type="hidden" name="person" value={m.personKey ?? ''} />
			<input type="hidden" name="back" value={back} />
			<Button variant="quiet">Dismiss</Button>
		</form>
	</div>
	{#if together && togetherNames}
		<!-- The mockup's row fold: one email to everyone on the shift, in Bcc. -->
		<details class="bcc">
			<summary class="key key-row">Or one email to {togetherNames}, in Bcc</summary>
			<div class="msg">
				<p class="quiet line">Bcc: {together.to.join(', ')} · Subject: {together.subject}</p>
				<div class="acts">
					<Button variant="row" href={gmailLink(together)} target="_blank">Open in Gmail, in Bcc</Button>
					<form method="POST" action="/messages?/sent">
						<input type="hidden" name="about" value={together.about} />
						<input type="hidden" name="kind" value="reminder-place" />
						<input type="hidden" name="person" value="" />
						<input type="hidden" name="back" value={back} />
						<Button variant="row">Sent</Button>
					</form>
				</div>
				<p class="quiet line">Sent marks both. It carries no personal links, so nobody gets a yes or no button.</p>
			</div>
		</details>
	{/if}
</li>

<style>
	.step-row {
		display: grid;
		grid-template-columns: 8.5rem minmax(0, 1fr) auto;
		gap: var(--space-2) var(--space-4);
		align-items: start;
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--rule);
	}
	.due {
		font-weight: 700;
		line-height: var(--lh-tight);
	}
	.due.soon {
		color: var(--limonite-ink);
	}
	.main {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}
	.kind {
		display: inline-block;
		padding: 0 var(--space-1);
		margin-right: var(--space-1);
		border-radius: var(--radius);
		font-size: var(--fs-label);
		font-weight: 700;
		background: var(--well);
		border: 1px solid var(--well-edge);
		white-space: nowrap;
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		justify-content: flex-end;
	}
	.msg .acts {
		justify-content: flex-start;
	}
	.open-msg {
		margin-top: var(--space-1);
	}
	.open-msg > summary,
	.bcc > summary {
		display: inline-flex;
		font-size: var(--fs-label);
	}
	.bcc {
		grid-column: 2 / -1;
	}
	.line {
		font-size: var(--fs-label);
	}
	.msg .email {
		font-size: var(--fs-label);
	}
	.msg {
		margin-top: var(--space-2);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.email {
		white-space: pre-wrap;
		font: inherit;
		margin: 0;
		padding: var(--space-3);
		background: var(--well);
		border: 1px solid var(--well-edge);
		border-radius: var(--radius);
	}
	.held {
		background: var(--limonite-wash);
		color: var(--limonite-ink);
		font-weight: 700;
	}
	@media (max-width: 40rem) {
		.step-row {
			grid-template-columns: 1fr;
		}
		.acts {
			justify-content: flex-start;
		}
		.bcc {
			grid-column: 1;
		}
	}
</style>
