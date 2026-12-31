<script lang="ts">
	import { END_OPTIONS, START_OPTIONS } from '../schedule/times';
	import type { DayChoice } from '../schedule/types';
	import {
		describeSplit,
		findDraftOverlap,
		hhmmToMinutes,
		moveStartKeepingLength,
		WEEKDAY_FULL,
		WEEKDAY_SHORT,
		type TimeLineDraft
	} from './times';

	let {
		mode,
		locationName,
		idPrefix,
		lines = $bindable<TimeLineDraft[]>(),
		upcomingDays = [],
		disabled = false,
		optional = false
	}: {
		mode: 'weekly' | 'once';
		locationName: string;
		idPrefix: string;
		lines: TimeLineDraft[];
		upcomingDays?: readonly DayChoice[];
		disabled?: boolean;
		optional?: boolean;
	} = $props();

	const overlapMessage = $derived(findDraftOverlap(mode, lines, locationName));

	function toggleWeekday(idx: number, wd: number, checked: boolean) {
		const row = lines[idx];
		if (!row) return;
		const nextDays = checked
			? [...new Set([...row.weekdays, wd])].sort((a, b) => a - b)
			: row.weekdays.filter((d) => d !== wd);
		lines = lines.map((r, i) => (i === idx ? { ...r, weekdays: nextDays } : r));
	}

	function setDate(idx: number, value: string) {
		lines = lines.map((r, i) => (i === idx ? { ...r, date: value } : r));
	}

	function setStart(idx: number, nextStart: string) {
		const row = lines[idx];
		if (!row) return;
		const nextEnd = nextStart ? moveStartKeepingLength(row.start, row.end, nextStart) : row.end;
		lines = lines.map((r, i) => (i === idx ? { ...r, start: nextStart, end: nextEnd } : r));
	}

	function setEnd(idx: number, nextEnd: string) {
		lines = lines.map((r, i) => (i === idx ? { ...r, end: nextEnd } : r));
	}

	function setSpots(idx: number, value: string) {
		lines = lines.map((r, i) => (i === idx ? { ...r, spots: value } : r));
	}

	function removeLine(idx: number) {
		lines = lines.filter((_, i) => i !== idx);
	}

	function addLine() {
		const last = lines[lines.length - 1];
		const lastEndMin = last ? hhmmToMinutes(last.end) : null;
		const defaultStart =
			lastEndMin !== null && lastEndMin <= 19 * 60
				? last.end
				: '10:00';
		const defaultEnd = moveStartKeepingLength('', '', defaultStart, 120);
		const defaultSpots = last && String(last.spots).trim() ? String(last.spots) : '2';
		const defaultDate = mode === 'once' && last?.date ? last.date : '';
		lines = [
			...lines,
			{
				sheetId: null,
				weekdays: [],
				date: defaultDate,
				start: defaultStart,
				end: defaultEnd,
				spots: defaultSpots
			}
		];
	}

	function dateOptionsFor(currentDate: string): DayChoice[] {
		if (!currentDate || upcomingDays.some((d) => d.iso === currentDate)) {
			return [...upcomingDays];
		}
		return [{ iso: currentDate, label: currentDate, shortLabel: currentDate }, ...upcomingDays];
	}
</script>

<div class="times-editor">
	<input type="hidden" name="lineCount" value={lines.length} />

	{#if lines.length === 0}
		<p class="quiet empty-times">
			{optional
				? 'No times set yet. Add weekly times now, or add times later on the location page.'
				: mode === 'once'
					? `No date or times left for ${locationName}. Saving takes open shifts off the schedule.`
					: `No weekly times left for ${locationName}. Saving takes open shifts off the schedule.`}
		</p>
	{:else}
		<div class="times-list">
			{#each lines as row, i (`${row.sheetId ?? 'new'}-${i}`)}
				{@const splitText = describeSplit(row.start, row.end, mode)}
				{@const spotsNum = Number(row.spots)}
				{@const rowDateOpts = mode === 'once' ? dateOptionsFor(row.date) : []}
				<div class="time-line-wrap">
					<input type="hidden" name={`rowId_${i}`} value={row.sheetId ?? ''} />

					<div class="time-line">
						{#if mode === 'weekly'}
							<div class="time-days" role="group" aria-label={`Days of the week for time ${i + 1}`}>
								{#each WEEKDAY_SHORT as shortName, wdIdx (shortName)}
									{@const wd = wdIdx + 1}
									{@const checked = row.weekdays.includes(wd)}
									<label class="day-pill" class:is-on={checked}>
										<input
											type="checkbox"
											name={`days_${i}`}
											value={shortName}
											{checked}
											{disabled}
											aria-label={WEEKDAY_FULL[wdIdx]}
											onchange={(e) => toggleWeekday(i, wd, e.currentTarget.checked)}
										/>
										<span>{shortName}</span>
									</label>
								{/each}
							</div>
						{:else}
							<select
								class="time-date-select"
								id={`${idPrefix}-date-${i}`}
								name={`date_${i}`}
								aria-label={`Date for time ${i + 1}`}
								value={row.date}
								{disabled}
								onchange={(e) => setDate(i, e.currentTarget.value)}
							>
								<option value="">Choose a Date</option>
								{#each rowDateOpts as d (d.iso)}
									<option value={d.iso}>{d.label}</option>
								{/each}
							</select>
						{/if}

						<div class="time-controls">
							<select
								class="time-hour-select"
								id={`${idPrefix}-st-${i}`}
								name={`start_${i}`}
								aria-label={`Start time for time ${i + 1}`}
								value={row.start}
								{disabled}
								onchange={(e) => setStart(i, e.currentTarget.value)}
							>
								<option value="">Start</option>
								{#each START_OPTIONS as opt (opt.value)}
									<option value={opt.value}>{opt.label}</option>
								{/each}
							</select>

							<span class="time-to-word">to</span>

							<select
								class="time-hour-select"
								id={`${idPrefix}-en-${i}`}
								name={`end_${i}`}
								aria-label={`End time for time ${i + 1}`}
								value={row.end}
								{disabled}
								onchange={(e) => setEnd(i, e.currentTarget.value)}
							>
								<option value="">End</option>
								{#each END_OPTIONS as opt (opt.value)}
									<option value={opt.value}>{opt.label}</option>
								{/each}
							</select>

							<span class="time-spots-group">
								<input
									class="time-spots-input"
									id={`${idPrefix}-sp-${i}`}
									name={`spots_${i}`}
									type="number"
									inputmode="numeric"
									min="1"
									max="50"
									aria-label={`Spots per shift for time ${i + 1}`}
									value={row.spots}
									{disabled}
									oninput={(e) => setSpots(i, e.currentTarget.value)}
								/>
								<span class="time-spots-word">
									{spotsNum === 1 ? 'spot per shift' : 'spots per shift'}
								</span>
							</span>

							<button
								type="button"
								class="key next-key time-rm-btn js-only"
								aria-label={`Remove time ${i + 1}`}
								{disabled}
								onclick={() => removeLine(i)}
							>
								Remove
							</button>

							<label class="nojs-remove">
								<input type="checkbox" name={`remove_${i}`} value="1" {disabled} />
								<span>Remove</span>
							</label>
						</div>
					</div>

					{#if splitText}
						<p class="split-words">{splitText}</p>
					{:else if row.start && row.end && (hhmmToMinutes(row.end) ?? 0) <= (hhmmToMinutes(row.start) ?? 0)}
						<p class="line-err" role="alert">End time must be after start time.</p>
					{/if}
				</div>
			{/each}
		</div>
	{/if}

	{#if overlapMessage}
		<p class="overlap-err" role="alert">{overlapMessage}</p>
	{/if}

	<button
		type="button"
		class="key next-key add-time-btn js-only"
		{disabled}
		onclick={addLine}
	>
		{lines.length === 0 ? 'Add a Time' : 'Add Another Time'}
	</button>
</div>

<style>
	.times-editor {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		width: 100%;
		min-width: 0;
	}
	.empty-times {
		margin: 0;
		font-size: var(--fs-label);
	}
	.times-list {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		width: 100%;
	}
	.time-line-wrap {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding-bottom: var(--space-3);
		border-bottom: 1px solid var(--next-row);
	}
	.time-line-wrap:last-child {
		padding-bottom: 0;
		border-bottom: none;
	}
	.time-line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.time-days {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
	}
	.day-pill {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: var(--control-h);
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-2);
		font-size: var(--fs-label);
		font-weight: 600;
		background: var(--surface-raised);
		color: var(--text);
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		cursor: pointer;
		user-select: none;
	}
	.day-pill input {
		position: absolute;
		opacity: 0;
		inset: 0;
		margin: 0;
		cursor: pointer;
	}
	.day-pill:hover {
		border-color: var(--text);
	}
	.day-pill:has(input:focus-visible) {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.day-pill.is-on,
	.day-pill:has(input:checked) {
		background: var(--next-action);
		color: var(--next-on-action);
		border-color: var(--next-action);
	}
	.time-date-select {
		width: auto;
		min-width: 11rem;
		flex: 1 1 11rem;
	}
	.time-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.time-hour-select {
		width: auto;
		min-width: 6.2rem;
	}
	.time-to-word {
		font-size: var(--fs-body);
		color: var(--text-muted);
	}
	.time-spots-group {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		flex: none;
	}
	.time-spots-input {
		width: 4rem;
		font-variant-numeric: tabular-nums;
	}
	.time-spots-word {
		font-size: var(--fs-label);
		color: var(--text-muted);
		white-space: nowrap;
	}
	.time-rm-btn {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
	}
	.add-time-btn {
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
	}
	.split-words {
		margin: 0;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.line-err,
	.overlap-err {
		margin: 0;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--danger);
	}
	.quiet {
		color: var(--text-muted);
	}
	.nojs-remove {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: var(--control-min);
		font-size: var(--fs-label);
		color: var(--text-muted);
		cursor: pointer;
	}
	:global(.next.has-js) .nojs-remove {
		display: none;
	}
	:global(.next:not(.has-js)) .js-only {
		display: none;
	}
	@media (max-width: 520px) {
		.time-days {
			display: grid;
			grid-template-columns: repeat(7, minmax(0, 1fr));
			width: 100%;
		}
		.day-pill {
			min-width: 0;
			padding: var(--space-1) 0;
		}
	}
</style>
