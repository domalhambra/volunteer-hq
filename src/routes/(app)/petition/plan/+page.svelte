<script lang="ts">
	import type { PageProps } from './$types';
	import MessageCard from '../../../../lib/components/MessageCard.svelte';
	import StopDisc from '../../../../lib/components/StopDisc.svelte';
	import Button from '../../../../lib/components/Button.svelte';
	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Plan a delivery or pickup | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href="/petition/sheets">Back to who has sheets</a></p>
	{#if data.stage === 'words'}
		<h1>The words for {data.message.toName}</h1>
		<p>Saved. The sheets and counts change only when it is marked done, by {data.message.toName} from the link or by you.</p>
		<MessageCard message={data.message} title={`To ${data.message.toName}`} sent={data.sent} back={data.from} />
	{:else}
		<h1>Plan a {data.kind} {data.kind === 'delivery' ? 'to' : 'from'} {data.name.split(' ')[0]}</h1>
		{#if data.address}<p>{data.address}{data.dropOff ? ` · ${data.dropOff}` : ''}</p>{/if}
		{#if data.asked}<p>{data.asked}.</p>{/if}
		{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
		<form method="POST" class="paper card">
			<input type="hidden" name="kind" value={data.kind} />
			<input type="hidden" name="person" value={data.personKey} />
			<input type="hidden" name="from" value={data.from} />
			{#if data.runId}<input type="hidden" name="runId" value={data.runId} />{/if}
			<fieldset class="runners">
				<legend>Who goes?</legend>
				{#if data.runners.length}
					<p class="quiet">People marked "Can deliver and pick up petition sheets" on their page.{data.nearFirst ? ` Nearest to ${data.first} first.` : ''}</p>
				{/if}
				{#if data.map}
					<div class="quad" role="img" aria-label={data.map.label}>
						{#each data.map.quads as q (q.part)}
							<div class="q" class:here={q.here}>
								<span class="q-n">{q.part}</span>
								{#if q.here}<span class="pin">{data.map.pin}</span>{/if}
								{#each q.dots as d, i (i)}<span class="dot">{d.initial}</span>{/each}
							</div>
						{/each}
					</div>
				{/if}
				{#each data.runners as r, i (r.key)}
					<label class="runner" class:near={r.near === 'same'}>
						<input type="radio" name="runner" value={r.key} checked={i === 0} />
						<span class="r-name">{r.name}</span>
						{#if r.recommendedBy.length}<span class="rec">recommended by {r.recommendedBy.join(' and ')}</span>{/if}
						{#if r.area}<span class="area" class:near={r.near === 'same'}>{r.area}</span>{/if}
						<span class="load">{r.load}</span>
					</label>
				{:else}
					<p class="quiet">Nobody is marked "Can deliver and pick up petition sheets" yet. Mark people on their page, or write a name below.</p>
				{/each}
			</fieldset>
			<label for="other">Someone else (write a name)</label>
			<input id="other" type="text" name="other" />
			<fieldset>
				<legend>When?</legend>
				{#if data.shift}
					<p class="shiftnote">
						{#if data.shift.stop}<StopDisc n={data.shift.stop.n} name={data.shift.stop.name} sm />{' '}{/if}{data.first}'s shift: <strong>{data.shift.when}</strong>{data.shift.where ? ` · ${data.shift.where}` : ''}.{data.shift.by ? ` ${data.first} asked for the sheets by ${data.shift.by}.` : ''}
					</p>
				{/if}
				{#each data.dates as d (d.iso)}
					<label class="when"><input type="radio" name="date" value={d.iso} checked={d.iso === data.date} /><span>{d.label}</span>{#if d.relation}<span class="load">{d.relation}</span>{/if}</label>
				{/each}
			</fieldset>
			<label for="where">Where exactly (you can leave this empty)</label>
			<input id="where" type="text" name="where" value={data.where ?? ''} />
			<label for="sheets">How many sheets</label>
			<input id="sheets" type="number" name="sheets" min="0" value={data.sheets ?? ''} />
			<fieldset>
				<legend>Does the runner know yet?</legend>
				<label class="choice"><input type="radio" name="how" value="write" checked />No. Save and write the message</label>
				<label class="choice"><input type="radio" name="how" value="knows" />Yes, already told them. Just save</label>
			</fieldset>
			<p><Button variant="primary">Save</Button></p>
		</form>
	{/if}
</main>

<style>
	.runners .quiet {
		margin: 0;
	}
	/* The four parts of town (G5): north on top, the volunteer's part shaded. */
	.quad {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-1);
		width: min(16rem, 100%);
		margin: var(--space-2) 0;
		padding: var(--space-1);
		background: var(--paper-edge);
		border-radius: var(--radius);
	}
	.q {
		position: relative;
		min-height: 3.4rem;
		display: flex;
		flex-wrap: wrap;
		align-content: flex-end;
		gap: var(--space-1);
		padding: var(--space-4) var(--space-2) var(--space-1);
		background: var(--surface);
	}
	.q.here {
		background: var(--azurite-wash);
	}
	.q-n {
		position: absolute;
		top: 2px;
		left: 6px;
		font-size: var(--fs-label);
		color: var(--text-muted);
		font-weight: 700;
	}
	.pin {
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--link);
	}
	.pin::before {
		content: '\25C6';
		margin-right: var(--space-1);
	}
	.dot {
		display: inline-grid;
		place-items: center;
		width: 1.5em;
		height: 1.5em;
		border-radius: 50%;
		background: var(--paper);
		border: 1px solid var(--text-muted);
		font-size: var(--fs-label);
		font-weight: 700;
	}
	.runner {
		display: grid;
		grid-template-columns: auto 1fr;
		column-gap: var(--space-2);
		align-items: center;
		min-height: var(--control-min);
		padding: var(--space-2);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		margin-top: var(--space-1);
		font-weight: 400;
	}
	.runner input {
		width: 20px;
		height: 20px;
		margin: 0;
		grid-row: 1 / span 4;
	}
	.runner > span {
		grid-column: 2;
	}
	.runner.near {
		border-left: 4px solid var(--accent-fill);
	}
	.r-name {
		font-weight: 700;
	}
	.rec {
		justify-self: start;
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--link);
	}
	.area {
		justify-self: start;
		padding: 0 var(--space-1);
		border-radius: var(--radius);
		background: var(--surface);
		border: 1px solid var(--paper-edge);
		font-size: var(--fs-label);
		font-weight: 700;
	}
	.area.near {
		background: var(--azurite-wash);
		color: var(--link);
		border-color: transparent;
	}
	.load {
		color: var(--text-muted);
		font-size: var(--fs-label);
	}
	.shiftnote {
		margin: var(--space-1) 0;
		padding: var(--space-1) var(--space-2);
		background: var(--azurite-wash);
		border-radius: var(--radius);
	}
	.when {
		display: grid;
		grid-template-columns: auto 1fr;
		column-gap: var(--space-2);
		align-items: center;
		min-height: var(--control-min);
		padding: var(--space-1) 0;
		font-weight: 400;
	}
	.when input {
		width: 20px;
		height: 20px;
		margin: 0;
		grid-row: 1 / span 2;
	}
	.when > span {
		grid-column: 2;
	}
</style>
