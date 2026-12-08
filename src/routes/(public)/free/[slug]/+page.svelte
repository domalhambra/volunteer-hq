<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import { priorityPrefix } from '../../../../lib/schedule/priorities';
	let { data, form }: PageProps = $props();
	const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
	const again = $derived(data.from ? `?from=${encodeURIComponent(data.from)}` : '?');
	const list = (items: string[], none: string) => (items.length ? items.join(', ') : none);
</script>

<svelte:head>
	<title>When are you free? | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="wrap">
	<p class="quiet">{data.group}</p>
	{#if data.done}
		{@const done = data.done}
		<h1>{done.first ? `Thank you, ${done.first}` : 'Thank you'}</h1>
		<section class="paper panel">
			<div class="plate"><h2>What you told us</h2><span class="label">{data.range}</span></div>
			<dl class="told">
				<dt>Days</dt>
				<dd>{list(done.days, 'None picked')}</dd>
				<dt>Time of day</dt>
				<dd>{list(done.times, 'Any time')}</dd>
				<dt>Parts of town</dt>
				<dd>{list(done.areas, 'Any part')}</dd>
			</dl>
			<p class="pad"><a href={again}>Change my answers</a></p>
		</section>
		<section class="paper panel">
			<div class="plate"><h2>What happens next</h2></div>
			<ol class="steps pad">
				<li><strong>{done.by ? `By ${done.by}:` : 'Within a day:'}</strong> your organizer matches you to spots on those days and messages you where to go.</li>
				<li><strong>You answer that message</strong> to say yes. Then the spot is yours.</li>
				<li><strong>Two days before:</strong> a message asks if you are still coming.</li>
			</ol>
		</section>
		{#if data.from && done.fits.length}
			<section class="paper panel">
				<div class="plate"><h2>Want to pick now?</h2></div>
				<p class="pad">These open spots fit what you told us:</p>
				<ul class="spots">
					{#each done.fits as s (s.key)}
						<li>
							<span class="what"><strong>{priorityPrefix(s.priority)}{s.where}</strong><span class="quiet">{s.words} · {s.open} {s.open === 1 ? 'spot' : 'spots'} open{s.part ? ` · ${s.part}` : ''}</span></span>
							<form method="POST" action={`/v/${data.from}?/take`}>
								<input type="hidden" name="shift" value={s.key} />
								<Button variant="row">Take this spot</Button>
							</form>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{:else}
		<h1>When are you free?</h1>
		<p>For {data.range}.</p>
		{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
		<form method="POST" class="stack">
			{#if data.from}
				<input type="hidden" name="from" value={data.from} />
				<p>Hi {data.first || 'there'}. The organizer already knows who you are.</p>
			{:else}
				<label for="email">Your email</label>
				<input id="email" type="email" name="email" autocomplete="email" required />
				<label for="name">Your name (you can skip this if the organizer knows you)</label>
				<input id="name" type="text" name="name" autocomplete="name" />
			{/if}
			<fieldset>
				<legend>Which days?</legend>
				{#each days as d, i (d)}<label class="choice"><input type="checkbox" name="day" value={i + 1} />{d}</label>{/each}
			</fieldset>
			<fieldset>
				<legend>What time of day?</legend>
				{#each data.times as t (t)}<label class="choice"><input type="checkbox" name="time" value={t} />{t}</label>{/each}
			</fieldset>
			<fieldset>
				<legend>Parts of town</legend>
				{#each data.areas as a (a)}<label class="choice"><input type="checkbox" name="area" value={a} />{a}</label>{/each}
			</fieldset>
			<div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" type="text" name="website" tabindex="-1" autocomplete="off" /></div>
			<p><Button variant="primary">Send my days</Button></p>
		</form>
	{/if}
</main>

<style>
	main {
		display: flex;
		flex-direction: column;
		gap: var(--gap-row);
	}
	h1,
	p {
		margin: 0;
	}
	.pad {
		padding: var(--pad-card);
	}
	.told {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: var(--space-1) var(--gap-item);
		margin: 0;
		padding: var(--pad-card);
	}
	.told dt {
		font-weight: 700;
	}
	.told dd {
		margin: 0;
	}
	.steps {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding-left: calc(var(--pad-card) + var(--space-4));
	}
	.spots {
		list-style: none;
		margin: 0;
		padding: 0 var(--pad-card) var(--pad-card);
	}
	.spots li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--gap-item);
		padding: var(--space-2) 0;
		border-top: 1px solid var(--rule);
	}
	.what {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1 1 12rem;
	}
	.spots form {
		display: contents;
	}
</style>
