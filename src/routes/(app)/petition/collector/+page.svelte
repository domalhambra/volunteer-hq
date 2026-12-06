<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import RunnerPicker from '../../../../lib/components/RunnerPicker.svelte';
	let { data, form }: PageProps = $props();
	const named = (value: string) => data.collector !== null && value.endsWith(`:${data.collector}`);
	/** The runner chosen to start with: the one named, else with nobody named the first (a recommended runner leads, G18). */
	const runnerChecked = $derived(
		data.collector !== null ? (data.runners.find((r) => r.key === data.collector)?.key ?? null) : (data.runners[0]?.key ?? null)
	);
	/** " Pick up at 18 Sample St NE, on Mon Dec 7." (B9: date words, never an ISO date). */
	const wayBack = $derived.by(() => {
		const when = data.timeWords;
		if (data.where) return ` ${data.job === 'receive' ? 'Drops them at' : 'Pick up at'} ${data.where}${when ? `, ${when}` : ''}.`;
		return when ? ` ${when[0].toUpperCase()}${when.slice(1)}.` : '';
	});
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
			: ''}.{wayBack}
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
				{#if data.job === 'pickup'}
					<!-- M12: the plan form's runner list, shared, so the two never differ. -->
					<RunnerPicker runners={data.runners} map={data.map} first={data.first} name="who" value={(key) => `runner:${key}`} checked={runnerChecked} />
				{/if}
				{#each data.members as m (m.email)}
					<label class="choice"><input type="radio" name="who" value={`member:${m.email}`} checked={named(`member:${m.email}`)} />{m.name}</label>
				{/each}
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
