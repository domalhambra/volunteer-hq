<script lang="ts">
	import type { AtStep } from '../types';
	import Figure from '../motion/Figure.svelte';
	import Facts from '../Facts.svelte';
	import MoreRows from './MoreRows.svelte';

	const SHOW_FIRST = 5;

	let { title, people }: { title: string; people: AtStep[] } = $props();

	const first = $derived(people.slice(0, SHOW_FIRST));
	const more = $derived(people.slice(SHOW_FIRST));
</script>

<section class="sec-block" aria-label={title}>
	<h2 class="sec-head">{title} <span class="sec-count"><Figure value={people.length} prefix="(" suffix=")" /></span></h2>
	<ul class="step-others">
		{#each first as person (person.who.key)}
			<li>
				<span class="step-other-name"><a href={person.who.href}>{person.who.name}</a></span>
				{#if person.facts.length > 0}
					<div class="step-other-facts"><Facts facts={person.facts} /></div>
				{/if}
			</li>
		{/each}
	</ul>
	{#if more.length > 0}
		<MoreRows count={more.length}>
			<ul class="step-others more-list">
				{#each more as person (person.who.key)}
					<li>
						<span class="step-other-name"><a href={person.who.href}>{person.who.name}</a></span>
						{#if person.facts.length > 0}
							<div class="step-other-facts"><Facts facts={person.facts} /></div>
						{/if}
					</li>
				{/each}
			</ul>
		</MoreRows>
	{/if}
</section>

<style>
	.sec-block {
		margin-top: var(--space-6);
	}
	.sec-head {
		margin: 0 0 var(--space-2);
		font-size: var(--fs-h2);
		line-height: var(--lh-tight);
		color: var(--text-strong);
	}
	.sec-count {
		margin-inline-start: var(--space-1);
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	.step-others {
		border-top: 1px solid var(--next-row);
	}
	.step-others.more-list {
		border-top: 0;
	}
	.step-others li {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: baseline;
		gap: var(--space-1) var(--space-4);
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--next-row);
	}
	.step-other-name a {
		font-weight: 700;
		color: var(--text-strong);
	}
	@container tasks (min-width: 560px) {
		.step-others li {
			grid-template-columns: 10rem minmax(0, 1fr);
		}
	}
</style>
