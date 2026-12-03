<script lang="ts">
	import type { PageProps } from './$types';
	import { shortDateWords } from '../../../../lib/schedule/dates';
	let { data, form }: PageProps = $props();
	const first = (n: string) => n.split(' ')[0];
</script>

<svelte:head>
	<title>Who has sheets | Volunteer HQ</title>
</svelte:head>

<main class="wide">
	<p><a href="/petition">Back to the petition</a></p>
	<h1>Who has sheets</h1>
	<p class="lead">
		{data.holders.length} {data.holders.length === 1 ? 'person holds' : 'people hold'} sheets. {data.waiting.length}
		{data.waiting.length === 1 ? 'request is' : 'requests are'} waiting for sheets.
	</p>
	{#if !data.moved}<p class="quiet">To log a delivery or a pickup, use the Sheet Handoffs tab in the workbook.</p>{/if}
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if data.runs.length}
		<section class="stack">
			<h2>Planned</h2>
			{#each data.runs as r (r.id)}
				<div class="card row">
					<p style="flex: 1 1 18rem">
						<strong>{r.kind === 'delivery' ? 'Delivery to' : 'Pickup from'} {data.names[r.personKey] ?? 'someone'}</strong><br />
						{r.runner}, {shortDateWords(r.date)}{r.late ? ' · a day late or more' : ''}
					</p>
					{#if data.moved}
						<form method="POST" action="?/done" class="row">
							<input type="hidden" name="run" value={r.id} />
							<label for={`sh-${r.id}`}>Sheets</label>
							<input id={`sh-${r.id}`} type="number" name="sheets" min="0" value={r.sheets ?? ''} style="width: 6rem" />
							{#if r.kind === 'pickup'}
								<label for={`sg-${r.id}`}>Signatures</label>
								<input id={`sg-${r.id}`} type="number" name="signatures" min="0" style="width: 7rem" />
							{/if}
							<button class="dark" type="submit">{r.kind === 'delivery' ? 'Mark delivered' : 'Mark picked up'}</button>
						</form>
						<form method="POST" action="?/drop"><input type="hidden" name="run" value={r.id} /><button class="link" type="submit">It did not happen</button></form>
					{/if}
				</div>
			{/each}
		</section>
	{/if}

	<section class="stack">
		<h2>Holding sheets</h2>
		{#each data.holders as h (h.key)}
			<div class="card row">
				<div style="flex: 1 1 18rem">
					<a href={`/people/${encodeURIComponent(h.key)}`}><strong>{h.name}</strong></a>
					<p>{h.sheetsOut} {h.sheetsOut === 1 ? 'sheet' : 'sheets'}{h.daysHeld !== null ? `, held ${h.daysHeld} ${h.daysHeld === 1 ? 'day' : 'days'}` : ''}{h.estimate !== null ? ` · about ${h.estimate} signatures, by their estimate` : ''}</p>
					{#if h.area}<p class="quiet">{h.area}</p>{/if}
				</div>
				{#if h.pickup}
					<p>Pickup planned {shortDateWords(h.pickup.date)} with {h.pickup.runner}</p>
				{:else if data.moved}
					<a class="dark" href={`/petition/plan?kind=pickup&person=${encodeURIComponent(h.key)}`}>Plan a pickup</a>
				{:else if h.nextPickup}
					<p>Next pickup {shortDateWords(h.nextPickup)}</p>
				{/if}
			</div>
		{:else}
			<p class="card">Nobody holds sheets right now.</p>
		{/each}
	</section>

	<section class="stack">
		<h2>Waiting for sheets</h2>
		{#each data.waiting as w (w.key)}
			<div class="card row">
				<div style="flex: 1 1 18rem">
					<a href={`/people/${encodeURIComponent(w.personKey)}`}><strong>{w.name}</strong></a>
					<p>{w.sheets ?? 'Some'} sheets{w.asked ? `, asked ${shortDateWords(w.asked)}` : ''}{w.whoDelivers ? ` · ${w.whoDelivers} delivers` : ''}</p>
				</div>
				{#if w.delivery}
					<p>Delivery planned {shortDateWords(w.delivery.date)} with {w.delivery.runner}</p>
				{:else if data.moved}
					<a class="dark" href={`/petition/plan?kind=delivery&person=${encodeURIComponent(w.personKey)}`}>Plan a delivery for {first(w.name)}</a>
				{/if}
			</div>
		{:else}
			<p class="card">No requests waiting.</p>
		{/each}
	</section>
</main>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
</style>
