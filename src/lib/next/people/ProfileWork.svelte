<script lang="ts">
	import { browser } from '$app/env';
	import type { Part, Profile } from '../types';
	import { answers, closeSettle, settle } from '../settle';
	import { addDays } from '../../schedule/dates';
	import SaveForm from '../SaveForm.svelte';
	import BookPanel from '../forms/BookPanel.svelte';
	import TaskRow from '../today/TaskRow.svelte';
	import PartForm from './PartForm.svelte';
	import type { ProfileEdit } from './edit';

	let {
		profile,
		edit = null,
		today = ''
	}: {
		profile: Profile;
		edit?: ProfileEdit | null;
		today?: string;
	} = $props();

	const possessive = (name: string) => (/s$/i.test(name) ? `${name}’` : `${name}’s`);
	const tomorrow = $derived(today ? addDays(today, 1) : '');
	const followUpHow = $derived(
		edit?.followUp?.how ?? (!profile.who.phone && profile.who.email ? 'email' : 'call')
	);
	const followUpDue = $derived(edit?.followUp?.due ?? tomorrow);
	const hasFollowUp = $derived(
		Boolean(
			edit
				? edit.followUp
				: profile.parts
						.find((p) => p.id === 'follow_up')
						?.lines.some((l) => /^(Call|Email|Text)\s+(due|on)$/i.test(l.label))
		)
	);
	const upcomingShifts = $derived(edit?.upcoming ?? []);
	const bookHref = $derived(`/next/people/${encodeURIComponent(profile.who.key)}/book`);

	let shiftOpen = $state(false);

	function partOpens(part: Part): boolean {
		if (part.id === 'shift' || part.id === 'follow_up') return true;
		if (part.id === 'emails') return Boolean(profile.who.email) || part.lines.length > 0;
		return part.lines.length > 0 || Boolean(part.form);
	}

	function closeDetails(e: MouseEvent) {
		const el = (e.currentTarget as HTMLElement | null)?.closest('details');
		closeSettle(el);
	}
</script>

<div class="work-col">
	<section class="next-section">
		<h2>What’s Next</h2>

		{#if profile.next.length > 0}
			<ul class="next-list">
				{#each profile.next as task (task.id)}
					<li><TaskRow {task} inProfile /></li>
				{/each}
			</ul>
		{:else}
			<div class="waiting-panel">
				<p>{profile.waiting ?? 'Nothing for you to do right now.'}</p>
			</div>
		{/if}
	</section>

	<section class="parts" aria-label="Profile Details">
		{#each profile.parts as part (part.id)}
			{#if partOpens(part)}
				<details
					class="part"
					id={part.id === 'follow_up' ? 'part-follow_up' : undefined}
					use:settle
					ontoggle={(e) => {
						if (part.id === 'shift') shiftOpen = e.currentTarget.open;
					}}
				>
					<summary class="part-head">
						<span class="part-title">{part.title}</span>
						<span class="part-summary">{part.summary}</span>
						<span class="part-arrow" aria-hidden="true"></span>
					</summary>
					<div class="part-body">
						{#if part.id === 'shift'}
							{#if upcomingShifts.length > 0}
								<ul class="shift-list">
									{#each upcomingShifts as sh (sh.booking)}
										<li class="shift-item">
											<div class="shift-info">
												<span class="shift-when">{sh.when}</span>
												<span class="shift-place">{sh.place}</span>
											</div>
											<details class="ask-box" use:answers>
												<summary class="key next-key">Cancel the Shift</summary>
												<div class="ask-body">
													<p>
														Cancel {possessive(profile.who.name)} shift on {sh.when}, at {sh.place}? The spot opens again. No email goes out, so tell {profile.who.name} yourself.{sh.runner
															? ` ${sh.runner} was going to deliver the blank sheets, so tell ${sh.runner} too.`
															: ''}
													</p>
													<div class="ask-actions">
														<SaveForm
															save="cancelBooking"
															fields={{ booking: sh.booking }}
															label="Cancel the Shift"
															primary
														/>
														<button type="button" class="key next-key" onclick={closeDetails}>
															Keep the Shift
														</button>
													</div>
												</div>
											</details>
										</li>
									{/each}
								</ul>
							{/if}

							{#if browser && shiftOpen}
								<div class="shift-book-wrap">
									<BookPanel personKey={profile.who.key} personName={profile.who.name} />
								</div>
							{:else if !browser}
								<div class="shift-book-fallback">
									<a class="key next-primary" href={bookHref}>Book a Shift for {profile.who.name}</a>
								</div>
							{/if}
						{:else if part.id === 'emails'}
							{#if part.lines.length > 0}
								<dl class="part-lines">
									{#each part.lines as line, i (i)}
										<div class="part-line">
											<dt>{line.label}</dt>
											<dd class:open={line.open}>
												{#if line.href}
													<a href={line.href}>{line.value}</a>
												{:else}
													{line.value}
												{/if}
											</dd>
										</div>
									{/each}
								</dl>
							{:else}
								<p class="part-note">
									No emails have been sent to {profile.who.email} yet. The spreadsheet’s script sends Welcome, You’re booked, Day-before reminder, and After-shift report emails when switched on.
								</p>
							{/if}
						{:else if part.id === 'steps' && part.lines.length > 0}
							<ol class="timeline">
								{#each part.lines as line, i (i)}
									<li class="timeline-step" class:is-now={line.open}>
										<span class="timeline-state">{line.value}</span>
										<span class="timeline-label">{line.label}</span>
									</li>
								{/each}
							</ol>
						{:else if part.lines.length > 0}
							<dl class="part-lines">
								{#each part.lines as line, i (i)}
									<div class="part-line">
										<dt>{line.label}</dt>
										<dd class:open={line.open}>
											{#if line.href}
												<a href={line.href}>{line.value}</a>
											{:else}
												{line.value}
											{/if}
										</dd>
									</div>
								{/each}
							</dl>
						{/if}

						{#if part.form && (part.id === 'blank' || part.id === 'report' || part.id === 'completed')}
							<div class="part-form-wrap">
								<PartForm form={part.form} {profile} {part} />
							</div>
						{/if}

						{#if part.id === 'follow_up'}
							<div class="followup-controls">
								{#if profile.step === 'resting'}
									<div class="resting-actions">
										<SaveForm
											save="interested"
											fields={{ person: profile.who.key }}
											label="Interested Again"
											primary
										/>
										{#if edit?.awayUntil}
											<SaveForm
												save="away"
												fields={{ person: profile.who.key, until: '' }}
												label="Clear the Away Date"
											/>
										{/if}
									</div>
								{/if}

								<div class="part-card">
									<SaveForm
										save="followUp"
										fields={{ person: profile.who.key }}
										label="Save the Follow-Up Date"
										primary={profile.step !== 'resting'}
									>
										<fieldset class="how-set">
											<legend class="field-label">How to contact {profile.who.name}</legend>
											<div class="how-row">
												<label class="how-choice">
													<input
														type="radio"
														name="how"
														value="call"
														checked={followUpHow === 'call'}
													/>
													<span>Call</span>
												</label>
												<label class="how-choice">
													<input
														type="radio"
														name="how"
														value="email"
														checked={followUpHow === 'email'}
													/>
													<span>Email</span>
												</label>
												<label class="how-choice">
													<input
														type="radio"
														name="how"
														value="text"
														checked={followUpHow === 'text'}
													/>
													<span>Text</span>
												</label>
											</div>
										</fieldset>

										<div class="fu-fields">
											<div class="fu-field">
												<label class="field-label" for="fu-due">Follow-up date</label>
												<input
													id="fu-due"
													type="date"
													name="due"
													value={followUpDue}
													required
												/>
											</div>
											<div class="fu-field fu-note">
												<label class="field-label" for="fu-text">Note</label>
												<input
													id="fu-text"
													type="text"
													name="text"
													value={edit?.followUp?.text ?? ''}
													autocomplete="off"
												/>
											</div>
										</div>
									</SaveForm>

									{#if hasFollowUp}
										<div class="clear-wrap">
											<SaveForm
												save="clearFollowUp"
												fields={{ person: profile.who.key }}
												label="Clear the Follow-Up Date"
											/>
										</div>
									{/if}
								</div>

								<div class="status-actions">
									<details class="ask-box" use:settle>
										<summary class="key next-key">Temporarily Unavailable</summary>
										<div class="ask-body">
											<SaveForm
												save="away"
												fields={{ person: profile.who.key }}
												label="Save Away Date"
												primary
											>
												<label class="field-label" for="away-until">
													When is {profile.who.name} back?
												</label>
												<input
													id="away-until"
													type="date"
													name="until"
													min={tomorrow || undefined}
													value={edit?.awayUntil ?? tomorrow}
													required
												/>
											</SaveForm>
										</div>
									</details>
								</div>
							</div>
						{/if}
					</div>
				</details>
			{:else}
				<div class="part part-plain">
					<span class="part-title">{part.title}</span>
					<span class="part-summary">{part.summary}</span>
				</div>
			{/if}
		{/each}
	</section>
</div>

<style>
	.work-col {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		min-width: 0;
		container: tasks / inline-size;
	}
	.next-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.next-list {
		border-top: 1px solid var(--next-row);
	}
	.next-list > li {
		border-bottom: 1px solid var(--next-row);
	}
	.waiting-panel {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
	}

	/* The eight parts */
	.parts {
		border-top: 1px solid var(--next-row);
	}
	.part {
		border-bottom: 1px solid var(--next-row);
	}
	details.part > summary.part-head {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: var(--space-1) var(--space-4);
		align-items: center;
		width: 100%;
		min-height: var(--control-h);
		padding: var(--space-3) var(--space-2) var(--space-3) var(--space-1);
		list-style: none;
		border: 0;
		border-radius: 0;
		background: none;
		background-image: none;
		box-shadow: none;
		color: var(--text);
		font-weight: 400;
	}
	.part-plain {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-1) var(--space-4);
		align-items: baseline;
		width: 100%;
		min-height: var(--control-h);
		padding: var(--space-3) var(--space-2) var(--space-3) var(--space-1);
	}
	details.part > summary.part-head::-webkit-details-marker {
		display: none;
	}
	details.part > summary.part-head::after {
		content: none;
	}
	details.part > summary.part-head:hover {
		background: var(--surface);
		background-image: none;
		box-shadow: none;
		text-decoration: none;
	}
	details.part[open] > summary.part-head {
		background: none;
		background-image: none;
		box-shadow: none;
	}
	details.part > summary.part-head .part-title {
		grid-column: 1;
		font-size: var(--fs-body);
		font-weight: 600;
		color: var(--text-strong);
		text-decoration: underline 1px;
		text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
		text-underline-offset: .22em;
	}
	details.part > summary.part-head:hover .part-title {
		text-decoration-color: currentColor;
	}
	.part-plain .part-title {
		font-size: var(--fs-body);
		font-weight: 400;
		color: var(--text-muted);
	}
	.part-summary {
		grid-column: 1;
		font-size: var(--fs-label);
		color: var(--text-muted);
		overflow-wrap: anywhere;
	}
	details.part[open] > summary.part-head .part-summary {
		color: var(--text);
	}
	.part-arrow {
		grid-column: 2;
		grid-row: 1 / span 2;
		justify-self: end;
		align-self: center;
		display: inline-block;
		width: 0;
		height: 0;
		border-left: 5px solid transparent;
		border-right: 5px solid transparent;
		border-top: 6px solid currentColor;
	}
	details.part[open]:not([data-shutting='yes']) > summary.part-head .part-arrow {
		transform: rotate(180deg);
	}
	.part-body {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: 0 var(--space-1) var(--space-4);
	}
	.part-body:has(:global(.saved)) > .part-lines {
		display: none;
	}
	.part-note {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.part-lines,
	.part-card,
	.shift-book-wrap {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-3);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
	}
	.part-line {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--space-3);
	}
	.part-line dt {
		font-size: var(--fs-label);
		color: var(--text-muted);
		min-width: 9rem;
	}
	.part-line dd {
		font-size: var(--fs-body);
		color: var(--text);
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.part-line dd.open {
		font-weight: 600;
	}
	.timeline {
		border-top: 1px solid var(--next-row);
	}
	.timeline-step {
		display: grid;
		grid-template-columns: 3.75rem minmax(0, 1fr);
		gap: var(--space-1) var(--space-3);
		align-items: baseline;
		padding: var(--space-2) var(--space-1);
		border-bottom: 1px solid var(--next-row);
	}
	.timeline-step.is-now {
		margin: var(--space-2) 0;
		padding: var(--space-3);
		background: var(--surface);
		border: 1px solid var(--next-action);
		border-radius: var(--radius-key);
	}
	.timeline-state {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.timeline-step.is-now .timeline-state {
		color: var(--text-strong);
	}
	.timeline-label {
		font-weight: 600;
		color: var(--text);
	}
	.timeline-step.is-now .timeline-label {
		font-size: var(--fs-h2);
		color: var(--text-strong);
	}
	.shift-list {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.shift-item {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
	}
	.shift-info {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-3);
	}
	.shift-when {
		font-weight: 600;
		color: var(--text-strong);
	}
	.shift-place {
		color: var(--text);
	}
	.shift-book-fallback {
		display: flex;
		align-items: flex-start;
	}
	.followup-controls {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.resting-actions,
	.status-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-2);
	}
	.field-label {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-strong);
	}
	.how-set {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.how-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.how-choice {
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
	.how-choice:has(input:checked) {
		background: var(--next-sand);
		border-color: var(--text-strong);
		color: var(--text-strong);
	}
	.how-choice input {
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
	}
	.how-choice:has(input:focus-visible) {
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
	.clear-wrap {
		padding-top: var(--space-2);
		border-top: 1px solid var(--next-row);
	}
	details.ask-box {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
		max-width: 100%;
	}
	details.ask-box > summary {
		list-style: none;
		width: max-content;
		max-width: 100%;
		background-image: none;
		box-shadow: none;
	}
	details.ask-box > summary::-webkit-details-marker {
		display: none;
	}
	details.ask-box > summary::after {
		content: none;
	}
	.ask-body {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-3);
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		max-width: 36rem;
	}
	.ask-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}

	@media (min-width: 600px) {
		details.part > summary.part-head {
			grid-template-columns: minmax(9.5rem, 11.5rem) minmax(0, 1fr) auto;
			align-items: baseline;
		}
		details.part > summary.part-head .part-title {
			grid-column: 1;
		}
		details.part > summary.part-head .part-summary {
			grid-column: 2;
		}
		details.part > summary.part-head .part-arrow {
			grid-column: 3;
			grid-row: 1;
			align-self: center;
		}
		.part-plain {
			grid-template-columns: minmax(9.5rem, 11.5rem) minmax(0, 1fr);
		}
		.part-plain .part-summary {
			grid-column: 2;
		}
	}
</style>
