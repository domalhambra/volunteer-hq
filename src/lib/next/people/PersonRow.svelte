<script lang="ts">
	import { tick } from 'svelte';
	import type { Fact, PersonRow } from '../types';
	import { settle } from '../settle';
	import { settlePanel } from '../motion';
	import SaveForm from '../SaveForm.svelte';
	import StepTrack from '../StepTrack.svelte';
	import { sortFacts } from './filter';

	let { row }: { row: PersonRow } = $props();
	const orderedFacts = $derived(sortFacts(row.facts));
	const safeId = $derived(row.who.key.replace(/[^a-zA-Z0-9_-]/g, '_'));

	const FOLLOW_UP_RE = /^(Call|Email|Text)\s+(due|on)$/i;
	const isFollowUpFact = (f: Fact) => FOLLOW_UP_RE.test(f.label);

	let fuOpen = $state(false);
	let fuTriggerEl = $state<HTMLAnchorElement | null>(null);
	let fuPanelEl = $state<HTMLDivElement | null>(null);
	let stopSettle: (() => void) | null = null;

	const defaultHow = $derived.by<'call' | 'email' | 'text'>(() => {
		if (row.followUp?.how) return row.followUp.how;
		const f = orderedFacts.find(isFollowUpFact);
		if (f && /^email/i.test(f.label)) return 'email';
		if (f && /^text/i.test(f.label)) return 'text';
		return !row.who.phone && row.who.email ? 'email' : 'call';
	});

	async function toggleFollowUp(e: MouseEvent) {
		e.preventDefault();
		if (fuOpen) {
			closeFollowUp(true);
			return;
		}
		fuOpen = true;
		await tick();
		stopSettle?.();
		stopSettle = fuPanelEl ? settlePanel(fuPanelEl, fuTriggerEl) : null;
		fuPanelEl?.querySelector<HTMLInputElement>('input[type="date"]')?.focus({ preventScroll: true });
	}

	async function closeFollowUp(restoreFocus = true) {
		stopSettle?.();
		stopSettle = null;
		fuOpen = false;
		if (restoreFocus) {
			await tick();
			fuTriggerEl?.focus({ preventScroll: true });
		}
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (fuOpen && e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			closeFollowUp(true);
		}
	}
</script>

<svelte:window onkeydown={handleKeyDown} />

<li class="person-row" class:has-fu-open={fuOpen}>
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
			<dl class="row-facts">
				{#each orderedFacts as f, i (i)}
					<div class="row-fact">
						<dt>{f.label}</dt>
						<dd class:open={f.open}>
							{#if isFollowUpFact(f)}
								<a
									class="fu-trigger next-link"
									href="{row.who.href}#part-follow_up"
									aria-expanded={fuOpen ? 'true' : 'false'}
									bind:this={fuTriggerEl}
									onclick={toggleFollowUp}
								>
									<span>{f.value}</span><span class="fu-arrow" aria-hidden="true"></span>
								</a>
							{:else if f.href}
								<a href={f.href}>{f.value}</a>
							{:else}
								{f.value}
							{/if}
						</dd>
					</div>
				{/each}
			</dl>
		{/if}
	</div>

	{#if fuOpen}
		<div class="row-fu-panel" bind:this={fuPanelEl}>
			<div class="row-fu-head">
				<p class="row-fu-title">Follow-Up With {row.who.name}</p>
				<button type="button" class="key next-key" onclick={() => closeFollowUp(true)}>Close</button>
			</div>
			<SaveForm save="followUp" fields={{ person: row.who.key }} label="Save the Follow-Up Date" primary>
				<fieldset class="fu-how-set">
					<legend class="row-add-label">How to contact {row.who.name}</legend>
					<div class="fu-how-row">
						<label class="fu-how-choice">
							<input type="radio" name="how" value="call" checked={defaultHow === 'call'} />
							<span>Call</span>
						</label>
						<label class="fu-how-choice">
							<input type="radio" name="how" value="email" checked={defaultHow === 'email'} />
							<span>Email</span>
						</label>
						<label class="fu-how-choice">
							<input type="radio" name="how" value="text" checked={defaultHow === 'text'} />
							<span>Text</span>
						</label>
					</div>
				</fieldset>

				<div class="fu-fields">
					<div class="fu-field">
						<label class="row-add-label" for="row-fu-due-{safeId}">Follow-up date</label>
						<input
							id="row-fu-due-{safeId}"
							type="date"
							name="due"
							value={row.followUp?.due ?? ''}
							required
						/>
					</div>
					<div class="fu-field fu-note">
						<label class="row-add-label" for="row-fu-text-{safeId}">Note</label>
						<input
							id="row-fu-text-{safeId}"
							type="text"
							name="text"
							value={row.followUp?.text ?? ''}
							autocomplete="off"
						/>
					</div>
				</div>
			</SaveForm>
			<div class="row-fu-clear">
				<SaveForm save="clearFollowUp" fields={{ person: row.who.key }} label="Clear the Follow-Up Date" />
			</div>
		</div>
	{/if}
</li>

<style>
	.person-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-1) var(--space-3);
		align-items: start;
		padding: var(--space-2) var(--space-1);
		border-bottom: 1px solid var(--next-row);
	}
	@media (hover: hover) {
		.person-row:hover {
			background: var(--surface);
		}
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
	/* Light star box matching the mockup: thin quiet border on the page's surface, gold when on */
	.row-star :global(.key) {
		min-width: var(--control-min);
		min-height: var(--control-min);
		padding: 0 var(--space-1);
		background: var(--surface);
		border: 1px solid var(--next-row);
		color: var(--text);
		font-weight: 400;
	}
	.row-star :global(.key:hover) {
		border-color: var(--border);
		background: var(--surface-raised);
	}
	.row-star.is-starred :global(.key) {
		background: var(--next-gold);
		color: var(--next-on-gold);
		border-color: var(--border-strong);
		font-weight: 600;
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
		font-weight: 600;
		color: var(--text-strong);
	}
	.person-link:hover {
		color: var(--next-action);
	}
	.col-contact {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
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
		font-weight: 600;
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
		font-weight: 600;
		color: var(--text-strong);
	}
	.row-add-box input {
		width: 100%;
	}
	.contact-quad.empty {
		display: none;
	}

	/* Facts wrap as pairs: a label never stands on a line without its value beginning beside it */
	.row-facts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		font-size: var(--fs-label);
	}
	.row-fact {
		display: block;
		max-width: 100%;
	}
	.row-fact dt,
	.row-fact dd {
		display: inline;
	}
	.row-fact dt {
		color: var(--text-muted);
		margin-inline-end: var(--space-2);
	}
	.row-fact dd.open {
		font-weight: 600;
	}
	.fu-trigger {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		font-weight: inherit;
	}
	.fu-arrow {
		display: inline-block;
		flex: none;
		border: 4px solid transparent;
		border-top: 5px solid currentColor;
		border-bottom: 0;
	}
	.fu-trigger[aria-expanded='true'] .fu-arrow {
		transform: rotate(180deg);
	}

	/* Inline follow-up editor directly under the row */
	.row-fu-panel {
		grid-column: 1 / -1;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		margin: var(--space-2) 0 var(--space-1);
		padding: var(--space-4);
		background: var(--surface);
		border: 2px solid var(--text-strong);
		border-radius: var(--radius);
	}
	.row-fu-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--space-4);
	}
	.row-fu-title {
		font-weight: 600;
		color: var(--text-strong);
	}
	.fu-how-set {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.fu-how-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.fu-how-choice {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		font-weight: 600;
		color: var(--text);
	}
	.fu-how-choice:has(input:checked) {
		background: var(--next-sand);
		border-color: var(--text-strong);
		color: var(--text-strong);
	}
	.fu-how-choice input {
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
	}
	.fu-how-choice:has(input:focus-visible) {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.fu-fields {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		width: 100%;
	}
	.fu-field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.fu-note {
		flex: 1 1 14rem;
		min-width: 0;
	}
	.fu-note input {
		width: 100%;
	}
	.row-fu-clear {
		padding-top: var(--space-2);
		border-top: 1px solid var(--next-row);
	}

	/* Tablet: 3 columns, facts fold cleanly to the second line */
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
