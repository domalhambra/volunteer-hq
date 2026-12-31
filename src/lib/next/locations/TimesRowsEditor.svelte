<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { END_OPTIONS, START_OPTIONS } from '../schedule/times';
	import type { DayChoice } from '../schedule/types';
	import {
		describeSplit,
		findDraftOverlap,
		formatMinutesRange,
		hhmmToMinutes,
		moveStartKeepingLength,
		removeTimeLineAt,
		restoreRemovedTimeLine,
		splitShiftWindow,
		WEEKDAY_FULL,
		WEEKDAY_SHORT,
		type RemovedTimeLine,
		type TimeLineDraft
	} from './times';

	let {
		mode,
		locationName,
		daysOnly = null,
		idPrefix,
		lines = $bindable<TimeLineDraft[]>(),
		upcomingDays = [],
		disabled = false,
		optional = false,
		active = $bindable<number | null>(null),
		resetSignal = 0,
		allowNoJsSpare = false
	}: {
		mode: 'weekly' | 'once';
		locationName: string;
		/** Days on Places with no hours yet: said until saved, because saving replaces those days. */
		daysOnly?: string | null;
		idPrefix: string;
		lines: TimeLineDraft[];
		upcomingDays?: readonly DayChoice[];
		disabled?: boolean;
		optional?: boolean;
		/** The one line whose fields show. The others say their days and times in words. */
		active?: number | null;
		/** Incrementing this clears any pending removed-row Undo notice (on save or close). */
		resetSignal?: number;
		/** True when the server ignores a blank spare row on POST without JavaScript. */
		allowNoJsSpare?: boolean;
	} = $props();

	let removed = $state<RemovedTimeLine | null>(null);
	let undoBtn = $state<HTMLButtonElement | null>(null);
	let lineBtns: Record<number, HTMLButtonElement | null> = {};
	let jsReady = $state(false);

	onMount(() => {
		jsReady = true;
	});

	const spareIndex = $derived(lines.length);
	const postLineCount = $derived(!jsReady && allowNoJsSpare ? lines.length + 1 : lines.length);
	const spareDisabled = $derived(disabled || jsReady || !allowNoJsSpare);

	$effect(() => {
		void resetSignal;
		removed = null;
	});

	function lineWords(row: TimeLineDraft): { days: string; times: string; spots: string } {
		const names = row.weekdays.map((d) => WEEKDAY_SHORT[d - 1]);
		const days =
			mode === 'once'
				? (dateOptionsFor(row.date).find((d) => d.iso === row.date)?.shortLabel ?? 'No date yet')
				: names.length === 7
					? 'Every day'
					: names.length > 0
						? names.join(', ')
						: 'No days yet';
		const from = hhmmToMinutes(row.start);
		const to = hhmmToMinutes(row.end);
		const n = Number(row.spots);
		return {
			days,
			times: from !== null && to !== null && to > from ? formatMinutesRange(from, to) : 'No times yet',
			spots: n > 0 ? `${n} ${n === 1 ? 'spot' : 'spots'}` : ''
		};
	}
	const splits = (row: TimeLineDraft) => {
		const from = hhmmToMinutes(row.start);
		const to = hhmmToMinutes(row.end);
		return from !== null && to !== null && splitShiftWindow(from, to).length > 1;
	};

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

	async function removeLine(idx: number) {
		const next = removeTimeLineAt(lines, idx, mode, upcomingDays);
		lines = next.lines;
		removed = next.removed;
		active = null;
		await tick();
		undoBtn?.focus({ preventScroll: true });
	}

	async function undoRemove() {
		if (!removed) return;
		const restored = restoreRemovedTimeLine(lines, removed);
		lines = restored.lines;
		removed = null;
		active = restored.restoredIndex;
		await tick();
		lineBtns[restored.restoredIndex]?.focus({ preventScroll: true });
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
		active = lines.length - 1;
	}

	function dateOptionsFor(currentDate: string): DayChoice[] {
		if (!currentDate || upcomingDays.some((d) => d.iso === currentDate)) {
			return [...upcomingDays];
		}
		return [{ iso: currentDate, label: currentDate, shortLabel: currentDate }, ...upcomingDays];
	}
</script>

<div class="times-editor">
	<input type="hidden" name="lineCount" value={postLineCount} />

	{#if daysOnly}
		<p class="empty-times">
			The Places tab says {daysOnly} for {locationName}, with no hours yet. Saving replaces {daysOnly} with the days you pick.
		</p>
	{/if}
	{#if lines.length === 0 && !daysOnly && !removed}
		<p class="quiet empty-times">
			{optional
				? 'No times set yet. Add weekly times now, or add times later on the location page.'
				: mode === 'once'
					? `No date or times left for ${locationName}. Saving takes open shifts off the schedule.`
					: `No weekly times left for ${locationName}. Saving takes open shifts off the schedule.`}
		</p>
	{/if}
	{#if lines.length > 0 || removed}
		<div class="times-list">
			{#each lines as row, i (`${row.sheetId ?? 'new'}-${i}`)}
				{#if removed && removed.index === i}
					<div class="removed-line" role="status">
						<span class="removed-words">{removed.words}</span>
						<button
							type="button"
							class="key next-key removed-undo"
							bind:this={undoBtn}
							onclick={undoRemove}
						>
							Undo
						</button>
					</div>
				{/if}
				{@const splitText = describeSplit(row.start, row.end, mode)}
				{@const spotsNum = Number(row.spots)}
				{@const rowDateOpts = mode === 'once' ? dateOptionsFor(row.date) : []}
				{@const words = lineWords(row)}
				<div class="time-line-wrap" class:is-open={active === i}>
					<button
						type="button"
						class="line-words js-only"
						aria-expanded={active === i}
						bind:this={lineBtns[i]}
						onclick={() => (active = active === i ? null : i)}
					>
						<span class="line-days">{words.days}</span>
						<span>{words.times}</span>
						<span class="line-spots">{words.spots}</span>
						<span class="line-caret" aria-hidden="true"></span>
					</button>
					<div class="line-fields">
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

					{#if splitText && splits(row)}
						<p class="split-words">{splitText}</p>
					{:else if row.start && row.end && (hhmmToMinutes(row.end) ?? 0) <= (hhmmToMinutes(row.start) ?? 0)}
						<p class="line-err" role="alert">End time must be after start time.</p>
					{/if}
					</div>
				</div>
			{/each}
			{#if removed && removed.index >= lines.length}
				<div class="removed-line" role="status">
					<span class="removed-words">{removed.words}</span>
					<button
						type="button"
						class="key next-key removed-undo"
						bind:this={undoBtn}
						onclick={undoRemove}
					>
						Undo
					</button>
				</div>
			{/if}
		</div>
		{#if lines.length === 0 && !daysOnly}
			<p class="quiet empty-times">
				{optional
					? 'No times set yet. Add weekly times now, or add times later on the location page.'
					: mode === 'once'
						? `No date or times left for ${locationName}. Saving takes open shifts off the schedule.`
						: `No weekly times left for ${locationName}. Saving takes open shifts off the schedule.`}
			</p>
		{/if}
	{/if}

	{#if !jsReady}
		<div class="time-line-wrap nojs-spare">
			<div class="line-fields">
				<p class="quiet spare-label">
					{allowNoJsSpare
						? 'Add another time (leave blank to ignore)'
						: 'Add another time (turn on JavaScript to add a second row)'}
				</p>
				{#if allowNoJsSpare}
					<input type="hidden" name={`rowId_${spareIndex}`} value="" />
				{/if}
				<div class="time-line">
					{#if mode === 'weekly'}
						<div class="time-days" role="group" aria-label={`Days of the week for time ${spareIndex + 1}`}>
							{#each WEEKDAY_SHORT as shortName, wdIdx (shortName)}
								<label class="day-pill">
									<input
										type="checkbox"
										name={`days_${spareIndex}`}
										value={shortName}
										disabled={spareDisabled}
										aria-label={WEEKDAY_FULL[wdIdx]}
									/>
									<span>{shortName}</span>
								</label>
							{/each}
						</div>
					{:else}
						<select
							class="time-date-select"
							id={`${idPrefix}-date-${spareIndex}`}
							name={`date_${spareIndex}`}
							aria-label={`Date for time ${spareIndex + 1}`}
							disabled={spareDisabled}
						>
							<option value="">Choose a Date</option>
							{#each upcomingDays as d (d.iso)}
								<option value={d.iso}>{d.label}</option>
							{/each}
						</select>
					{/if}

					<div class="time-controls">
						<select
							class="time-hour-select"
							id={`${idPrefix}-st-${spareIndex}`}
							name={`start_${spareIndex}`}
							aria-label={`Start time for time ${spareIndex + 1}`}
							disabled={spareDisabled}
						>
							<option value="">Start</option>
							{#each START_OPTIONS as opt (opt.value)}
								<option value={opt.value}>{opt.label}</option>
							{/each}
						</select>

						<span class="time-to-word">to</span>

						<select
							class="time-hour-select"
							id={`${idPrefix}-en-${spareIndex}`}
							name={`end_${spareIndex}`}
							aria-label={`End time for time ${spareIndex + 1}`}
							disabled={spareDisabled}
						>
							<option value="">End</option>
							{#each END_OPTIONS as opt (opt.value)}
								<option value={opt.value}>{opt.label}</option>
							{/each}
						</select>

						<span class="time-spots-group">
							<input
								class="time-spots-input"
								id={`${idPrefix}-sp-${spareIndex}`}
								name={`spots_${spareIndex}`}
								type="number"
								inputmode="numeric"
								min="1"
								max="50"
								aria-label={`Spots per shift for time ${spareIndex + 1}`}
								value="2"
								disabled={spareDisabled}
							/>
							<span class="time-spots-word">spots per shift</span>
						</span>
					</div>
				</div>
			</div>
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
		width: 100%;
		border-top: 1px solid var(--next-row);
	}
	.time-line-wrap {
		border-bottom: 1px solid var(--next-row);
	}
	.removed-line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--space-3);
		min-height: calc(var(--control-h) + var(--space-3));
		padding: var(--space-1) 0;
		border-bottom: 1px solid var(--next-row);
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.removed-words {
		margin: 0;
	}
	.removed-undo {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
	}
	.line-words {
		display: grid;
		grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) auto auto;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		width: 100%;
		min-height: calc(var(--control-h) + var(--space-3));
		padding: var(--space-1) 0;
		background: none;
		border: 0;
		color: var(--text);
		font-weight: 400;
		text-align: start;
		cursor: pointer;
	}
	.line-days {
		font-weight: 600;
	}
	.line-words:hover .line-days {
		text-decoration: underline 1px;
		text-underline-offset: 0.22em;
	}
	.line-spots {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.line-caret {
		width: 0.7rem;
		height: 0.7rem;
		background: var(--caret) center / contain no-repeat;
	}
	.is-open .line-caret {
		rotate: 180deg;
	}
	.line-fields {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-1) 0 var(--space-3);
	}
	:global(.new-look.has-js) .time-line-wrap:not(.is-open) .line-fields {
		display: none;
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
		background: var(--next-fill);
		color: var(--next-on-fill);
		border-color: var(--next-fill-edge);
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
	:global(.new-look.has-js) .nojs-remove,
	:global(.new-look.has-js) .nojs-spare {
		display: none;
	}
	.nojs-spare {
		width: 100%;
		border-top: 1px solid var(--next-row);
	}
	.spare-label {
		margin: 0;
		font-size: var(--fs-label);
	}
	:global(.new-look:not(.has-js)) .js-only {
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
