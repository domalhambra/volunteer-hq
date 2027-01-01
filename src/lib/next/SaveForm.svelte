<script module lang="ts">
	import type { Saved } from './saves';

	type ActiveQuick = {
		id: string;
		done: Extract<Saved, { ok: true }> | null;
		undone: string;
		restoreFocus: boolean;
	};

	let activeQuick = $state<ActiveQuick | null>(null);
	let quickTimer: ReturnType<typeof setTimeout> | undefined;

	function clearQuickTimer() {
		clearTimeout(quickTimer);
	}

	function scheduleQuickClear(ms: number) {
		clearTimeout(quickTimer);
		quickTimer = setTimeout(() => {
			activeQuick = null;
		}, ms);
	}
</script>

<script lang="ts">
	/**
	 * Every form that saves. It posts one save from `saves.ts` and, with
	 * JavaScript, stays put: the words that were saved take the form's place,
	 * with Undo beside them, and only after a pause does the page catch up. A
	 * second press right after the first does nothing. Without JavaScript the
	 * form posts and the page comes back with the same words at the top.
	 */
	import { tick, type Snippet } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import type { SaveName } from './saves';

	let {
		save,
		fields = {},
		label,
		primary = false,
		finishes = false,
		disabled = false,
		quick = false,
		children,
		onsaved,
		onsettled
	}: {
		save: SaveName;
		/** Sent as hidden fields. */
		fields?: Record<string, string | number | null | undefined>;
		label: string;
		primary?: boolean;
		/** One press finishes the task, so the button gets the tick box. */
		finishes?: boolean;
		disabled?: boolean;
		/** For a small change on a page that stays: no pause and no words in the form's place. */
		quick?: boolean;
		children?: Snippet;
		onsaved?: (done: Saved) => void;
		/** Runs after the saved pause finishes and the page refreshes. */
		onsettled?: () => void;
	} = $props();

	/** How long the saved words and Undo stay before the page catches up. */
	const REST_MS = 2500;
	const FOCUSABLE =
		'summary, a[href], button:not(:disabled), input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

	let inFlight = false;
	let busy = $state(false);
	let done = $state<Extract<Saved, { ok: true }> | null>(null);
	let why = $state('');
	// What Undo put back, and what it could not: said once, until the next press.
	let undone = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;
	let savedEl = $state<HTMLElement | null>(null);
	let quickSavedEl = $state<HTMLElement | null>(null);
	let formEl = $state<HTMLFormElement | null>(null);

	const quickId = $derived(
		`${save}:${fields.person ?? fields.place ?? fields.shift ?? fields.key ?? ''}`
	);
	const quickEntry = $derived(quick && activeQuick?.id === quickId ? activeQuick : null);
	const quickDone = $derived(quickEntry?.done ?? null);
	const quickUndone = $derived(quickEntry?.undone ?? '');

	$effect(() => {
		if (!quickEntry?.restoreFocus || !formEl) return;
		if (typeof document !== 'undefined') {
			const cur = document.activeElement;
			const lost = !cur || cur === document.body || !document.contains(cur);
			if (lost) firstFocusable(formEl)?.focus({ preventScroll: true });
		}
		if (activeQuick?.id === quickId) {
			activeQuick = { ...activeQuick, restoreFocus: false };
		}
	});

	const back = $derived(page.url.pathname + page.url.search);

	function firstFocusable(root: Element | null | undefined): HTMLElement | null {
		if (!root) return null;
		const hit = root.matches(FOCUSABLE) ? root : root.querySelector(FOCUSABLE);
		return hit instanceof HTMLElement ? hit : null;
	}

	function findNextFocus(from: HTMLElement | null): {
		host: HTMLElement | null;
		summary: HTMLElement | null;
		sibling: HTMLElement | null;
	} {
		if (!from) return { host: null, summary: null, sibling: null };
		const host = from.parentElement;
		const details = from.closest('details');
		const summary = details?.querySelector(':scope > summary');
		const item = from.closest('li, details.job-row, details.task-row, details.shift-row, details.part, details.inline-edit, details.ask-box');
		let sibling: HTMLElement | null = null;
		if (item) {
			let cur = item.nextElementSibling;
			while (cur && !sibling) {
				sibling = firstFocusable(cur);
				cur = cur.nextElementSibling;
			}
			cur = item.previousElementSibling;
			while (cur && !sibling) {
				sibling = firstFocusable(cur);
				cur = cur.previousElementSibling;
			}
		}
		return {
			host,
			summary: summary instanceof HTMLElement ? summary : null,
			sibling
		};
	}

	function moveFocusAfterDone(targets: ReturnType<typeof findNextFocus>) {
		if (typeof document === 'undefined') return;
		const active = document.activeElement;
		const lost = !active || active === document.body || !document.contains(active);
		if (!lost) return;
		if (targets.sibling?.isConnected) {
			targets.sibling.focus({ preventScroll: true });
			return;
		}
		if (targets.summary?.isConnected) {
			targets.summary.focus({ preventScroll: true });
			return;
		}
		const inHost = targets.host?.isConnected ? firstFocusable(targets.host) : null;
		if (inHost) {
			inHost.focus({ preventScroll: true });
			return;
		}
		const fallback =
			firstFocusable(document.querySelector('main')) ??
			document.querySelector<HTMLElement>('main h1, h1');
		if (fallback) {
			if (!fallback.matches(FOCUSABLE) && !fallback.hasAttribute('tabindex')) fallback.tabIndex = -1;
			fallback.focus({ preventScroll: true });
		}
	}

	function rest() {
		clearTimeout(timer);
		timer = setTimeout(async () => {
			const hadFocus =
				typeof document !== 'undefined' &&
				Boolean(savedEl && (document.activeElement === savedEl || savedEl.contains(document.activeElement)));
			const targets = findNextFocus(savedEl);
			await invalidateAll();
			done = null;
			await tick();
			onsettled?.();
			if (hadFocus) moveFocusAfterDone(targets);
		}, REST_MS);
	}
	/** Reading the words, or reaching for Undo, holds the pause. */
	const hold = () => clearTimeout(timer);
	const holdQuick = () => clearQuickTimer();
	const restQuick = () => scheduleQuickClear(REST_MS);

	function onSavedFocusIn(e: FocusEvent) {
		// Automatic focus on the status box itself lets the timer run; moving focus onto Undo pauses it.
		if (e.target && e.target !== savedEl) hold();
	}
	function onSavedFocusOut(e: FocusEvent) {
		const next = e.relatedTarget;
		if (!(next instanceof Node && savedEl?.contains(next))) rest();
	}
	function onQuickFocusOut(e: FocusEvent) {
		const next = e.relatedTarget;
		if (!(next instanceof Node && quickSavedEl?.contains(next))) restQuick();
	}
	function onQuickKeyDown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			holdQuick();
			if (activeQuick?.id === quickId) activeQuick = null;
			firstFocusable(formEl)?.focus({ preventScroll: true });
		}
	}

	const send = (undoing: boolean) => ({ cancel }: { cancel: () => void }) => {
		if (inFlight || busy) {
			cancel();
			return;
		}
		inFlight = true;
		busy = true;
		why = '';
		undone = '';
		if (quick) {
			holdQuick();
			if (!undoing && activeQuick?.id === quickId) activeQuick = null;
		}
		hold();
		return async ({ result }: { result: { type: string; data?: unknown } }) => {
			inFlight = false;
			busy = false;
			const said = result.type === 'success' ? (result.data as Saved) : ({ ok: false, why: 'Not saved. Check the connection, then press the button again.' } as const);
			if (!said.ok) {
				why = said.why;
				if (done) rest();
				else if (quick && activeQuick?.id === quickId) restQuick();
				return;
			}
			if (undoing) {
				if (quick) {
					activeQuick = { id: quickId, done: null, undone: said.words, restoreFocus: true };
					await invalidateAll();
					await tick();
					firstFocusable(formEl)?.focus({ preventScroll: true });
					restQuick();
					return;
				}
				const targets = findNextFocus(savedEl);
				done = null;
				undone = said.words;
				await invalidateAll();
				await tick();
				const backTarget = firstFocusable(formEl) ?? targets.summary ?? targets.sibling;
				backTarget?.focus({ preventScroll: true });
				return;
			}
			onsaved?.(said);
			if (quick) {
				activeQuick = { id: quickId, done: said, undone: '', restoreFocus: true };
				await invalidateAll();
				restQuick();
				return;
			}
			done = said;
			await tick();
			savedEl?.focus({ preventScroll: true });
			rest();
		};
	};
	$effect(() => hold);
</script>

{#if quick}
	<span class="quick-wrap">
		<form class="save" method="POST" action="/next/save?/{save}" bind:this={formEl} use:enhance={send(false)}>
			{#each Object.entries(fields) as [name, value] (name)}
				{#if value !== null && value !== undefined}<input type="hidden" {name} {value} />{/if}
			{/each}
			<input type="hidden" name="back" value={back} />
			{@render children?.()}
			<button class="key {primary ? 'next-primary' : 'next-key'}" disabled={busy || disabled} aria-busy={busy}>
				{#if finishes}<span class="box" aria-hidden="true"></span>{/if}{label}
			</button>
		</form>
		{#if quickDone || quickUndone}
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
			<div
				class="quick-saved"
				role="status"
				bind:this={quickSavedEl}
				onpointerenter={holdQuick}
				onpointerleave={restQuick}
				onfocusin={holdQuick}
				onfocusout={onQuickFocusOut}
				onkeydown={onQuickKeyDown}
			>
				{#if quickDone}
					<span class="quick-said">{quickDone.words}</span>
					{#if quickDone.change}
						<form class="quick-undo-form" method="POST" action="/next/save?/undo" use:enhance={send(true)}>
							<input type="hidden" name="change" value={quickDone.change} />
							<input type="hidden" name="back" value={back} />
							<button class="quick-undo" disabled={busy}>Undo</button>
						</form>
					{/if}
				{:else}
					<span class="quick-undone">{quickUndone}</span>
				{/if}
			</div>
		{/if}
	</span>
{:else if done}
	<div
		class="saved"
		role="status"
		tabindex="-1"
		bind:this={savedEl}
		onpointerenter={hold}
		onpointerleave={rest}
		onfocusin={onSavedFocusIn}
		onfocusout={onSavedFocusOut}
	>
		<p class="said">{done.words}</p>
		{#if done.change}
			<form method="POST" action="/next/save?/undo" use:enhance={send(true)}>
				<input type="hidden" name="change" value={done.change} />
				<input type="hidden" name="back" value={back} />
				<button class="key next-key" disabled={busy}>Undo</button>
			</form>
		{/if}
	</div>
{:else}
	<form class="save" method="POST" action="/next/save?/{save}" bind:this={formEl} use:enhance={send(false)}>
		{#each Object.entries(fields) as [name, value] (name)}
			{#if value !== null && value !== undefined}<input type="hidden" {name} {value} />{/if}
		{/each}
		<input type="hidden" name="back" value={back} />
		{@render children?.()}
		<button class="key {primary ? 'next-primary' : 'next-key'}" disabled={busy || disabled} aria-busy={busy}>
			{#if finishes}<span class="box" aria-hidden="true"></span>{/if}{label}
		</button>
	</form>
{/if}
{#if undone}<p class="undone" role="status">{undone}</p>{/if}
{#if why}<p class="why" role="alert">{why}</p>{/if}

<style>
	.save { display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-3); max-width: 100%; min-width: 0; }
	.save > button.key { overflow-wrap: anywhere; }
	.saved { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-4); padding: var(--space-2) var(--space-3); background: var(--next-sand); color: var(--next-on-sand); border-radius: var(--radius); }
	.saved:focus { outline: none; }
	.saved:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
	.said { font-weight: 600; color: var(--text-strong); }
	.undone { color: var(--text-muted); font-size: var(--fs-label); max-width: 34rem; }
	.why { font-weight: 600; color: var(--danger); }
	.box { width: 1em; height: 1em; border: 2px solid currentColor; border-radius: 3px; flex: none; }
	.quick-wrap { position: relative; display: inline-flex; align-items: center; }
	.quick-saved {
		position: absolute;
		top: calc(100% + var(--space-1));
		left: 0;
		z-index: 30;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		width: max-content;
		max-width: min(26rem, calc(100vw - var(--gutter) * 2));
		padding: var(--space-2) var(--space-3);
		background: var(--next-sand);
		color: var(--next-on-sand);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		font-size: var(--fs-label);
		font-weight: 400;
		line-height: 1.35;
		white-space: normal;
	}
	.quick-said { font-weight: 600; color: var(--text-strong); }
	.quick-undone { color: var(--text-muted); }
	.quick-undo-form { display: inline-flex; margin: 0; }
	.quick-undo {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		background: var(--surface-raised);
		color: var(--text);
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		font: inherit;
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1.2;
		cursor: pointer;
	}
	.quick-undo:hover { border-color: var(--text); }
	.quick-undo:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
</style>
