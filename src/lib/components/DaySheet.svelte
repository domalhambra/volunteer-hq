<script lang="ts">
	// Phone: a day's shifts in a sheet over the dimmed calendar (spec 4.2). It is
	// the page itself with `day` in the address, so Close, a tap on the dimmed
	// calendar and the browser Back button all go to the address without it.
	// Escape follows Close when script runs. Wider screens show the day beside the
	// calendar instead, so the sheet hides there.
	// It is not modal: the page under it stays in reach, so no aria-modal. When
	// script runs, focus goes to Close as the sheet opens; on a wide screen the
	// sheet is hidden and Close cannot take focus, so nothing moves (final review M7).
	// The sheet takes at most half the screen, and on opening the page scrolls so the
	// calendar sits in the top half, still in view (Dom, 2026-12-07, over the mockup's 80vh).
	import { type Snippet } from 'svelte';
	import { afterNavigate } from '$app/navigation';

	let { label, closeHref, children }: { label: string; closeHref: string; children: Snippet } = $props();
	let close: HTMLAnchorElement | undefined = $state();
	let root: HTMLDivElement | undefined = $state();
	const onkeydown = (e: KeyboardEvent) => {
		if (e.key === 'Escape') close?.click();
	};
	// After SvelteKit has set the scroll for the navigation that opened the sheet, and once only,
	// so a pick inside the sheet does not move the page again.
	let placed = false;
	afterNavigate(() => {
		if (placed || !close || close.offsetParent === null) return;
		placed = true;
		// The calendar is in the section just before the sheet.
		const cal = root?.previousElementSibling?.querySelector('.cal-col');
		// A day in a late week goes just above the sheet, so the picked day is never under it.
		const day = cal?.querySelector('[aria-current="date"]');
		const top = cal ? cal.getBoundingClientRect().top - 8 : 0;
		const low = day && root ? day.getBoundingClientRect().bottom + 8 - (window.innerHeight - root.offsetHeight) : top;
		if (cal) window.scrollTo({ top: Math.max(0, Math.max(top, low) + window.scrollY) });
		close.focus({ preventScroll: true });
	});
</script>

<svelte:window {onkeydown} />

<div class="day-sheet" bind:this={root}>
	<a class="scrim" href={closeHref} data-sveltekit-reset="false" aria-hidden="true" tabindex="-1"></a>
	<div class="sheet" role="dialog" aria-label={label}>
		<div class="sheet-top">
			<span class="grab" aria-hidden="true"></span>
			<a class="close" href={closeHref} data-sveltekit-reset="false" bind:this={close}>Close</a>
		</div>
		{@render children()}
	</div>
</div>

<style>
	/* Room under the page as tall as the sheet, so the calendar can scroll up above it. */
	.day-sheet {
		height: 50vh;
		height: 50dvh;
	}
	.scrim {
		position: fixed;
		inset: 0;
		z-index: 20;
		background: var(--scrim);
	}
	.sheet {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 21;
		max-height: 50vh;
		max-height: 50dvh;
		overflow: auto;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: 0 var(--space-3) var(--space-4);
		background: var(--surface);
		color: var(--text);
		border-radius: var(--radius) var(--radius) 0 0;
		box-shadow: var(--sheet-shadow);
	}
	.sheet-top {
		position: sticky;
		top: 0;
		z-index: 1;
		display: flex;
		justify-content: flex-end;
		align-items: center;
		padding-top: var(--space-1);
		background: var(--surface);
	}
	.grab {
		position: absolute;
		left: 50%;
		top: var(--space-2);
		width: 44px;
		height: 5px;
		transform: translateX(-50%);
		border-radius: 3px;
		background: var(--section-300);
	}
	.close {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		color: var(--link);
	}
	@media (min-width: 768px) {
		.day-sheet {
			display: none;
		}
	}
</style>
