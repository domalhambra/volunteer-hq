<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	let { data, form }: PageProps = $props();
	const review = $derived(form && 'review' in form ? form.review : null);
	const kindWords = (v: string) => data.kinds.find((k) => k.value === v)?.words ?? v;
</script>

<svelte:head>
	<title>Log a handoff | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href="/petition/sheets">Back to who has sheets</a></p>
	<h1>Log a handoff</h1>
	<p>Sheets changing hands, when no plan covered it.</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if review}
		<section class="paper card">
			<h2>Check it, then save</h2>
			<p>{review.name}. {review.holds}.</p>
			<p class="lead">{review.sentence}</p>
			<p class="quiet">
				{review.kind === 'dropped-off'
					? 'This adds to the sheets they hold.'
					: review.kind === 'turned-in'
						? 'This is a record only. It changes no count.'
						: 'This brings the sheets back, and their signatures count as turned in.'}
			</p>
			<form method="POST">
				<input type="hidden" name="person" value={review.person} />
				<input type="hidden" name="what" value={review.kind} />
				<input type="hidden" name="date" value={review.date} />
				<input type="hidden" name="other" value={review.other} />
				<input type="hidden" name="sheets" value={review.sheets ?? ''} />
				<input type="hidden" name="signatures" value={review.signatures ?? ''} />
				<input type="hidden" name="where" value={review.where ?? ''} />
				<div class="row">
					<Button variant="primary">Save the handoff</Button>
					<Button variant="quiet" href={`/petition/handoff?person=${encodeURIComponent(review.person)}`}>Start again</Button>
				</div>
			</form>
		</section>
	{:else}
		<form method="GET" class="paper card">
			<label for="person-find">Whose sheets? (the volunteer who holds them; type to search)</label>
			<div class="row">
				<input id="person-find" class="grow" type="text" name="person" list="people-names" value={data.person} autocomplete="off" />
				<Button variant="action">Show what they hold</Button>
			</div>
			{#if data.name}<p>{data.name}. {data.holds}.</p>{/if}
		</form>
		<datalist id="people-names">
			{#each data.people as p (p.key)}<option value={p.key}>{p.name}</option>{/each}
		</datalist>

		<form method="POST" action="?/review" class="paper card">
			<label for="person">Whose sheets?</label>
			<input id="person" type="text" name="person" list="people-names" value={data.person} autocomplete="off" />
			<fieldset>
				<legend>What happened?</legend>
				{#each data.kinds as k, i (k.value)}
					<label class="choice"><input type="radio" name="what" value={k.value} checked={i === 0} />{kindWords(k.value)}</label>
				{/each}
			</fieldset>
			<label for="other">Handed by or to (you can leave this empty)</label>
			<input id="other" type="text" name="other" />
			<label for="date">Date</label>
			<input id="date" type="date" name="date" value={data.today} />
			<label for="sheets">Sheets</label>
			<input id="sheets" type="number" name="sheets" min="0" />
			<label for="signatures">Signatures on them (when they come back)</label>
			<input id="signatures" type="number" name="signatures" min="0" />
			<label for="where">Where (you can leave this empty)</label>
			<input id="where" type="text" name="where" />
			<p><Button variant="primary">Check the handoff</Button></p>
		</form>
	{/if}
</main>
