<script lang="ts">
	import type { PersonRow } from '../types';
	import StepTrack from '../StepTrack.svelte';
	import Facts from '../Facts.svelte';
	import { sortFacts } from './filter';

	let { row }: { row: PersonRow } = $props();
	const orderedFacts = $derived(sortFacts(row.facts));
</script>

<li class="person-row">
	<span
		class="star-mark"
		class:on={row.star}
		aria-label={row.star ? 'Priority volunteer' : undefined}
		aria-hidden={row.star ? undefined : 'true'}
	>
		{row.star ? '★' : '☆'}
	</span>

	<span class="col-name">
		<a class="person-link" href={row.who.href}>{row.who.name}</a>
	</span>

	<span class="col-contact">
		<span class="contact-email" class:missing={!row.who.email}>
			{row.who.email ?? 'No email address'}
		</span>
		<span class="contact-phone" class:missing={!row.who.phone}>
			{row.who.phone ?? 'No phone number'}
		</span>
		<span class="contact-quad" class:empty={!row.quadrant}>
			{#if row.quadrant}
				<span class="sr">Quadrant </span>{row.quadrant}
			{/if}
		</span>
	</span>

	<span class="col-step">
		<StepTrack step={row.step} short />
	</span>

	<div class="col-facts">
		{#if orderedFacts.length > 0}
			<Facts facts={orderedFacts} />
		{/if}
	</div>
</li>

<style>
	.person-row {
		display: grid;
		grid-template-columns: 36px minmax(0, 1fr);
		gap: var(--space-1) var(--space-3);
		align-items: start;
		padding: var(--space-3) var(--space-1);
		border-bottom: 1px solid var(--next-row);
	}
	.star-mark {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: var(--control-min);
		min-height: var(--control-min);
		border: 1px solid var(--section-300);
		border-radius: var(--radius-key);
		background: var(--surface);
		color: var(--text-muted);
		font-size: var(--fs-body);
		line-height: 1;
	}
	.star-mark.on {
		background: var(--next-gold);
		border-color: var(--border-strong);
		color: var(--text-strong);
	}
	.col-name,
	.col-contact,
	.col-step,
	.col-facts {
		min-width: 0;
		grid-column: 2;
	}
	.person-link {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		font-size: var(--fs-body);
		font-weight: 700;
		color: var(--text-strong);
	}
	.person-link:hover {
		color: var(--next-action);
	}
	.col-contact {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-3);
		font-size: var(--fs-body);
		color: var(--text);
	}
	.contact-email,
	.contact-phone,
	.contact-quad {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.missing {
		color: var(--text-muted);
	}
	.contact-quad.empty {
		display: none;
	}

	/* Tablet: 4 columns, facts fold cleanly to the second line */
	@media (min-width: 700px) {
		.person-row {
			grid-template-columns: 36px minmax(0, 1fr) minmax(0, 1.25fr) 150px;
			align-items: baseline;
		}
		.star-mark {
			grid-column: 1;
			align-self: center;
		}
		.col-name {
			grid-column: 2;
		}
		.col-contact {
			grid-column: 3;
			flex-direction: column;
			gap: var(--space-1);
		}
		.col-step {
			grid-column: 4;
		}
		.col-facts {
			grid-column: 2 / -1;
		}
	}

	/* Medium desktop: facts join the same row */
	@media (min-width: 1000px) {
		.person-row {
			grid-template-columns: 36px minmax(0, 1.05fr) minmax(0, 1.25fr) 150px minmax(0, 1.6fr);
			align-items: center;
		}
		.col-facts {
			grid-column: 5;
		}
	}

	/* Wide desktop: every person is one single line with separate columns */
	@media (min-width: 1280px) {
		.person-row {
			grid-template-columns: 36px minmax(0, 0.9fr) minmax(0, 1.05fr) minmax(0, 9.75rem) 2.25rem 150px minmax(0, 2.55fr);
			align-items: center;
		}
		.col-contact {
			display: contents;
		}
		.contact-email {
			grid-column: 3;
		}
		.contact-phone {
			grid-column: 4;
		}
		.contact-quad {
			grid-column: 5;
		}
		.contact-quad.empty {
			display: block;
		}
		.col-step {
			grid-column: 6;
		}
		.col-facts {
			grid-column: 7;
		}
	}
</style>
