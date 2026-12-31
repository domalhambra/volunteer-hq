<script lang="ts">
	/**
	 * Every form that saves. It posts one save from `saves.ts` and, with
	 * JavaScript, stays put: the words that were saved take the form's place,
	 * with Undo beside them, and only after a pause does the page catch up. A
	 * second press right after the first does nothing. Without JavaScript the
	 * form posts and the page comes back with the same words at the top.
	 */
	import type { Snippet } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import type { Saved, SaveName } from './saves';

	let {
		save,
		fields = {},
		label,
		primary = false,
		finishes = false,
		disabled = false,
		quick = false,
		children,
		onsaved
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
	} = $props();

	/** How long the saved words and Undo stay before the page catches up. */
	const REST_MS = 2500;

	let busy = $state(false);
	let done = $state<Extract<Saved, { ok: true }> | null>(null);
	let why = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;

	const back = $derived(page.url.pathname + page.url.search);

	function rest() {
		clearTimeout(timer);
		timer = setTimeout(async () => {
			await invalidateAll();
			done = null;
		}, REST_MS);
	}
	/** Reading the words, or reaching for Undo, holds the pause. */
	const hold = () => clearTimeout(timer);

	const send = (undoing: boolean) => () => {
		busy = true;
		why = '';
		hold();
		return async ({ result }: { result: { type: string; data?: unknown } }) => {
			busy = false;
			const said = result.type === 'success' ? (result.data as Saved) : ({ ok: false, why: 'Not saved. Check the connection, then press the button again.' } as const);
			if (!said.ok) {
				why = said.why;
				if (done) rest();
				return;
			}
			if (undoing) {
				done = null;
				await invalidateAll();
				return;
			}
			onsaved?.(said);
			if (quick) {
				await invalidateAll();
				return;
			}
			done = said;
			rest();
		};
	};
	$effect(() => hold);
</script>

{#if done}
	<div class="saved" role="status" onpointerenter={hold} onpointerleave={rest} onfocusin={hold} onfocusout={rest}>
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
	<form class="save" method="POST" action="/next/save?/{save}" use:enhance={send(false)}>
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
{#if why}<p class="why" role="alert">{why}</p>{/if}

<style>
	.save { display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-3); }
	.saved { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-4); padding: var(--space-2) var(--space-3); background: var(--next-sand); border-radius: var(--radius); }
	.said { font-weight: 700; color: var(--text-strong); }
	.why { font-weight: 700; color: var(--danger); }
	.box { width: 1em; height: 1em; border: 2px solid currentColor; border-radius: 3px; flex: none; }
</style>
