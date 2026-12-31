<script lang="ts">
	import type { PersonRow } from '../types';
	import { settle } from '../settle';
	import SaveForm from '../SaveForm.svelte';
	import StepTrack from '../StepTrack.svelte';
	import Facts from '../Facts.svelte';
	import { sortFacts } from './filter';

	let { row }: { row: PersonRow } = $props();
	const orderedFacts = $derived(sortFacts(row.facts));
	const safeId = $derived(row.who.key.replace(/[^a-zA-Z0-9_-]/g, '_'));
</script>

<li class="person-row">
	<span class="col-name">
		<span
			class="row-star"
			class:is-starred={row.star}
			title={row.star ? `Remove priority from ${row.who.name}` : `Make ${row.who.name} a priority`}
		>
			<SaveForm
				save="star"
				quick
				fields={{ person: row.who.key, on: row.star ? '0' : '1' }}
				label={row.star ? '★' : '☆'}
			/>
		</span>
		<a class="person-link" href={row.who.href}>{row.who.name}</a>
	</span>

	<span class="col-contact">
		<span class="contact-email" class:missing={!row.who.email}>
			{#if row.who.email}
				{row.who.email}
			{:else}
				<span class="missing-words">No email address</span>
				<details class="row-add" use:settle>
					<summary class="next-link">Add an Email Address</summary>
					<div class="row-add-box">
						<SaveForm save="email" fields={{ person: row.who.key }} label="Save the Email Address" primary>
							<label class="row-add-label" for="row-email-{safeId}">Email address for {row.who.name}</label>
							<input id="row-email-{safeId}" type="email" name="email" autocomplete="off" required />
						</SaveForm>
					</div>
				</details>
			{/if}
		</span>
		<span class="contact-phone" class:missing={!row.who.phone}>
			{#if row.who.phone}
				{row.who.phone}
			{:else}
				<span class="missing-words">No phone number</span>
				<details class="row-add" use:settle>
					<summary class="next-link">Add a Phone Number</summary>
					<div class="row-add-box">
						<SaveForm save="phone" fields={{ person: row.who.key }} label="Save the Phone Number" primary>
							<label class="row-add-label" for="row-phone-{safeId}">Phone number for {row.who.name}</label>
							<input id="row-phone-{safeId}" type="tel" name="phone" autocomplete="off" required />
						</SaveForm>
					</div>
				</details>
			{/if}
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
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-1) var(--space-3);
		align-items: start;
		padding: var(--space-1);
		border-bottom: 1px solid var(--next-row);
	}
	.col-name {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.row-star {
		flex: none;
	}
	.row-star :global(.save) {
		flex-direction: row;
		align-items: center;
		gap: 0;
	}
	.row-star :global(.key) {
		min-width: var(--control-min);
		min-height: var(--control-min);
		padding: 0 var(--space-1);
		font-weight: 700;
	}
	.row-star.is-starred :global(.key) {
		background: var(--next-gold);
		color: var(--text-strong);
		border-color: var(--border-strong);
	}
	.col-name,
	.col-contact,
	.col-step,
	.col-facts {
		min-width: 0;
		grid-column: 1;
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
		gap: var(--space-1) var(--space-3);
		font-size: var(--fs-body);
		color: var(--text);
	}
	.contact-email,
	.contact-phone,
	.contact-quad {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.contact-email.missing,
	.contact-phone.missing {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--space-2);
		position: relative;
	}
	.missing-words {
		color: var(--text-muted);
	}
	details.row-add {
		display: contents;
	}
	details.row-add > summary {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		padding: 0;
		border: 0;
		border-radius: 0;
		background: none;
		background-image: none;
		box-shadow: none;
		font-size: var(--fs-label);
		font-weight: 700;
		list-style: none;
	}
	details.row-add > summary::-webkit-details-marker {
		display: none;
	}
	details.row-add > summary::after {
		content: none;
	}
	.row-add-box {
		flex: 1 1 100%;
		padding: var(--space-3);
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.row-add-label {
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--text-strong);
	}
	.row-add-box input {
		width: 100%;
	}
	.contact-quad.empty {
		display: none;
	}

	/* Tablet: 4 columns, facts fold cleanly to the second line */
	@media (min-width: 700px) {
		.person-row {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr) 8rem;
			align-items: baseline;
		}
		.col-name {
			grid-column: 1;
		}
		.col-contact {
			grid-column: 2;
			flex-direction: column;
			gap: var(--space-1);
		}
		.col-step {
			grid-column: 3;
		}
		.col-facts {
			grid-column: 1 / -1;
		}
	}

	/* Medium desktop: facts join the same row */
	@media (min-width: 1000px) {
		.person-row {
			grid-template-columns: minmax(0, 1.05fr) minmax(0, 1.25fr) 8rem minmax(0, 1.6fr);
			align-items: center;
		}
		.col-facts {
			grid-column: 4;
		}
	}

	/* Wide desktop: every person is one single line with separate columns */
	@media (min-width: 1280px) {
		.person-row {
			grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.1fr) minmax(0, 8.5rem) 2rem 8rem minmax(0, 2.45fr);
			align-items: center;
		}
		.col-contact {
			display: contents;
		}
		.contact-email {
			grid-column: 2;
		}
		.contact-phone {
			grid-column: 3;
		}
		.contact-quad {
			grid-column: 4;
		}
		.contact-quad.empty {
			display: block;
		}
		.col-step {
			grid-column: 5;
		}
		.col-facts {
			grid-column: 6;
		}
		.row-add-box {
			position: absolute;
			top: 100%;
			left: 0;
			z-index: 10;
			min-width: 18rem;
			border-width: 2px;
			border-color: var(--text-strong);
		}
	}
</style>
