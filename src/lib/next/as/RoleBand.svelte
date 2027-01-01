<script lang="ts">
	/**
	 * Always-dark top band for See As a Volunteer (`/next/as/[key]`), plainly
	 * separate from the volunteer's own light page below. Announces who is
	 * being previewed, that nothing pressed is saved, and provides "See Someone
	 * Else" (shared `settlePanel` with JS; direct link to `/next/as` without JS)
	 * and "Back to Volunteer HQ".
	 */
	import { onMount, tick } from 'svelte';
	import type { PickerItem } from '../../server/next/as';
	import { settlePanel } from '../motion';
	import VolunteerPicker from './VolunteerPicker.svelte';

	let {
		bandText,
		backHref,
		picker,
		notice = null
	}: {
		bandText: string;
		backHref: string;
		picker: PickerItem[];
		notice?: string | null;
	} = $props();

	let jsReady = $state(false);
	let open = $state(false);
	let btnEl = $state<HTMLButtonElement | null>(null);
	let panelEl = $state<HTMLElement | null>(null);
	let stopPanel: (() => void) | null = null;

	onMount(() => {
		jsReady = true;
		return () => {
			stopPanel?.();
		};
	});

	async function togglePicker() {
		if (open) {
			stopPanel?.();
			stopPanel = null;
			open = false;
			btnEl?.focus({ preventScroll: true });
			return;
		}
		open = true;
		await tick();
		stopPanel?.();
		stopPanel = panelEl ? settlePanel(panelEl, btnEl) : null;
		const inp = panelEl?.querySelector<HTMLInputElement>('input[type="search"]');
		inp?.focus({ preventScroll: true });
	}

	function onKeyDown(e: KeyboardEvent) {
		if (e.key === 'Escape' && open) {
			e.preventDefault();
			togglePicker();
		}
	}
</script>

<svelte:window onkeydown={onKeyDown} />

<aside class="role-band" aria-label="Volunteer Preview Controls">
	<div class="wrap role-band-inner">
		<div class="role-band-top">
			<p class="role-band-copy">{bandText}</p>
			<div class="role-band-actions">
				{#if jsReady}
					<button
						type="button"
						class="key band-btn"
						aria-expanded={open ? 'true' : 'false'}
						aria-controls="band-picker-panel"
						bind:this={btnEl}
						onclick={togglePicker}
					>
						See Someone Else
					</button>
				{:else}
					<a class="key band-btn" href="/next/as">See Someone Else</a>
				{/if}
				<a class="key band-btn band-primary" href={backHref}>Back to Volunteer HQ</a>
			</div>
		</div>

		{#if open}
			<div id="band-picker-panel" class="band-pick-panel" bind:this={panelEl}>
				<VolunteerPicker items={picker} searchId="see-as-band-search" inBand />
			</div>
		{/if}

		{#if notice}
			<p class="role-band-notice" role="status">{notice}</p>
		{/if}
	</div>
</aside>

<style>
	.role-band {
		background: var(--next-band-bg);
		color: var(--next-band-text);
		border-bottom: 1px solid var(--next-band-rule);
	}
	.role-band-inner {
		display: grid;
		gap: var(--space-3);
		padding-block: var(--space-3);
	}
	.role-band-top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	.role-band-copy {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--next-band-text);
	}
	.role-band-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.band-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1.2;
		color: var(--next-band-text);
		background: var(--next-band-btn);
		background-image: none;
		border: 1px solid var(--next-band-border);
		border-radius: var(--radius-key);
		box-shadow: none;
		text-decoration: none;
		cursor: pointer;
	}
	.band-btn:hover {
		background: var(--next-band-surface);
		background-image: none;
		border-color: var(--next-band-text);
		color: var(--next-band-text);
		text-decoration: none;
	}
	.band-primary {
		color: var(--next-band-on-action);
		background: var(--next-band-action);
		border-color: var(--next-band-action);
	}
	.band-primary:hover {
		color: var(--next-band-on-action);
		background: var(--next-band-action);
		border-color: var(--next-band-action);
		outline: 2px solid var(--next-band-text);
		outline-offset: 1px;
	}
	.band-pick-panel {
		padding-top: var(--space-1);
	}
	.role-band-notice {
		padding: var(--space-2) var(--space-3);
		background: var(--next-band-surface);
		border: 1px solid var(--next-band-action);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--next-band-text);
	}
</style>
