<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import { actionFrom } from '../../../../lib/components/jobLink';
	let { data, form }: PageProps = $props();
	const v = $derived(form && 'values' in form && form.values ? form.values : data.start);
	const review = $derived(form && 'review' in form ? form.review : null);
	const kindWords = (k: string) => data.kinds.find((x) => x.value === k)?.words ?? k;
</script>

<svelte:head>
	<title>Log a handoff | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href={data.from}>{data.from === '/petition/sheets' ? 'Back to who has sheets' : 'Back'}</a></p>
	<h1>Log a handoff</h1>
	<p>Sheets changing hands, when no plan covered it.</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	<form method="POST" action={actionFrom(review ? '?/save' : '?/review', data.from)} class="paper card">
		<input type="hidden" name="from" value={data.from} />
		{#if review}
			<h2>Check it, then save</h2>
			<p>{v.name}. {v.holds}.</p>
			<p class="lead">{review.sentence}</p>
			<p class="quiet">
				{v.what === 'dropped-off'
					? 'This adds to the sheets they hold.'
					: v.what === 'turned-in'
						? 'This is a record only. It changes no count.'
						: v.what === 'passed-on'
							? 'This moves the sheets from one holder to the other. The total out stays the same, and no signatures count yet.'
							: 'This brings the sheets back, and their signatures count as turned in.'}
			</p>
			<input type="hidden" name="personKey" value={v.personKey} />
			<input type="hidden" name="person" value={v.person} />
			<input type="hidden" name="what" value={v.what} />
			<input type="hidden" name="date" value={v.date} />
			<input type="hidden" name="other" value={v.other} />
			<input type="hidden" name="sheets" value={v.sheets} />
			<input type="hidden" name="signatures" value={v.signatures} />
			<input type="hidden" name="where" value={v.where} />
			<div class="row">
				<Button variant="primary">Save the handoff</Button>
				<Button variant="quiet" formaction={actionFrom('?/edit', data.from)}>Change something</Button>
			</div>
		{:else}
			{#if v.personKey}
				<p>Whose sheets: <strong>{v.name}</strong>. {v.holds}.</p>
				<input type="hidden" name="personKey" value={v.personKey} />
				<input type="hidden" name="person" value={v.person} />
			{:else}
				<label for="person">Whose sheets? (the volunteer who holds them; type a name to search)</label>
				<input id="person" type="text" name="person" list="people-names" value={v.person} autocomplete="off" />
				<datalist id="people-names">
					{#each data.names as n (n)}<option value={n}></option>{/each}
				</datalist>
			{/if}
			<fieldset>
				<legend>What happened?</legend>
				{#each data.kinds as k (k.value)}
					<label class="choice"><input type="radio" name="what" value={k.value} checked={v.what === k.value} />{kindWords(k.value)}</label>
				{/each}
			</fieldset>
			<label for="other">Handed by or to (you can leave this empty; for sheets passed on, the person who now holds them)</label>
			<input id="other" type="text" name="other" list="pass-to-names" value={v.other} autocomplete="off" />
			<datalist id="pass-to-names">
				{#each data.names as n (n)}<option value={n}></option>{/each}
			</datalist>
			<label for="date">Date</label>
			<input id="date" type="date" name="date" value={v.date} />
			<label for="sheets">Sheets</label>
			<input id="sheets" type="number" name="sheets" min="0" value={v.sheets} />
			<label for="signatures">Signatures on them (when they come back)</label>
			<input id="signatures" type="number" name="signatures" min="0" value={v.signatures} />
			<label for="where">Where (you can leave this empty)</label>
			<input id="where" type="text" name="where" value={v.where} />
			<!-- The primary comes first in the form, so Enter in any field checks the handoff. -->
			<div class="row">
				<Button variant="primary">Check the handoff</Button>
				{#if v.personKey}<Button variant="quiet" formaction={actionFrom('?/edit', data.from)} name="change" value="person">Change person</Button>{/if}
			</div>
		{/if}
	</form>
</main>
