<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import CopyButton from '../../../../lib/components/CopyButton.svelte';
	import StepRow from '../../../../lib/components/StepRow.svelte';
	import MessageFolds from '../../../../lib/components/MessageFolds.svelte';
	import { gmailLink, smsLink, smsText } from '../../../../lib/schedule/messages';
	import { phoneWords } from '../../../../lib/schedule/dates';
	import { heldCount } from '../../../../lib/schedule/dennisWords';
	let { data }: PageProps = $props();
	const o = $derived(data.current);
	const m = $derived(o?.message ?? null);
	const first = $derived(m?.toName ?? 'one person');
	const held = $derived(heldCount(m?.lines));
	const hasEmail = $derived(!!m?.to.length);
</script>

<svelte:head>
	<title>{data.step.name} | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	<p><Button variant="row" href="/messages">All steps</Button></p>
	<div class="intro">
		<h1>{data.step.name}</h1>
		{#if o}<p class="quiet">Email {data.i + 1} of {data.items.length}</p>{/if}
	</div>
	{#if o && data.skipped}<p class="note" role="status">Skipped for now. It stays on the list.</p>{/if}

	{#if o && m}
		<!-- One email, on paper, in large type (spec 5.2, mockup #step-<slug>). -->
		<article class="paper one">
			<p class="to">To {first}</p>
			<p>{o.what}</p>
			<p><span class={o.due.soon ? 'due soon' : 'due'}>{o.due.words}</span>{#if o.note}{' '}<span class="quiet">· {o.note}</span>{/if}</p>
			{#if !hasEmail && data.phone}
				<p class="attention">No email on file. Text {first} at {phoneWords(data.phone)} instead.</p>
			{:else if !hasEmail}
				<p class="attention">No email or phone on file.</p>
			{/if}
			<div class="keys">
				{#if hasEmail}
					<Button variant="primary" href={gmailLink(m)} target="_blank">Open in Gmail</Button>
				{:else if data.phone}
					<Button variant="primary" href={smsLink(data.phone, smsText(m))}>Text {first}</Button>
				{:else}
					<CopyButton label="Message" text={smsText(m)} variant="primary" />
				{/if}
				<form method="POST" action="/messages?/sent">
					<input type="hidden" name="about" value={m.about} />
					<input type="hidden" name="kind" value={m.kind} />
					<input type="hidden" name="person" value={m.personKey ?? ''} />
					<input type="hidden" name="back" value={data.back} />
					<Button variant="row">Sent, next one</Button>
				</form>
			</div>
			{#if m.lines && held}
				<p><span class="tag">{held} {held === 1 ? 'line waits' : 'lines wait'} for Dennis</span> Left out of the email until Dennis fills {held === 1 ? 'it' : 'them'} in.</p>
			{/if}
			<p class="quiet label-size">Subject: {m.subject}</p>
			{#if m.lines && held}
				<pre class="email">{#each m.lines as l, i}{#if l.held}<span class="held">{l.text}</span>{:else}{l.text}{/if}{i < m.lines.length - 1 ? '\n' : ''}{/each}</pre>
			{:else}
				<pre class="email">{m.body}</pre>
			{/if}
			<div class="asides">
				{#if data.skip}<a href={data.skip}>Skip for now</a>{/if}
				<form method="POST" action="/messages?/dismiss">
					<input type="hidden" name="about" value={m.about} />
					<input type="hidden" name="kind" value={m.kind} />
					<input type="hidden" name="person" value={m.personKey ?? ''} />
					<input type="hidden" name="back" value={data.back} />
					<button type="submit" class="linkish">Don't send this one</button>
				</form>
				{#if o.together && data.together}
					<a href={gmailLink(o.together)} target="_blank" rel="noopener">Or one email to {data.together} together</a>
				{/if}
			</div>
		</article>
		{#if data.items.length > 1}
			<!-- Every email in the step, for Lea (spec 5.2). -->
			<details class="all">
				<summary class="key key-row">Show all {data.items.length}</summary>
				<ul class="rows-all">
					{#each data.items as x (x.message.about)}
						<StepRow
							message={x.message}
							due={x.due}
							what={x.what}
							note={x.note}
							phone={x.message.personKey ? (data.phones[x.message.personKey] ?? null) : null}
							together={x.together && data.togetherNamesOf[x.together.about] ? x.together : null}
							togetherNames={x.together ? (data.togetherNamesOf[x.together.about] ?? null) : null}
							back={data.here}
						/>
					{/each}
				</ul>
			</details>
		{/if}
	{:else}
		<div class="empty">
			<p role="status"><strong>All {data.step.emails} are sent.</strong></p>
			{#if data.nextStep}
				<Button variant="primary" href={`/messages/${data.nextStep.slug}`}>Next: {data.nextStep.name}</Button>
			{:else}
				<p>Nothing left to send. You are done for now.</p>
			{/if}
		</div>
	{/if}

	<MessageFolds sent={data.sentToday} notSending={data.notSending} back={data.here} />
</main>

<style>
	.intro {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.one {
		max-width: 44rem;
		padding: var(--space-4);
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.to {
		font-size: var(--fs-title);
		font-weight: 700;
		line-height: var(--lh-tight);
	}
	.due {
		font-weight: 700;
	}
	.due.soon {
		color: var(--limonite-ink);
	}
	.keys {
		display: flex;
		flex-wrap: wrap;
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
	.label-size {
		font-size: var(--fs-label);
	}
	.note {
		align-self: flex-start;
		padding: var(--space-2) var(--space-4);
		background: var(--section-800);
		color: var(--surface-raised);
		border-radius: var(--radius);
	}
	.asides {
		font-size: var(--fs-label);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	.asides a,
	.linkish {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
	}
	.linkish {
		font: inherit;
		background: none;
		border: 0;
		padding: 0;
		color: var(--link);
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}
	.linkish:hover {
		color: var(--link-hover);
	}
	.all > summary {
		display: inline-flex;
	}
	.rows-all {
		margin-top: var(--space-3);
		border-top: 1px solid var(--rule);
	}
	.empty {
		max-width: 44rem;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		align-items: flex-start;
	}
</style>
