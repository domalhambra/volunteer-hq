<script lang="ts">
	/**
	 * One Display choice row (Light or Dark; Movement) on `/next/settings`.
	 * Choice buttons sit side by side with a reserved checkmark slot so nothing
	 * shifts when pressed. Saves to the `/next` display cookie with or without
	 * JavaScript, and applies immediately on `.new-look` with JavaScript.
	 */
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import {
		DISPLAY_SAVED_WORDS,
		type ColorChoice,
		type DisplayPrefs,
		type MovementChoice
	} from './display';

	let {
		kind,
		label,
		help,
		options,
		current
	}: {
		kind: 'colors' | 'movement';
		label: string;
		help?: string;
		options: readonly { value: string; label: string }[];
		current: DisplayPrefs;
	} = $props();

	let savedWords = $state('');
	let busy = $state(false);
	let optimistic = $state<string | null>(null);

	const active = $derived(optimistic ?? current[kind]);
	const back = $derived(page.url.pathname + page.url.search);

	function applyNow(next: DisplayPrefs) {
		if (typeof document === 'undefined') return;
		const nextEl = document.querySelector<HTMLElement>('.new-look');
		if (nextEl) {
			if (next.colors === 'computer') delete nextEl.dataset.colors;
			else nextEl.dataset.colors = next.colors;
			if (next.movement === 'computer') delete nextEl.dataset.movement;
			else nextEl.dataset.movement = next.movement;
		}
		if (next.movement === 'computer') delete document.documentElement.dataset.movement;
		else document.documentElement.dataset.movement = next.movement;
	}

	function pickForm(value: string) {
		return () => {
			busy = true;
			optimistic = value;
			const next: DisplayPrefs =
				kind === 'colors'
					? { colors: value as ColorChoice, movement: current.movement }
					: { colors: current.colors, movement: value as MovementChoice };
			applyNow(next);
			savedWords =
				kind === 'colors'
					? DISPLAY_SAVED_WORDS.colors[next.colors]
					: DISPLAY_SAVED_WORDS.movement[next.movement];
			return async ({ result }: { result: { type: string; data?: { words?: string } } }) => {
				busy = false;
				if (result.type === 'success' && result.data?.words) {
					savedWords = result.data.words;
				}
				await invalidateAll();
				optimistic = null;
			};
		};
	}
</script>

<div class="set-row" id="set-row-{kind}">
	<div class="set-words">
		<p class="set-label" id="set-label-{kind}">{label}</p>
		{#if help}<p class="set-help quiet" id="set-help-{kind}">{help}</p>{/if}
	</div>

	<div
		class="set-control set-choices"
		role="group"
		aria-labelledby="set-label-{kind}"
		aria-describedby={help ? `set-help-${kind}` : undefined}
	>
		{#each options as opt (opt.value)}
			{@const pressed = active === opt.value}
			<form method="POST" action="/next/settings?/display" use:enhance={pickForm(opt.value)}>
				<input
					type="hidden"
					name="colors"
					value={kind === 'colors' ? opt.value : current.colors}
				/>
				<input
					type="hidden"
					name="movement"
					value={kind === 'movement' ? opt.value : current.movement}
				/>
				<input type="hidden" name="changed" value={kind} />
				<input type="hidden" name="back" value={back} />
				<button
					type="submit"
					class="key next-key set-choice"
					id="set-{kind}-{opt.value}"
					aria-pressed={pressed ? 'true' : 'false'}
					disabled={busy}
				>
					<span class="set-check" aria-hidden="true">✓</span>{opt.label}
				</button>
			</form>
		{/each}
	</div>

	{#if savedWords}
		<div class="set-note">
			<div class="set-saved" role="status">
				<p>{savedWords}</p>
			</div>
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
	.set-choices {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		align-content: start;
		gap: var(--space-2);
	}
	.set-choices form {
		display: contents;
	}
	.set-choice {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3) var(--space-1) var(--space-2);
		font-size: var(--fs-label);
		border-radius: var(--radius-key);
	}
	.set-check {
		display: inline-block;
		width: 1.1em;
		text-align: center;
		visibility: hidden;
	}
	.set-choice[aria-pressed='true'] {
		color: var(--next-on-fill);
		background: var(--next-fill);
		border-color: var(--next-fill-edge);
	}
	.set-choice[aria-pressed='true']:hover {
		color: var(--next-on-fill);
		background: var(--next-fill);
		border-color: var(--next-fill-edge);
		outline: 2px solid var(--focus-ring);
		outline-offset: 1px;
	}
	.set-choice[aria-pressed='true'] .set-check {
		visibility: visible;
	}
	.set-note {
		display: flex;
		flex-direction: column;
	}
	.set-saved {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
		padding: var(--space-2) var(--space-3);
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--next-on-sand);
		background: var(--next-sand);
		border: 1px solid var(--next-sand);
		border-radius: var(--radius-key);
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
