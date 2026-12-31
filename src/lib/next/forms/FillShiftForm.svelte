<script lang="ts">
	import { onMount } from 'svelte';
	import type { Saved, TaskForm } from '../saves';
	import type { FitVolunteer, ShiftVolunteersData } from './booking';
	import SaveForm from '../SaveForm.svelte';
	import MoreRows from '../today/MoreRows.svelte';

	const SHOW_FIRST = 6;

	let {
		form,
		initialData = null,
		onsaved
	}: {
		form: Extract<TaskForm, { kind: 'fillShift' }>;
		initialData?: ShiftVolunteersData | null;
		onsaved?: (done: Saved) => void;
	} = $props();

	let rootEl: HTMLDivElement | undefined = $state();
	let hydrated = $state(false);
	let loaded = $state<ShiftVolunteersData | null>(null);
	let loading = $state(false);
	let loadError = $state('');
	let requested = $state(false);

	const data = $derived(initialData ?? loaded);
	const firstVols = $derived(data ? data.volunteers.slice(0, SHOW_FIRST) : []);
	const moreVols = $derived(data ? data.volunteers.slice(SHOW_FIRST) : []);

	function fetchVolunteers() {
		if (initialData || requested) return;
		requested = true;
		loading = true;
		loadError = '';
		fetch(`/next/shifts?shift=${encodeURIComponent(form.shift)}`)
			.then(async (res) => {
				if (!res.ok) throw new Error('Could not load volunteers.');
				return (await res.json()) as ShiftVolunteersData;
			})
			.then((json) => {
				loaded = json;
				loading = false;
			})
			.catch(() => {
				loadError = 'Could not load matching volunteers. Reload the page to try again.';
				loading = false;
			});
	}

	onMount(() => {
		hydrated = true;
		if (initialData) return;
		const details = rootEl?.closest('details');
		if (!details || details.open) {
			fetchVolunteers();
			return;
		}
		const onToggle = () => {
			if (details.open) fetchVolunteers();
		};
		details.addEventListener('toggle', onToggle);
		return () => details.removeEventListener('toggle', onToggle);
	});
</script>

{#snippet volunteerRow(v: FitVolunteer)}
	<li class="vol-row">
		<div class="vol-info">
			<a class="vol-name" href={v.href}>{v.name}</a>
			{#if v.reason}<p class="vol-reason quiet">{v.reason}</p>{/if}
		</div>
		<div class="vol-act">
			<SaveForm
				save="book"
				fields={{ person: v.key, shift: form.shift, hasSheets: '0' }}
				label={`Book ${v.name}`}
				primary
				finishes
				{onsaved}
			/>
		</div>
	</li>
{/snippet}

<div class="fill-shift" bind:this={rootEl}>
	{#if loading || (hydrated && !data && !loadError)}
		<p class="quiet" role="status">Loading matching volunteers...</p>
	{:else if loadError}
		<p class="err" role="alert">{loadError}</p>
	{:else if data}
		{#if data.volunteers.length === 0}
			<p class="quiet">No volunteers fit the ward and day for the shift.</p>
		{:else}
			<p class="list-head">Volunteers Who Fit</p>
			<ul class="vol-list">
				{#each firstVols as v (v.key)}
					{@render volunteerRow(v)}
				{/each}
			</ul>
			{#if moreVols.length > 0}
				<MoreRows count={moreVols.length}>
					<ul class="vol-list more-vols">
						{#each moreVols as v (v.key)}
							{@render volunteerRow(v)}
						{/each}
					</ul>
				</MoreRows>
			{/if}
		{/if}
	{:else}
		<noscript>
			<p class="quiet">
				Open <a href="/next/people">People</a> to book a volunteer without JavaScript.
			</p>
		</noscript>
	{/if}
</div>

<style>
	.fill-shift {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		width: 100%;
	}
	.list-head {
		font-weight: 700;
		color: var(--text-strong);
	}
	.vol-list {
		display: flex;
		flex-direction: column;
		border-top: 1px solid var(--next-row);
	}
	.vol-list.more-vols {
		border-top: 0;
	}
	.vol-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--next-row);
	}
	.vol-info {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		flex: 0 1 26rem;
		min-width: 0;
	}
	.vol-name {
		font-weight: 700;
		color: var(--text-strong);
	}
	.vol-reason {
		font-size: var(--fs-label);
	}
	.vol-act {
		flex: none;
	}
	.err {
		font-weight: 700;
		color: var(--danger);
	}
</style>
