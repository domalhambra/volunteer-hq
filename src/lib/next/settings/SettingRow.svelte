<script lang="ts">
	/**
	 * One setting line on `/next/settings`: label and help on the left, current
	 * value and "Edit" beside each other on the right, and an inline edit card
	 * opened with the shared `settle` spring. Every save shows its own result
	 * and Undo button underneath, and works without JavaScript too.
	 */
	import type { Snippet } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import type { Saved } from '../saves';
	import { closeSettle, settle } from '../settle';

	let {
		id,
		label,
		value,
		empty = false,
		help,
		note = null,
		action,
		hiddenFields = {},
		saveLabel,
		keepLabel,
		canEdit = true,
		readOnlyNote = null,
		disabled = false,
		children,
		onreset,
		onsaved
	}: {
		id: string;
		label: string;
		value: string;
		empty?: boolean;
		help?: string;
		note?: string | null;
		action: string;
		hiddenFields?: Record<string, string | number | null | undefined>;
		saveLabel: string;
		keepLabel: string;
		canEdit?: boolean;
		readOnlyNote?: string | null;
		disabled?: boolean;
		children?: Snippet;
		onreset?: () => void;
		onsaved?: (done: Saved) => void;
	} = $props();

	let detailsEl = $state<HTMLDetailsElement | null>(null);
	let busy = $state(false);
	let done = $state<{ words: string; change?: string } | null>(null);
	let why = $state('');

	const back = $derived(page.url.pathname + page.url.search);

	function handleToggle() {
		if (detailsEl && !detailsEl.open) {
			why = '';
			onreset?.();
		}
	}

	function handleKeep() {
		why = '';
		onreset?.();
		if (detailsEl) closeSettle(detailsEl);
	}

	const sendSave = () => () => {
		busy = true;
		why = '';
		return async ({ result }: { result: { type: string; data?: unknown } }) => {
			busy = false;
			const said =
				result.type === 'success'
					? (result.data as Saved)
					: ({
							ok: false,
							why: 'Not saved. Check the connection, then press the save button again.'
						} as const);
			if (!said.ok) {
				why = said.why;
				return;
			}
			onsaved?.(said);
			done = { words: said.words, change: said.change };
			if (detailsEl) closeSettle(detailsEl);
			await invalidateAll();
		};
	};

	const sendUndo = () => () => {
		busy = true;
		why = '';
		return async ({ result }: { result: { type: string; data?: unknown } }) => {
			busy = false;
			const said =
				result.type === 'success'
					? (result.data as Saved)
					: ({
							ok: false,
							why: 'Not undone. Check the connection, then press Undo again.'
						} as const);
			if (!said.ok) {
				why = said.why;
				return;
			}
			done = { words: said.words };
			await invalidateAll();
		};
	};
</script>

<div class="set-row" id="set-row-{id}">
	<div class="set-words">
		<p class="set-label" id="set-label-{id}">{label}</p>
		{#if help}<p class="set-help quiet" id="set-help-{id}">{help}</p>{/if}
		{#if note}<p class="set-help quiet">{note}</p>{/if}
	</div>

	<div class="set-control">
		<div class="set-line">
			<span class="set-value" class:quiet={empty}>{value}</span>
			{#if canEdit}
				<details
					class="set-edit"
					bind:this={detailsEl}
					use:settle
					ontoggle={handleToggle}
				>
					<summary class="key next-key set-edit-btn" aria-describedby="set-label-{id}">Edit</summary>
					<div class="set-panel">
						<form class="set-form" method="POST" {action} use:enhance={sendSave()}>
							{#each Object.entries(hiddenFields) as [name, val] (name)}
								{#if val !== null && val !== undefined}
									<input type="hidden" {name} value={val} />
								{/if}
							{/each}
							<input type="hidden" name="back" value={back} />
							{@render children?.()}
							{#if why}<p class="set-error" role="alert">{why}</p>{/if}
							<div class="set-acts">
								<button
									type="submit"
									class="key next-primary set-btn"
									disabled={busy || disabled}
									aria-busy={busy}
								>
									{saveLabel}
								</button>
								<button
									type="button"
									class="key next-key set-btn set-keep"
									disabled={busy}
									onclick={handleKeep}
								>
									{keepLabel}
								</button>
							</div>
						</form>
					</div>
				</details>
			{/if}
		</div>
		{#if !canEdit && readOnlyNote}
			<p class="set-help quiet">{readOnlyNote}</p>
		{/if}
	</div>

	{#if done || (!canEdit && why)}
		<div class="set-note">
			{#if done}
				<div class="set-saved" role="status">
					<p>{done.words}</p>
					{#if done.change}
						<form method="POST" action="/next/save?/undo" use:enhance={sendUndo()}>
							<input type="hidden" name="change" value={done.change} />
							<input type="hidden" name="back" value={back} />
							<button
								type="submit"
								class="key next-key set-btn"
								disabled={busy}
								aria-label="Undo change to {label}"
							>
								Undo
							</button>
						</form>
					{/if}
				</div>
			{/if}
			{#if why && !(detailsEl && detailsEl.open)}
				<p class="set-error" role="alert">{why}</p>
			{/if}
		</div>
	{/if}
</div>

<style>
	.set-row {
		display: grid;
		gap: var(--space-2) var(--space-6);
		padding-block: var(--space-4);
		border-top: 1px solid var(--next-row);
	}
	.set-row:first-child {
		padding-top: var(--space-1);
		border-top: none;
	}
	.set-words {
		display: grid;
		gap: var(--space-1);
		align-content: start;
	}
	.set-label {
		font-weight: 600;
		line-height: 1.35;
		color: var(--text);
	}
	.set-help {
		max-width: 60ch;
		font-size: var(--fs-label);
	}
	.set-control {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
		min-width: 0;
	}
	.set-line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		width: 100%;
	}
	.set-value {
		font-variant-numeric: tabular-nums;
		overflow-wrap: anywhere;
		color: var(--text);
	}
	.set-value.quiet {
		color: var(--text-muted);
	}
	.set-edit {
		display: contents;
	}
	.set-edit[open] {
		display: block;
		flex: 1 0 100%;
	}
	.set-edit-btn {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
		list-style: none;
		width: fit-content;
	}
	.set-edit[open] > .set-edit-btn {
		background: var(--surface);
		border-color: var(--text);
		box-shadow: none;
	}
	.set-edit-btn::-webkit-details-marker {
		display: none;
	}
	.set-edit-btn::after {
		content: none;
		display: none;
	}
	.set-panel {
		padding-top: var(--space-3);
	}
	.set-form {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		width: 100%;
	}
	.set-acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.set-btn {
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
	}
	:global(.new-look:not(.has-js)) .set-keep {
		display: none;
	}
	.set-note {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.set-saved {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
		padding: var(--space-2) var(--space-3);
		font-size: var(--fs-label);
		color: var(--next-on-sand);
		background: var(--next-sand);
		border: 1px solid var(--next-sand);
		border-radius: var(--radius-key);
	}
	.set-saved p {
		flex: 1 1 auto;
		min-width: 0;
		font-weight: 600;
	}
	.set-error {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--danger);
	}
	@media (min-width: 740px) {
		.set-row {
			grid-template-columns: minmax(0, 1fr) minmax(0, 26rem);
		}
		.set-note {
			grid-column: 1 / -1;
		}
	}
</style>
