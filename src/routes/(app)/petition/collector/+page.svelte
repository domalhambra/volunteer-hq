<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	let { data, form }: PageProps = $props();
	const named = (value: string) => data.collector !== null && value.endsWith(`:${data.collector}`);
	/** G18: with nobody named yet, a recommended runner is chosen to start with. */
	const recommended = $derived(data.collector === null ? data.runners.find((r) => r.recommendedBy)?.key : undefined);
	const typed = $derived(
		data.collector !== null && !data.runners.some((r) => r.key === data.collector) && !data.members.some((m) => m.email === data.collector) ? data.collector : ''
	);
</script>

<svelte:head>
	<title>{data.title} | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href={data.from}>Back</a></p>
	<h1>{data.title}</h1>
	<p>
		{data.name}{data.shiftDay ? `, ${data.shiftDay}'s shift` : ''}{data.signatures !== null
			? `: ${data.signatures} ${data.signatures === 1 ? 'signature' : 'signatures'}`
			: ''}.{data.where ? ` ${data.job === 'receive' ? 'Drops them at' : 'Pick up at'} ${data.where}.` : ''}{data.time ? ` ${data.time}.` : ''}
	</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}
	<form method="POST" class="paper card">
		<input type="hidden" name="booking" value={data.booking} />
		<input type="hidden" name="from" value={data.from} />
		<input type="hidden" name="job" value={data.job} />
		{#if data.job === 'time'}
			<label for="when">When can the sheets be collected?</label>
			<input id="when" type="text" name="when" value={data.time ?? ''} placeholder="Saturday after 5 pm" />
		{:else}
			<fieldset>
				<legend>{data.job === 'receive' ? `Who receives ${data.first}'s sheets?` : `Who picks up from ${data.first}?`}</legend>
				{#if data.job !== 'receive'}
					{#each data.runners.filter((r) => r.recommendedBy) as r (r.key)}
						<label class="choice"><input type="radio" name="who" value={`runner:${r.key}`} checked={named(`runner:${r.key}`) || r.key === recommended} />{r.name}<span class="recommended">recommended by {r.recommendedBy}</span></label>
					{/each}
				{/if}
				{#each data.members as m (m.email)}
					<label class="choice"><input type="radio" name="who" value={`member:${m.email}`} checked={named(`member:${m.email}`)} />{m.name}</label>
				{/each}
				{#if data.job !== 'receive'}
					{#each data.runners.filter((r) => !r.recommendedBy) as r (r.key)}
						<label class="choice"><input type="radio" name="who" value={`runner:${r.key}`} checked={named(`runner:${r.key}`)} />{r.name}{r.covers ? ' · covers that part of town' : ''}</label>
					{/each}
				{/if}
				<label class="choice"><input type="radio" name="who" value="name:" checked={typed !== ''} />Someone else</label>
				<label for="typed">Their name</label>
				<input id="typed" type="text" name="typed" value={typed} />
			</fieldset>
			<label for="where">{data.job === 'receive' ? 'Where' : 'Pick up at'}</label>
			<input id="where" type="text" name="where" value={data.where ?? ''} />
			<label for="day">Which day</label>
			<input id="day" type="date" name="day" value={data.day ?? ''} />
		{/if}
		<p><Button variant="primary">Save</Button></p>
	</form>
</main>

<style>
	.recommended {
		color: var(--link);
	}
</style>
