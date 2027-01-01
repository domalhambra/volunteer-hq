<script lang="ts">
	import type { Saved } from '../saves';
	import type { OpenShiftOption, PersonShiftsData } from './booking';
	import SaveForm from '../SaveForm.svelte';
	import MoreRows from '../today/MoreRows.svelte';

	const DAYS_FIRST = 3;

	let {
		personKey,
		personName = '',
		initialData = null,
		initialWard = '',
		initialHasSheets = null,
		standalone = false,
		onsaved
	}: {
		personKey: string;
		personName?: string;
		initialData?: PersonShiftsData | null;
		initialWard?: string;
		initialHasSheets?: '0' | '1' | null;
		standalone?: boolean;
		onsaved?: (done: Saved) => void;
	} = $props();

	let loaded = $state<PersonShiftsData | null>(null);
	/** What was booked on this page: a booked shift leaves the list, so the words stay here. */
	let booked = $state<string[]>([]);
	let loading = $state(false);
	let loadError = $state('');
	let ward = $state('');
	let hasSheets = $state<'0' | '1'>('0');
	let wardTouched = $state(false);
	let sheetsTouched = $state(false);

	const data = $derived(initialData ?? loaded);
	const activeWard = $derived(wardTouched ? ward : initialWard);
	const activeHasSheets = $derived(sheetsTouched ? hasSheets : (initialHasSheets ?? '0'));
	const displayName = $derived(data?.person.name ?? (personName || 'The Volunteer'));
	const uid = $derived(personKey.replace(/[^a-zA-Z0-9_-]/g, '_'));

	$effect(() => {
		if (initialData) return;
		let alive = true;
		loading = true;
		loadError = '';
		fetch(`/next/shifts?person=${encodeURIComponent(personKey)}`)
			.then(async (res) => {
				if (!res.ok) throw new Error('Could not load open shifts.');
				return (await res.json()) as PersonShiftsData;
			})
			.then((json) => {
				if (!alive) return;
				loaded = json;
				loading = false;
			})
			.catch(() => {
				if (!alive) return;
				loadError = 'Could not load open shifts. Reload the page to try again.';
				loading = false;
			});
		return () => {
			alive = false;
		};
	});

	const filteredAll = $derived.by(() => {
		if (!data) return [];
		if (!activeWard) return data.all;
		return data.all.filter((s) => s.ward === activeWard);
	});

	const groupedDays = $derived.by(() => {
		const map = new Map<string, { date: string; dayLabel: string; shifts: OpenShiftOption[] }>();
		for (const sh of filteredAll) {
			const cur = map.get(sh.date) ?? { date: sh.date, dayLabel: sh.dayLabel, shifts: [] };
			cur.shifts.push(sh);
			map.set(sh.date, cur);
		}
		return [...map.values()];
	});

	const firstDays = $derived(groupedDays.slice(0, DAYS_FIRST));
	const moreDays = $derived(groupedDays.slice(DAYS_FIRST));

	function pickWard(next: string) {
		wardTouched = true;
		ward = next;
	}

	function pickSheets(next: '0' | '1') {
		sheetsTouched = true;
		hasSheets = next;
	}
</script>

{#snippet shiftItem(sh: OpenShiftOption, isPrimary: boolean)}
	<li class="shift-item">
		<div class="shift-info">
			{#if sh.priority}
				<span class="priority-tag"><span aria-hidden="true">★</span> Priority Location</span>
			{/if}
			<p class="shift-main">
				<b>{sh.whenLabel}</b> · {sh.place}
			</p>
			<p class="shift-meta quiet">
				{[sh.wardLabel, `${sh.openSpots} ${sh.openSpots === 1 ? 'spot' : 'spots'} open`].filter(Boolean).join(' · ')}
			</p>
			{#if sh.overlap}
				<p class="overlap-warn" role="note">{sh.overlap}</p>
			{/if}
		</div>
		<div class="shift-act">
			<SaveForm
				save="book"
				fields={{ person: data!.person.key, shift: sh.shift, ...(data!.person.blanks ? {} : { hasSheets: activeHasSheets }) }}
				label={`Book ${displayName}`}
				primary={isPrimary}
				finishes
				onsaved={(done) => {
					if (done.ok) booked = [...booked, done.words];
					onsaved?.(done);
				}}
			/>
		</div>
	</li>
{/snippet}

<div class="book-panel" aria-label={`Open Shifts for ${displayName}`}>
	{#if loading}
		<p class="quiet" role="status">Loading open shifts...</p>
	{:else if loadError}
		<p class="err" role="alert">{loadError}</p>
	{:else if data}
		{#if data.person.blanks}
			<!-- The records already answer, so nobody is asked. -->
			<p class="sheets-known">{data.person.blanks.words}</p>
		{:else}
			<div class="sheets-choice">
				<p class="sub-q">Does {displayName} Have Blank Sheets?</p>
				{#if standalone}
					<form method="get" class="filter-form">
						{#if activeWard}<input type="hidden" name="ward" value={activeWard} />{/if}
						<div class="chip-row">
							<button
								type="submit"
								name="hasSheets"
								value="0"
								class="key next-key"
								aria-pressed={activeHasSheets === '0'}
								onclick={(e) => {
									e.preventDefault();
									pickSheets('0');
								}}
							>
								Needs Blank Sheets
							</button>
							<button
								type="submit"
								name="hasSheets"
								value="1"
								class="key next-key"
								aria-pressed={activeHasSheets === '1'}
								onclick={(e) => {
									e.preventDefault();
									pickSheets('1');
								}}
							>
								Has Blank Sheets
							</button>
						</div>
					</form>
				{:else}
					<div class="chip-row">
						<button
							type="button"
							class="key next-key"
							aria-pressed={activeHasSheets === '0'}
							onclick={() => pickSheets('0')}
						>
							Needs Blank Sheets
						</button>
						<button
							type="button"
							class="key next-key"
							aria-pressed={activeHasSheets === '1'}
							onclick={() => pickSheets('1')}
						>
							Has Blank Sheets
						</button>
					</div>
				{/if}
			</div>
		{/if}

		{#if data.suggested.length > 0}
			<section class="book-sec" aria-label={`Suggested Shifts for ${displayName}`}>
				<h3 class="sec-title">Suggested Shifts for {displayName}</h3>
				{#if data.person.wardsLine || data.person.canWork}
					<p class="quiet sec-sub">
						{[data.person.wardsLine, data.person.canWork].filter(Boolean).join(' · ')}
					</p>
				{/if}
				<ul class="shift-list">
					{#each data.suggested as sh (sh.shift)}
						{@render shiftItem(sh, true)}
					{/each}
				</ul>
			</section>
		{/if}

		{#if standalone && booked.length > 0}
			<ul class="booked-here" role="status">
				{#each booked as words, i (i)}<li>{words}</li>{/each}
			</ul>
		{/if}
		<section class="book-sec" aria-label="Every Open Shift">
			<div class="all-head">
				<h3 class="sec-title">Every Open Shift</h3>
				{#if data.wards.length > 0}
					{#if standalone}
						<form method="get" class="ward-form">
							<input type="hidden" name="hasSheets" value={activeHasSheets} />
							<label for={`book-ward-${uid}`}>Filter by Ward</label>
							<select
								id={`book-ward-${uid}`}
								name="ward"
								value={activeWard}
								onchange={(e) => pickWard(e.currentTarget.value)}
							>
								<option value="">Every Ward</option>
								{#each data.wards as w (w)}
									<option value={w}>Ward {w}</option>
								{/each}
							</select>
							<noscript><button type="submit" class="key next-key">Show</button></noscript>
						</form>
					{:else}
						<div class="ward-filter">
							<label for={`book-ward-${uid}`}>Filter by Ward</label>
							<select
								id={`book-ward-${uid}`}
								value={activeWard}
								onchange={(e) => pickWard(e.currentTarget.value)}
							>
								<option value="">Every Ward</option>
								{#each data.wards as w (w)}
									<option value={w}>Ward {w}</option>
								{/each}
							</select>
						</div>
					{/if}
				{/if}
			</div>

			{#if groupedDays.length === 0}
				<p class="quiet">No open shifts match the selected ward.</p>
			{:else}
				<div class="day-groups">
					{#each firstDays as day (day.date)}
						<div class="day-block">
							<h4 class="day-head">{day.dayLabel}</h4>
							<ul class="shift-list">
								{#each day.shifts as sh (sh.shift)}
									{@render shiftItem(sh, false)}
								{/each}
							</ul>
						</div>
					{/each}
				</div>

				{#if moreDays.length > 0}
					<MoreRows count={moreDays.length} noun="Days">
						<div class="day-groups">
							{#each moreDays as day (day.date)}
								<div class="day-block">
									<h4 class="day-head">{day.dayLabel}</h4>
									<ul class="shift-list">
										{#each day.shifts as sh (sh.shift)}
											{@render shiftItem(sh, false)}
										{/each}
									</ul>
								</div>
							{/each}
						</div>
					</MoreRows>
				{/if}
			{/if}
		</section>
	{/if}
</div>

<style>
	.booked-here {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		list-style: none;
		background: var(--next-sand);
		color: var(--next-on-sand);
		border-radius: var(--radius-key);
		font-weight: 600;
	}
	.book-panel {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		width: 100%;
		padding-top: var(--space-2);
	}
	.sheets-choice {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
	}
	.sub-q {
		font-weight: 600;
		color: var(--text-strong);
	}
	.chip-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.chip-row button[aria-pressed='true'] {
		background: var(--next-fill);
		color: var(--next-on-fill);
		border-color: var(--next-fill-edge);
		box-shadow: none;
	}
	.book-sec {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.sec-title {
		font-size: var(--fs-h2);
		color: var(--text-strong);
	}
	.sec-sub {
		font-size: var(--fs-label);
	}
	.all-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	.ward-form,
	.ward-filter {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.ward-form label,
	.ward-filter label {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-strong);
	}
	.day-groups {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.day-block {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.day-head {
		font-size: var(--fs-body);
		font-weight: 600;
		color: var(--text-strong);
	}
	.shift-list {
		display: flex;
		flex-direction: column;
		border-top: 1px solid var(--next-row);
	}
	.shift-item {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--next-row);
	}
	.shift-info {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		flex: 0 1 28rem;
		min-width: 0;
	}
	.shift-main {
		color: var(--text-strong);
	}
	.shift-meta {
		font-size: var(--fs-label);
	}
	.priority-tag {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		width: fit-content;
		padding: 0 var(--space-2);
		background: var(--next-sand);
		color: var(--text-strong);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.overlap-warn {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--limonite-ink);
		background: var(--limonite-wash);
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-key);
		width: fit-content;
	}
	.shift-act {
		flex: 0 1 auto;
		min-width: 0;
		max-width: 100%;
	}
	.err {
		font-weight: 600;
		color: var(--danger);
	}
</style>
