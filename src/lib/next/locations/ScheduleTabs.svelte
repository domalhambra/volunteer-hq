<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		active,
		upcomingShiftsCount,
		recurringCount,
		oneOffCount,
		action
	}: {
		active: 'shifts' | 'recurring' | 'oneoff' | 'results';
		upcomingShiftsCount: number;
		recurringCount: number;
		oneOffCount: number;
		action?: Snippet;
	} = $props();
</script>

<div class="sched-views-bar">
	<nav class="sched-views" aria-label="Schedule Views">
		<a
			class="sched-view-tab"
			class:is-on={active === 'shifts'}
			href="/next/schedule"
			aria-current={active === 'shifts' ? 'page' : undefined}
		>
			<span class="tab-label">Shifts</span>
			<span class="tab-count">{upcomingShiftsCount}</span>
		</a>
		<a
			class="sched-view-tab"
			class:is-on={active === 'recurring'}
			href="/next/schedule/locations"
			aria-current={active === 'recurring' ? 'page' : undefined}
		>
			<span class="tab-label">Recurring Locations</span>
			<span class="tab-count">{recurringCount}</span>
		</a>
		<a
			class="sched-view-tab"
			class:is-on={active === 'oneoff'}
			href="/next/schedule/locations?tab=oneoff"
			aria-current={active === 'oneoff' ? 'page' : undefined}
		>
			<span class="tab-label">One-Off Locations</span>
			<span class="tab-count">{oneOffCount}</span>
		</a>
		<a
			class="sched-view-tab"
			class:is-on={active === 'results'}
			href="/next/schedule/locations?tab=results"
			aria-current={active === 'results' ? 'page' : undefined}
		>
			<span class="tab-label">Results by Location</span>
		</a>
	</nav>
	{#if action}
		<div class="sched-view-action">
			{@render action()}
		</div>
	{/if}
</div>

<style>
	.sched-views-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: flex-start;
		gap: var(--space-2) var(--space-6);
		border-bottom: 1px solid var(--next-row);
	}
	/* The form opens downward from its button: the page links stay where they were. */
	.sched-views-bar:has(:global(details[open])) {
		align-items: flex-start;
	}
	.sched-views {
		display: flex;
		flex-wrap: wrap;
		align-items: stretch;
		gap: 0 var(--space-4);
	}
	.sched-view-tab {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-h);
		padding: var(--space-2) 0;
		border-bottom: 3px solid transparent;
		color: var(--text-muted);
		font-weight: 400;
		text-decoration: none;
		white-space: nowrap;
	}
	:global(.new-look) a.sched-view-tab {
		text-decoration: none;
		color: var(--text-muted);
	}
	:global(.new-look) a.sched-view-tab:hover {
		color: var(--text);
	}
	:global(.new-look) a.sched-view-tab.is-on {
		color: var(--text);
		font-weight: 600;
		border-bottom-color: var(--text);
	}
	.tab-label {
		line-height: var(--lh-tight);
	}
	.tab-count {
		font-size: var(--fs-label);
		font-weight: 400;
		line-height: var(--lh-tight);
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	.sched-view-action {
		padding-bottom: var(--space-2);
		flex: 0 1 auto;
		max-width: 100%;
	}
	@media (max-width: 480px) {
		.sched-views {
			gap: 0 var(--space-3);
		}
		.sched-view-tab {
			font-size: var(--fs-label);
			gap: var(--space-1);
		}
	}
</style>
