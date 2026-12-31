<script lang="ts">
	import { untrack } from 'svelte';
	import {
		addTimeOnCalendar,
		buildPreviewWeek,
		formatMinutesRange,
		moveTimeOnCalendar,
		SPLIT_STEP_MINUTES,
		type TimeLineDraft
	} from './times';

	let {
		mode,
		lines,
		today,
		onlines,
		idPrefix
	}: {
		mode: 'weekly' | 'once';
		lines: readonly TimeLineDraft[];
		today: string;
		/** Given, the calendar can be pressed and dragged. The fields beside the calendar do the same without a mouse. */
		onlines?: (next: TimeLineDraft[]) => void;
		/** The form's fields, so pressing a time puts the cursor on that line. */
		idPrefix?: string;
	} = $props();

	const MAX_OFFSET = 6;
	// A week that is partly over cannot show every day, so weekly times open on the next full one.
	let weekOffset = $state(
		untrack(() => {
			const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
			const intoWeek = (day(today) + 3) % 7;
			if (mode === 'weekly') return intoWeek === 0 ? 0 : 1;
			const first = lines.map((l) => l.date).filter((d) => d >= today).sort()[0];
			return first ? Math.max(0, Math.min(MAX_OFFSET, Math.floor((day(first) - (day(today) - intoWeek)) / 7))) : 0;
		})
	);

	const preview = $derived(buildPreviewWeek(mode, lines, today, weekOffset));
	const totalWords = $derived(
		preview.totalShiftsPerWeek === 0
			? 'No shifts in the week shown.'
			: preview.totalShiftsPerWeek === 1
				? '1 shift in the week shown.'
				: `${preview.totalShiftsPerWeek} shifts in the week shown.`
	);

	type Drag = {
		kind: 'add' | 'move' | 'stretch';
		pid: number;
		idx: number;
		fromCol: number;
		col: number;
		start: number;
		end: number;
		wasStart: number;
		wasEnd: number;
		x: number;
		y: number;
		moved: boolean;
	};
	let drag = $state<Drag | null>(null);
	let said = $state('');
	let colsEl = $state<HTMLElement | null>(null);

	const STEP = SPLIT_STEP_MINUTES;
	const USUAL = 120;
	const top = $derived(preview.startHour * 60);
	const bottom = $derived(preview.endHour * 60);
	const pct = (min: number) => ((min - top) / (bottom - top)) * 100;
	const dayOf = (col: number) => ({ iso: preview.columns[col].key, weekday: col + 1 });
	const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
	const minutesAt = (y: number, box: DOMRect) => top + ((y - box.top) / box.height) * (bottom - top);

	function press(e: PointerEvent, col: number) {
		if (!onlines || !colsEl || drag || (e.pointerType === 'mouse' && e.button !== 0) || preview.columns[col].isPast) return;
		const block = (e.target as Element).closest<HTMLElement>('.cal-block');
		if (block) {
			const blk = preview.columns[col].blocks.find((b) => b.key === block.dataset.key);
			if (!blk) return;
			e.preventDefault();
			const kind = (e.target as Element).closest('.cal-edge') ? 'stretch' : 'move';
			drag = { kind, pid: e.pointerId, idx: blk.idx, fromCol: col, col, start: blk.startMin, end: blk.endMin, wasStart: blk.startMin, wasEnd: blk.endMin, x: e.clientX, y: e.clientY, moved: false };
			return;
		}
		const at = clamp(Math.floor(minutesAt(e.clientY, colsEl.getBoundingClientRect()) / STEP) * STEP, top, bottom - STEP);
		// A finger on an empty part may be scrolling the page, so only a tap adds a time.
		if (e.pointerType !== 'touch') e.preventDefault();
		drag = { kind: 'add', pid: e.pointerId, idx: -1, fromCol: col, col, start: at, end: Math.min(bottom, at + USUAL), wasStart: at, wasEnd: Math.min(bottom, at + USUAL), x: e.clientX, y: e.clientY, moved: false };
	}

	function move(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.pid || !colsEl) return;
		if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
		if (drag.kind === 'add' && e.pointerType === 'touch') {
			drag = null;
			return;
		}
		const box = colsEl.getBoundingClientRect();
		const by = Math.round((((e.clientY - drag.y) / box.height) * (bottom - top)) / STEP) * STEP;
		if (drag.kind === 'add') {
			const to = Math.ceil(minutesAt(e.clientY, box) / STEP) * STEP;
			drag = { ...drag, moved: true, end: clamp(to, drag.start + STEP, bottom) };
		} else if (drag.kind === 'stretch') {
			drag = { ...drag, moved: true, end: clamp(drag.wasEnd + by, drag.wasStart + STEP, bottom) };
		} else {
			const length = drag.wasEnd - drag.wasStart;
			const start = clamp(drag.wasStart + by, top, bottom - length);
			const over = clamp(Math.floor(((e.clientX - box.left) / box.width) * 7), 0, 6);
			drag = { ...drag, moved: true, start, end: start + length, col: preview.columns[over].isPast ? drag.col : over };
		}
	}

	function release(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.pid) return;
		const d = drag;
		drag = null;
		if (d.kind === 'add') {
			onlines?.(addTimeOnCalendar(mode, lines, dayOf(d.col), d.start, d.end));
			said = `Added ${formatMinutesRange(d.start, d.end)} on ${preview.columns[d.col].fullLabel}.`;
			return;
		}
		if (d.col === d.fromCol && d.start === d.wasStart && d.end === d.wasEnd) {
			if (!d.moved && idPrefix) document.getElementById(`${idPrefix}-st-${d.idx}`)?.focus();
			return;
		}
		onlines?.(moveTimeOnCalendar(mode, lines, d.idx, dayOf(d.fromCol), dayOf(d.col), d.start, d.end));
		said = `Moved to ${preview.columns[d.col].fullLabel}, ${formatMinutesRange(d.start, d.end)}.`;
	}

	const drop = () => (drag = null);
</script>

<svelte:window
	onpointermove={move}
	onpointerup={release}
	onpointercancel={drop}
	onkeydown={(e) => {
		if (e.key === 'Escape' && drag) drop();
	}}
/>

<aside class="week-preview" aria-label="Week After Saving">
	<div class="preview-head">
		<h4 class="preview-heading">Week After Saving</h4>
		<span class="preview-count">{totalWords}</span>
	</div>

	<div class="preview-nav">
		<span class="preview-range">{preview.rangeLabel}</span>
		<div class="preview-nav-btns">
			<button
				type="button"
				class="key next-key nav-btn"
				disabled={weekOffset <= 0}
				onclick={() => (weekOffset = Math.max(0, weekOffset - 1))}
			>
				Previous Week
			</button>
			<button
				type="button"
				class="key next-key nav-btn"
				disabled={weekOffset >= MAX_OFFSET}
				onclick={() => (weekOffset = Math.min(MAX_OFFSET, weekOffset + 1))}
			>
				Next Week
			</button>
		</div>
	</div>

	{#if onlines}
		<p class="cal-hint js-only">Press an empty hour to add a time. Drag a time to another day or hour, or drag the lower edge to change the length.</p>
		<p class="sr" role="status">{said}</p>
	{/if}

	<div class="cal-wrap" class:can-press={Boolean(onlines)}>
		<div class="cal-head" aria-hidden="true">
			<span class="cal-corner"></span>
			{#each preview.columns as col (col.key)}
				<span
					class="cal-day-hd"
					class:is-past={col.isPast}
					class:is-today={col.isToday}
				>
					<span>{col.shortLabel}</span>
					{#if col.dateNum}<strong>{col.dateNum}</strong>{/if}
				</span>
			{/each}
		</div>

		<div class="cal-body" style="--hours: {preview.endHour - preview.startHour};">
			<div class="cal-hours" aria-hidden="true">
				{#each preview.hours as hr (hr.hour)}
					<span class="cal-hour-lbl" style="top: {hr.topPct.toFixed(2)}%;">{hr.label}</span>
				{/each}
			</div>

			<div class="cal-cols" bind:this={colsEl}>
				{#each preview.columns as col, c (col.key)}
					<!-- The fields of the form do everything the calendar does, for a keyboard or a screen reader. -->
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<div
						class="cal-col"
						onpointerdown={(e) => press(e, c)}
						class:is-past={col.isPast}
						class:is-today={col.isToday}
						aria-label={col.fullLabel}
					>
						{#each preview.hours as hr (hr.hour)}
							<span class="cal-hline" style="top: {hr.topPct.toFixed(2)}%;"></span>
						{/each}
						{#each col.blocks as blk (blk.key)}
							<div
								class="cal-block"
								class:is-lifted={drag !== null && drag.idx === blk.idx && drag.fromCol === c && drag.moved}
								data-key={blk.key}
								style="top: {blk.topPct.toFixed(2)}%; height: {blk.heightPct.toFixed(2)}%;"
								title={`${blk.timeText}, ${blk.spotsText}`}
							>
								<span class="cal-btime">{blk.timeText}</span>
								{#if blk.cuts.length === 0}
									<span class="cal-bspots">{blk.spotsText}</span>
								{/if}
								{#each blk.cuts as cut (cut.label)}
									<span class="cal-cut" style="top: {cut.topPct.toFixed(2)}%;">{cut.label}</span>
								{/each}
								{#if onlines && !col.isPast}<span class="cal-edge" aria-hidden="true"></span>{/if}
							</div>
						{/each}
						{#if drag && drag.col === c && (drag.moved || drag.kind === 'add')}
							<div class="cal-block is-ghost" style="top: {pct(drag.start)}%; height: {pct(drag.end) - pct(drag.start)}%;">
								<span class="cal-btime">{formatMinutesRange(drag.start, drag.end)}</span>
							</div>
						{/if}
					</div>
				{/each}
			</div>
		</div>
	</div>
</aside>

<style>
	.week-preview {
		background: var(--section-100);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
		padding: var(--space-3);
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
		font-variant-numeric: tabular-nums;
	}
	.preview-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-1) var(--space-3);
		padding-bottom: var(--space-2);
		border-bottom: 1px solid var(--next-row);
	}
	.preview-heading {
		margin: 0;
		font-size: var(--fs-body);
		font-weight: 600;
		color: var(--text);
	}
	.preview-count {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.preview-nav {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}
	.preview-range {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
	}
	.preview-nav-btns {
		display: inline-flex;
		gap: var(--space-2);
	}
	.nav-btn {
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-2);
		font-size: var(--fs-label);
	}
	.cal-wrap {
		display: grid;
		gap: var(--space-1);
		min-width: 0;
	}
	.cal-head {
		display: grid;
		grid-template-columns: 3.1rem repeat(7, minmax(0, 1fr));
		gap: var(--space-1);
		align-items: end;
	}
	.cal-day-hd {
		display: flex;
		flex-direction: column;
		align-items: center;
		font-size: var(--fs-label);
		line-height: var(--lh-tight);
		color: var(--text-muted);
		padding-bottom: var(--space-1);
	}
	.cal-day-hd strong {
		color: var(--text);
		font-weight: 600;
	}
	.cal-day-hd.is-past strong {
		color: var(--text-muted);
		font-weight: 400;
	}
	.cal-day-hd.is-today {
		border-bottom: 2px solid var(--next-action);
	}
	.cal-body {
		display: grid;
		grid-template-columns: 3.1rem minmax(0, 1fr);
		gap: var(--space-1);
		height: calc(var(--hours) * 2rem);
	}
	.cal-hours {
		position: relative;
	}
	.cal-hour-lbl {
		position: absolute;
		left: 0;
		right: var(--space-1);
		font-size: var(--fs-label);
		line-height: 1;
		color: var(--text-muted);
		text-align: end;
		white-space: nowrap;
	}
	.cal-cols {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: var(--space-1);
	}
	.cal-col {
		position: relative;
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius-key);
		min-width: 0;
	}
	.cal-col.is-past {
		background: var(--section-150);
		opacity: 0.72;
	}
	.cal-col.is-today {
		border-top: 2px solid var(--next-action);
	}
	.cal-hline {
		position: absolute;
		left: 0;
		right: 0;
		height: 1px;
		background: var(--next-row);
		pointer-events: none;
	}
	.cal-block {
		position: absolute;
		left: 1px;
		right: 1px;
		z-index: 2;
		background: var(--next-fill);
		color: var(--next-on-fill);
		border: 1px solid var(--text);
		border-radius: var(--radius-key);
		padding: var(--space-1);
		font-size: var(--fs-label);
		line-height: var(--lh-tight);
		overflow: hidden;
		display: flex;
		flex-direction: column;
		gap: 0;
	}
	:global(.next:not(.has-js)) .js-only {
		display: none;
	}
	.cal-hint {
		margin: 0;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.can-press .cal-col:not(.is-past) {
		cursor: cell;
	}
	.can-press .cal-col:not(.is-past) .cal-block {
		cursor: grab;
		touch-action: none;
		user-select: none;
	}
	.cal-block.is-lifted {
		opacity: 0.35;
	}
	.can-press .cal-col .cal-block.is-ghost {
		z-index: 4;
		cursor: grabbing;
		pointer-events: none;
		outline: 2px solid var(--focus-ring);
		outline-offset: 1px;
	}
	.cal-edge {
		position: absolute;
		inset: auto 0 0;
		height: 0.6rem;
		cursor: ns-resize;
		touch-action: none;
	}
	.cal-edge::after {
		content: '';
		position: absolute;
		left: 35%;
		right: 35%;
		bottom: 3px;
		border-top: 2px solid currentColor;
		opacity: 0.6;
	}
	.cal-btime {
		font-weight: 600;
		overflow-wrap: break-word;
	}
	.cal-bspots {
		font-weight: 400;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.cal-cut {
		position: absolute;
		left: 0;
		right: 0;
		padding-inline-start: var(--space-1);
		border-top: 2px solid var(--section-100);
		font-size: var(--fs-label);
		font-weight: 400;
		line-height: var(--lh-tight);
		overflow: hidden;
		white-space: nowrap;
		pointer-events: none;
	}
	@media (max-width: 560px) {
		.cal-btime,
		.cal-bspots {
			visibility: hidden;
		}
		.cal-cut {
			color: transparent;
		}
	}
</style>
