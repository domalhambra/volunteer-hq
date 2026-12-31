<script lang="ts">
	import type { People } from '../types';
	import { settle } from '../settle';
	import Figure from '../motion/Figure.svelte';
	import PersonRow from './PersonRow.svelte';
	import { SHOW_FIRST, groupHeading } from './filter';

	let {
		group,
		showAll = false
	}: {
		group: People['groups'][number];
		showAll?: boolean;
	} = $props();

	const title = $derived(groupHeading(group));
	const first = $derived(showAll ? group.people : group.people.slice(0, SHOW_FIRST));
	const rest = $derived(showAll ? [] : group.people.slice(SHOW_FIRST));
</script>

<section class="stage-block" class:is-pinned={group.id === 'stars'}>
	<h2 class="stage-head">
		{title}
		<span class="stage-count"><Figure value={group.count} prefix="(" suffix=")" /></span>
	</h2>

	<ul class="people-list">
		{#each first as row (row.who.key)}
			<PersonRow {row} />
		{/each}
	</ul>

	{#if rest.length > 0}
		<details class="more-group" use:settle>
			<summary class="more-toggle">
				<span class="when-closed">Show {rest.length} More</span>
				<span class="when-open">Show Fewer</span>
				<span class="more-arrow" aria-hidden="true"></span>
			</summary>
			<ul class="people-list more-list">
				{#each rest as row (row.who.key)}
					<PersonRow {row} />
				{/each}
			</ul>
		</details>
	{/if}
</section>

<style>
	.stage-block {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.stage-block.is-pinned {
		padding: var(--space-3) var(--space-4);
		background: var(--surface);
		border: 2px solid var(--next-gold);
		border-radius: var(--radius);
	}
	.stage-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2);
		font-size: var(--fs-h2);
		color: var(--text-strong);
	}
	.stage-count {
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
	}
	.people-list {
		border-top: 1px solid var(--next-row);
	}
	.more-list {
		border-top: 0;
	}
	details.more-group > summary.more-toggle {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-min);
		padding: var(--space-1) 0;
		width: max-content;
		max-width: 100%;
		border: 0;
		border-radius: 0;
		background: none;
		background-image: none;
		box-shadow: none;
		color: var(--text);
		font-size: var(--fs-body);
		font-weight: 600;
		text-decoration: underline 1px;
		text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
		text-underline-offset: .22em;
	}
	details.more-group > summary.more-toggle::after {
		content: none;
	}
	details.more-group > summary.more-toggle:hover,
	details.more-group[open] > summary.more-toggle {
		background: none;
		background-image: none;
		box-shadow: none;
		color: var(--next-action);
	}
	details.more-group:not([open]) .when-open {
		display: none;
	}
	details.more-group[open] .when-closed {
		display: none;
	}
	.more-arrow {
		display: inline-block;
		width: 0;
		height: 0;
		border-left: 5px solid transparent;
		border-right: 5px solid transparent;
		border-top: 6px solid currentColor;
	}
	details.more-group[open] .more-arrow {
		transform: rotate(180deg);
	}
</style>
