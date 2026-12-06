<script lang="ts">
	import type { PageProps } from './$types';
	import MessageCard from '../../../../lib/components/MessageCard.svelte';
	import { dateWords } from '../../../../lib/schedule/dates';
	import Button from '../../../../lib/components/Button.svelte';
	import StopDisc from '../../../../lib/components/StopDisc.svelte';
	import RunnerPicker from '../../../../lib/components/RunnerPicker.svelte';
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
				<RunnerPicker runners={data.runners} map={data.map} first={data.first} name="runner" checked={data.runners[0]?.key ?? null} {need} />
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
	.when > p,
	.day {
		flex-basis: 100%;
	}
	.day input {
		width: 20px;
		height: 20px;
		margin: 0;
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
