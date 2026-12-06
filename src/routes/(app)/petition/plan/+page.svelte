<script lang="ts">
	import type { PageProps } from './$types';
	import MessageCard from '../../../../lib/components/MessageCard.svelte';
	import { dateWords } from '../../../../lib/schedule/dates';
	import Button from '../../../../lib/components/Button.svelte';
	import StopDisc from '../../../../lib/components/StopDisc.svelte';
	import { loadWords } from '../../../../lib/schedule/planWords';
	let { data, form }: PageProps = $props();
	/** The sheets typed so far, so a runner short for the run says so (G12). Null until typed. */
	let typed = $state<number | null>(null);
	const need = $derived(data.stage === 'plan' && data.kind === 'delivery' ? (typed ?? data.sheets) : null);
</script>

<svelte:head>
	<title>Plan a delivery or pickup | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href="/petition/sheets">Back to who has sheets</a></p>
	{#if data.stage === 'words'}
		<h1>The words for {data.message.toName}</h1>
		<p>Saved. The sheets and counts change only when it is marked done, by {data.message.toName} from the link or by you.</p>
		<MessageCard message={data.message} title={`To ${data.message.toName}`} sent={data.sent} back={data.from} before={data.before} />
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
			<fieldset class="who">
				<legend>Who goes?</legend>
				{#if data.runners.length}
					<p class="quiet">People marked "Can deliver and pick up petition sheets" on their page. Nearest to {data.first} first.</p>
					<!-- G5: the four parts of town, the volunteer's part shaded, each runner a dot. -->
					<div class="town" role="img" aria-label={data.map.label}>
						{#each data.map.parts as p (p.part)}
							<div class="part" class:here={p.here}>
								<span class="part-name">{p.part}</span>
								{#if p.here}<span class="pin">{data.first}</span>{/if}
								{#each p.letters as l, i (i)}<span class="dot" title={l.name}>{l.letter}</span>{/each}
							</div>
						{/each}
					</div>
					{#each data.runners as r, i (r.key)}
						<label class="runner" class:near={r.near === 'same'}>
							<input type="radio" name="runner" value={r.key} checked={i === 0} />
							<span class="runner-name">{r.name}{#if r.recommendedBy}{' '}<span class="recommended">recommended by {r.recommendedBy}</span>{/if}</span>
							<span class="area" class:near={r.near === 'same'}>{r.area}</span>
							<span class="load">{loadWords(r, need)}</span>
						</label>
					{/each}
				{:else}
					<p class="quiet">Nobody is marked "Can deliver and pick up petition sheets" yet. Mark people on their page, or write a name below.</p>
				{/if}
			</fieldset>
			<label for="other">Someone else (write a name)</label>
			<input id="other" type="text" name="other" />
			<fieldset class="when">
				<legend>When?</legend>
				{#if data.shift}
					<!-- 6be99818: the shift, so nobody scrolls back up for it. -->
					<p class="shift-note">
						{#if data.stop}<StopDisc n={data.stop.n} name={data.stop.name} sm />{/if}
						{data.first}'s shift: <strong>{data.shift.day}, {data.shift.time}</strong> · {data.shift.place}.{#if data.askedBy}{' '}{data.first} asked for the sheets by {data.askedBy}.{/if}
					</p>
				{/if}
				{#each data.dates as d (d.date)}
					<label class="day">
						<input type="radio" name="date" value={d.date} checked={d.date === data.date} />
						<span>{d.words}</span>
						{#if d.against}<span class="load">{d.against}</span>{/if}
					</label>
				{/each}
			</fieldset>
			<label for="where">Where exactly (you can leave this empty)</label>
			<input id="where" type="text" name="where" value={data.where ?? ''} />
			<label for="sheets">How many sheets</label>
			<input
				id="sheets"
				type="number"
				name="sheets"
				min="0"
				value={data.sheets ?? ''}
				oninput={(e) => (typed = Number.isFinite(e.currentTarget.valueAsNumber) ? e.currentTarget.valueAsNumber : null)}
			/>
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
	.who > p,
	.who > .town,
	.runner,
	.when > p,
	.day {
		flex-basis: 100%;
	}
	/* G5: the four parts of town, north on top. */
	.town {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-1);
		width: min(16rem, 100%);
		padding: var(--space-1);
		background: var(--paper-edge);
		border-radius: var(--radius);
	}
	.part {
		display: flex;
		flex-wrap: wrap;
		align-content: flex-end;
		gap: var(--space-1);
		min-height: 3.4rem;
		padding: var(--space-1) var(--space-2);
		background: var(--surface);
	}
	.part.here {
		background: var(--azurite-wash);
	}
	.part-name {
		flex-basis: 100%;
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--text-muted);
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
	/* One runner: name, part of town, load; the nearest part gets an azurite edge. */
	.runner {
		display: grid;
		grid-template-columns: auto 1fr;
		column-gap: var(--space-2);
		align-items: center;
		min-height: var(--control-min);
		padding: var(--space-2);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		font-weight: 400;
	}
	.runner input,
	.day input {
		width: 20px;
		height: 20px;
		margin: 0;
	}
	.runner input {
		grid-row: 1 / span 3;
	}
	.runner.near {
		border-left: 4px solid var(--accent-fill);
	}
	.runner-name {
		font-weight: 700;
	}
	.recommended {
		font-weight: 400;
		color: var(--link);
	}
	.area {
		justify-self: start;
		padding: 0 var(--space-2);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		background: var(--surface);
		font-size: var(--fs-label);
		font-weight: 700;
	}
	.area.near {
		background: var(--azurite-wash);
		border-color: transparent;
		color: var(--link);
	}
	.load {
		color: var(--text-muted);
	}
	/* 6be99818: the shift note, then each day against it. */
	.shift-note {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-2);
		padding: var(--space-1) var(--space-2);
		background: var(--azurite-wash);
		border-radius: var(--radius);
	}
	.day {
		display: grid;
		grid-template-columns: auto 1fr;
		column-gap: var(--space-2);
		align-items: center;
		min-height: var(--control-min);
		font-weight: 400;
	}
	.day .load {
		grid-column: 2;
	}
</style>
