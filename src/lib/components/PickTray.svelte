<script lang="ts">
	// The picked tray (spec 4.3, D10): heading, next-step note, one card per
	// picked shift with a calendar-matched date tile, remove link, and Next.
	// Nothing is booked yet; every link is a plain address, so Back walks it.
	// B14 and B21 (mockup 3 left, 2026-12-12): in the phone's day sheet the tray is
	// `pinned`: short (the count, the picked shift, the key) and stuck to the bottom
	// of the screen while the day's list scrolls under it. CSS only, so without
	// script it still sits at the end of the list. The key reads "Continue booking".
	import type { TrayItem } from '../schedule/ownLink';
	import Button from './Button.svelte';

	let {
		tray,
		nextHref,
		primary = true,
		pinned = false
	}: {
		tray: Pick<TrayItem, 'key' | 'date' | 'weekday' | 'day' | 'month' | 'fullDate' | 'time' | 'place' | 'removeHref'>[];
		nextHref: string;
		/** Next is the page's filled key unless something above it is due (G21, P-5). */
		primary?: boolean;
		/** The phone's day sheet: the short tray, stuck to the bottom of the screen. */
		pinned?: boolean;
	} = $props();
</script>

{#if tray.length && pinned}
	<section class="pick-tray pinned" aria-label="Picked shifts">
		<p class="pin-line">
			<b>{tray.length} {tray.length === 1 ? 'shift' : 'shifts'} picked</b>
			{#each tray as t (t.key)}<span>{t.fullDate}, {t.time}, {t.place}.</span>{/each}
			<span>Not booked yet.</span>
		</p>
		<p class="pick-actions">
			<Button variant={primary ? 'primary' : 'action'} href={nextHref}>Continue booking</Button>
		</p>
	</section>
{:else if tray.length}
	<section class="pick-tray" id="pick-tray" tabindex="-1" aria-label="Picked shifts">
		<div class="pick-head">
			<h2>{tray.length} {tray.length === 1 ? 'shift' : 'shifts'} picked</h2>
			<p class="pick-note">Not booked yet. Next, tell us if you need sheets.</p>
		</div>
		<ul class="shift-list">
			{#each tray as t (t.key)}
				<li class="shift-card">
					<time class="date-tile" datetime={t.date} aria-label={t.fullDate}>
						<span class="sr">{t.fullDate}</span>
						<span class="tile-wd" aria-hidden="true">{t.weekday}</span>
						<span class="tile-day" aria-hidden="true">{t.day}</span>
						<span class="tile-mon" aria-hidden="true">{t.month}</span>
					</time>
					<div class="shift-info">
						<p class="shift-time">{t.time}</p>
						<p class="shift-place">{t.place}</p>
						<a class="remove" href={t.removeHref} data-sveltekit-reset="false">Never mind, remove this shift<span class="sr"> ({t.fullDate}, {t.time})</span></a>
					</div>
				</li>
			{/each}
		</ul>
		<p class="pick-actions">
			<Button variant={primary ? 'primary' : 'action'} href={nextHref}>Continue booking</Button>
		</p>
	</section>
{/if}

<style>
	.pick-tray {
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4) var(--space-3);
		background: var(--azurite-wash);
		border: 2px solid var(--accent-fill);
		border-radius: var(--radius);
		color: var(--text);
	}
	/* Stuck to the sheet's bottom edge, which is the screen's: the sheet's own bottom padding is taken back,
	   and it runs edge to edge over the list. */
	.pinned {
		position: sticky;
		bottom: calc(-1 * var(--space-4));
		z-index: 2;
		gap: var(--space-2);
		margin: 0 calc(-1 * var(--space-3)) calc(-1 * var(--space-4));
		padding: var(--space-3) var(--space-3) var(--space-4);
		border-width: 2px 0 0;
		border-radius: 0;
		box-shadow: var(--sheet-shadow);
	}
	.pin-line {
		display: flex;
		flex-direction: column;
		margin: 0;
		font-size: var(--fs-body);
		color: var(--text);
	}
	.pin-line b {
		font-size: var(--fs-h2);
		color: var(--text-strong);
	}
	.pick-head {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.pick-head h2 {
		margin: 0;
		font-size: var(--fs-h2);
		line-height: var(--lh-tight);
		color: var(--text-strong);
	}
	.pick-note {
		margin: 0;
		font-size: var(--fs-body);
		line-height: var(--lh-body);
		color: var(--text);
	}
	.shift-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.shift-card {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		padding: var(--pad-card);
		background: var(--paper);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		box-shadow: var(--drop);
	}
	/* Calendar-matched date tile: echoes ShiftCalendar.svelte's picked day
	   (--azurite-wash fill, --accent-fill border, --link-hover bold day, --text-muted weekday). */
	.date-tile {
		flex: none;
		width: 68px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: calc(var(--space-1) / 2);
		padding: var(--space-2) var(--space-1);
		background: var(--azurite-wash);
		border: 2px solid var(--accent-fill);
		border-radius: var(--radius);
		text-align: center;
		white-space: nowrap;
	}
	.tile-wd,
	.tile-mon {
		font-size: var(--fs-label);
		font-weight: 700;
		line-height: 1.1;
		letter-spacing: 0.04em;
		color: var(--text-muted);
	}
	.tile-day {
		font-size: var(--fs-title);
		font-weight: 700;
		line-height: 1;
		color: var(--link-hover);
	}
	.shift-info {
		flex: 1 1 auto;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-1);
	}
	.shift-time {
		margin: 0;
		font-size: var(--fs-body);
		font-weight: 700;
		line-height: var(--lh-tight);
		color: var(--text-strong);
	}
	.shift-place {
		margin: 0;
		font-size: var(--fs-body);
		line-height: var(--lh-body);
		color: var(--text);
	}
	.remove {
		display: inline-flex;
		align-items: center;
		max-width: 100%;
		min-height: var(--control-min);
		padding: var(--space-1) 0;
		font-size: var(--fs-body);
		line-height: var(--lh-tight);
		color: var(--link);
		text-decoration: underline;
		text-underline-offset: 3px;
		border-radius: var(--radius-key);
	}
	.remove:hover {
		color: var(--link-hover);
	}
	.remove:focus-visible {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.pick-actions {
		margin: 0;
	}
	.pick-actions :global(.key) {
		width: 100%;
	}
	@media (prefers-contrast: more), (forced-colors: active), print {
		.shift-card {
			box-shadow: none;
		}
	}
</style>
