<script lang="ts">
	import SaveForm from '../SaveForm.svelte';
	import { settle } from '../settle';

	let {
		person,
		name,
		days = [],
		times = [],
		summary = null
	}: {
		person: string;
		name: string;
		days?: string[];
		times?: string[];
		summary?: string | null;
	} = $props();

	const DAYS = [
		{ full: 'Monday', short: 'Mon', narrow: 'Mo' },
		{ full: 'Tuesday', short: 'Tue', narrow: 'Tu' },
		{ full: 'Wednesday', short: 'Wed', narrow: 'We' },
		{ full: 'Thursday', short: 'Thu', narrow: 'Th' },
		{ full: 'Friday', short: 'Fri', narrow: 'Fr' },
		{ full: 'Saturday', short: 'Sat', narrow: 'Sa' },
		{ full: 'Sunday', short: 'Sun', narrow: 'Su' }
	] as const;

	const TIMES = [
		{ value: 'mornings', label: 'Morning', plural: 'mornings' },
		{ value: 'afternoons', label: 'Afternoon', plural: 'afternoons' },
		{ value: 'evenings', label: 'Evening', plural: 'evenings' }
	] as const;

	const baseKey = $derived(`${days.join(',')}|${times.join(',')}`);
	let draft = $state<{ base: string; days: string[]; times: string[] } | null>(null);

	const pickedDays = $derived(draft && draft.base === baseKey ? draft.days : days);
	const pickedTimes = $derived(draft && draft.base === baseKey ? draft.times : times);

	const daySet = $derived(new Set(pickedDays));
	const timeSet = $derived(new Set(pickedTimes));

	function update(nextDays: string[], nextTimes: string[]) {
		const orderedDays = DAYS.map((d) => d.full).filter((d) => nextDays.includes(d));
		const orderedTimes = TIMES.map((t) => t.value).filter((t) => nextTimes.includes(t));
		draft = { base: baseKey, days: orderedDays, times: orderedTimes };
	}

	function toggleDay(day: string) {
		const next = daySet.has(day) ? pickedDays.filter((d) => d !== day) : [...pickedDays, day];
		update(next, pickedTimes);
	}

	function toggleTime(time: string) {
		const next = timeSet.has(time) ? pickedTimes.filter((t) => t !== time) : [...pickedTimes, time];
		update(pickedDays, next);
	}

	function cellOn(day: string, time: string): boolean {
		if (pickedDays.length === 0 && pickedTimes.length === 0) return false;
		if (pickedDays.length === 0) return timeSet.has(time);
		if (pickedTimes.length === 0) return daySet.has(day);
		return daySet.has(day) && timeSet.has(time);
	}

	function toggleCell(day: string, time: string) {
		if (!cellOn(day, time)) {
			const nextDays = daySet.has(day) ? pickedDays : [...pickedDays, day];
			const nextTimes = timeSet.has(time) ? pickedTimes : [...pickedTimes, time];
			update(nextDays, nextTimes);
			return;
		}
		if (pickedDays.length === 0) {
			update(
				DAYS.map((d) => d.full).filter((d) => d !== day),
				pickedTimes
			);
			return;
		}
		if (pickedTimes.length === 0) {
			update(
				pickedDays,
				TIMES.map((t) => t.value).filter((t) => t !== time)
			);
			return;
		}
		if (pickedDays.length === 1) {
			const nextTimes = pickedTimes.filter((t) => t !== time);
			update(nextTimes.length === 0 ? [] : pickedDays, nextTimes);
			return;
		}
		if (pickedTimes.length === 1) {
			const nextDays = pickedDays.filter((d) => d !== day);
			update(nextDays, nextDays.length === 0 ? [] : pickedTimes);
			return;
		}
		update(
			pickedDays.filter((d) => d !== day),
			pickedTimes
		);
	}

	function joinWords(items: readonly string[]): string {
		if (items.length === 0) return '';
		if (items.length === 1) return items[0];
		if (items.length === 2) return `${items[0]} and ${items[1]}`;
		return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
	}

	const liveSummary = $derived.by(() => {
		if (!draft || draft.base !== baseKey) {
			if (summary) return summary;
		}
		if (pickedDays.length === 0 && pickedTimes.length === 0) return 'Not known yet.';
		const allDays = pickedDays.length === 0 || pickedDays.length === 7;
		const allTimes = pickedTimes.length === 0 || pickedTimes.length === 3;
		const timePart = joinWords(pickedTimes);
		if (allDays && allTimes) return 'At any time';
		if (allDays) return `In the ${timePart}`;
		const dayPart = joinWords(allTimes ? pickedDays.map((d) => `${d}s`) : pickedDays);
		return allTimes ? `On ${dayPart}` : `On ${dayPart} ${timePart}`;
	});
</script>

<div class="canwork-wrap">
	<p class="canwork-summary">{liveSummary}</p>
	<details class="canwork-fold" use:settle>
		<summary class="next-link edit-days">Edit the Days and Times</summary>
		<div class="canwork-body">
			<SaveForm save="canWork" fields={{ person }} label="Save When {name} Can Work">
				<div class="week-grid" role="group" aria-label="Times of the week when {name} can work">
					<span class="week-corner" aria-hidden="true"></span>
					{#each DAYS as d (d.full)}
						{@const on = daySet.has(d.full)}
						<label class="week-day" class:is-on={on}>
							<input
								type="checkbox"
								class="sr"
								name="day"
								value={d.full}
								checked={on}
								onchange={() => toggleDay(d.full)}
							/>
							<span class="day-short" aria-hidden="true">{d.short}</span>
							<span class="day-narrow" aria-hidden="true">{d.narrow}</span>
							<span class="sr">{d.full}</span>
						</label>
					{/each}

					{#each TIMES as t (t.value)}
						{@const rowOn = timeSet.has(t.value)}
						<label class="week-part" class:is-on={rowOn}>
							<input
								type="checkbox"
								class="sr"
								name="time"
								value={t.value}
								checked={rowOn}
								onchange={() => toggleTime(t.value)}
							/>
							<span>{t.label}</span>
						</label>
						{#each DAYS as d (d.full)}
							{@const on = cellOn(d.full, t.value)}
							<button
								type="button"
								class="week-cell"
								aria-pressed={on ? 'true' : 'false'}
								aria-label="{d.full} {t.label.toLowerCase()}"
								onclick={() => toggleCell(d.full, t.value)}
							>
								{#if on}<span aria-hidden="true">✓</span>{/if}
							</button>
						{/each}
					{/each}
				</div>
			</SaveForm>
		</div>
	</details>
</div>

<style>
	.canwork-wrap {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
		container-type: inline-size;
	}
	.canwork-summary {
		font-size: var(--fs-body);
		color: var(--text);
	}
	details.canwork-fold {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	details.canwork-fold > summary.edit-days {
		display: inline-flex;
		align-items: center;
		width: fit-content;
		min-height: var(--control-min);
		padding: 0;
		border: 0;
		border-radius: 0;
		background: none;
		background-image: none;
		box-shadow: none;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
		list-style: none;
	}
	details.canwork-fold > summary.edit-days::-webkit-details-marker {
		display: none;
	}
	details.canwork-fold > summary.edit-days::after {
		content: none;
	}
	details.canwork-fold > summary.edit-days:hover {
		color: var(--text);
	}
	.canwork-body {
		padding-top: var(--space-1);
	}
	.week-grid {
		display: grid;
		grid-template-columns: max-content repeat(7, minmax(0, 1fr));
		gap: 0;
		width: 100%;
		background: var(--surface-raised);
		border-top: 1px solid var(--border);
		border-left: 1px solid var(--border);
		border-radius: var(--radius-key);
		overflow: hidden;
	}
	.week-corner,
	.week-day,
	.week-part,
	.week-cell {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: var(--control-min);
		padding: var(--space-1);
		background: var(--surface-raised);
		border-top: 0;
		border-left: 0;
		border-right: 1px solid var(--next-row);
		border-bottom: 1px solid var(--next-row);
		color: var(--text);
		font-size: var(--fs-label);
		line-height: 1.1;
		overflow-wrap: normal;
		white-space: nowrap;
	}
	.week-corner,
	.week-day,
	.week-part {
		background: var(--section-100);
		font-weight: 600;
	}
	.week-part {
		justify-content: flex-start;
		padding: var(--space-1) var(--space-2);
	}
	.day-narrow {
		display: none;
	}
	@container (max-width: 340px) {
		.day-short {
			display: none;
		}
		.day-narrow {
			display: inline;
		}
		.week-day,
		.week-cell {
			padding: var(--space-1) 0;
		}
	}
	.week-day.is-on,
	.week-part.is-on {
		background: var(--next-sand);
		color: var(--text-strong);
	}
	.week-day:has(input:focus-visible),
	.week-part:has(input:focus-visible) {
		outline: 3px solid var(--focus-ring);
		outline-offset: -3px;
	}
	.week-cell {
		border-radius: 0;
		cursor: pointer;
		font-weight: 600;
	}
	.week-cell:hover {
		background: var(--section-050);
	}
	.week-cell[aria-pressed='true'] {
		background: var(--next-sand);
		color: var(--text-strong);
	}
	.week-cell:focus-visible {
		outline: 3px solid var(--focus-ring);
		outline-offset: -3px;
	}
</style>
