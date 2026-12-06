<script lang="ts">
	import type { PageProps } from './$types';
	import MessageCard from '../../../../lib/components/MessageCard.svelte';
	import { dateWords } from '../../../../lib/schedule/dates';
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
			<fieldset>
				<legend>Who goes?</legend>
				{#each data.runners as r, i (r.key)}
					<label class="choice"><input type="radio" name="runner" value={r.key} checked={i === 0} />{r.name}{r.covers ? ' · covers that part of town' : ''}</label>
				{:else}
					<p class="quiet">Nobody is marked "Can deliver and pick up petition sheets" yet. Mark people on their page, or write a name below.</p>
				{/each}
			</fieldset>
			<label for="other">Someone else (write a name)</label>
			<input id="other" type="text" name="other" />
			<fieldset>
				<legend>When?</legend>
				{#each data.dates as d (d)}
					<label class="choice"><input type="radio" name="date" value={d} checked={d === data.date} />{dateWords(d)}</label>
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
