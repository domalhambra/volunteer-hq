<script lang="ts">
	import type { Saved } from '../saves';
	import type { Part, Profile } from '../types';
	import { answers, closeSettle, settle } from '../settle';
	import { addDays } from '../../schedule/dates';
	import Facts from '../Facts.svelte';
	import Later from '../Later.svelte';
	import SaveForm from '../SaveForm.svelte';
	import PartForm from './PartForm.svelte';
	import type { ProfileEdit } from './edit';
	import TaskFormView from '../forms/TaskFormView.svelte';
	import { collapseLine } from '../forms/motion';
	import { sortFacts } from './filter';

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
	const isUninterested = $derived(
		edit
			? edit.uninterested
			: profile.step === 'resting' &&
				(profile.parts
					.find((p) => p.id === 'follow_up')
					?.lines.some((l) => /uninterested/i.test(l.value)) ??
					true)
	);
	const upcomingShifts = $derived(edit?.upcoming ?? []);

	function partOpens(part: Part): boolean {
		return part.id === 'follow_up' || part.lines.length > 0 || Boolean(part.form);
	}

	function closeDetails(e: MouseEvent) {
		const el = (e.currentTarget as HTMLElement | null)?.closest('details');
		closeSettle(el);
	}

	let finishedIds = $state<Record<string, boolean>>({});

	function markSaved(taskId: string, done: Saved) {
		if (done.ok) finishedIds = { ...finishedIds, [taskId]: true };
	}
</script>

<div class="work-col">
	<section class="next-section">
		<h2>What’s Next</h2>

		{#if profile.next.length > 0}
			<ul class="next-tasks">
				{#each profile.next as task (task.id)}
					<li class="task-panel" out:collapseLine|global={{ active: Boolean(finishedIds[task.id]) }}>
						<div class="task-head">
							<h3 class="task-title">{task.title}</h3>
							{#if task.sub}
								<p class="task-sub">{task.sub}</p>
							{/if}
						</div>

						{#if task.facts.length > 0}
							<Facts facts={sortFacts(task.facts)} />
						{/if}

						{#if task.handOff}
							<p
								class="task-handoff"
								class:needs-check={task.handOff.state === 'unconfirmed' || task.handOff.state === 'nobody'}
							>
								{task.handOff.words}
							</p>
						{/if}

						{#if task.note}
							<div class="task-note">
								<p class="task-note-from">{task.note.from}</p>
								<p class="task-note-text">{task.note.text}</p>
							</div>
						{/if}

						<div class="task-action">
							{#if task.form}
								<TaskFormView {task} onsaved={(done) => markSaved(task.id, done)} />
							{:else}
								<Later label={task.action} finishes={task.finishes} primary={task.finishes} />
							{/if}
						</div>
					</li>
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
				<details class="part" use:settle>
					<summary class="part-head">
						<span class="part-title">{part.title}</span>
						<span class="part-summary">
							<span>{part.summary}</span><span class="part-arrow" aria-hidden="true"></span>
						</span>
					</summary>
					<div class="part-body">
						{#if part.id === 'shift' && upcomingShifts.length > 0}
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
								<PartForm form={part.form} />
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

									{#if !isUninterested}
										<details class="ask-box" use:answers>
											<summary class="key next-key">Currently Uninterested</summary>
											<div class="ask-body">
												<p>
													Mark {profile.who.name} as currently uninterested? Follow-up calls and reminders stop, and {profile.who.name} leaves Today’s Checklist until {profile.who.name} is interested again. No email goes out.
												</p>
												<div class="ask-actions">
													<SaveForm
														save="uninterested"
														fields={{ person: profile.who.key }}
														label="Mark {profile.who.name} Currently Uninterested"
														primary
													/>
													<button type="button" class="key next-key" onclick={closeDetails}>
														Keep {profile.who.name} Active
													</button>
												</div>
											</div>
										</details>
									{/if}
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
	}
	.next-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.next-tasks {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.task-panel,
	.waiting-panel {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
	}
	.task-panel {
		border-color: var(--border);
	}
	.task-head {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.task-title {
		font-size: var(--fs-h2);
		line-height: var(--lh-tight);
		color: var(--text-strong);
	}
	.task-sub {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.task-handoff {
		padding-left: var(--space-3);
		border-left: 3px solid var(--next-action);
		color: var(--text);
	}
	.task-handoff.needs-check {
		border-left-color: var(--limonite-fill);
		font-weight: 700;
	}
	.task-note {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-2) var(--space-3);
		background: var(--surface-raised);
		border: 1px solid var(--next-row);
		border-radius: var(--radius-key);
	}
	.task-note-from {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.task-note-text {
		font-size: var(--fs-body);
		color: var(--text);
	}
	.task-action {
		display: flex;
		align-items: flex-start;
		width: 100%;
	}
	.task-panel:has(:global(.saved)) > :not(.task-action) {
		display: none;
	}

	/* The eight parts */
	.parts {
		border-top: 1px solid var(--next-row);
	}
	.part {
		border-bottom: 1px solid var(--next-row);
	}
	details.part > summary.part-head,
	.part-plain {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-1) var(--space-4);
		align-items: baseline;
		width: 100%;
		min-height: var(--control-h);
		padding: var(--space-3) var(--space-1);
	}
	details.part > summary.part-head {
		list-style: none;
		border: 0;
		border-radius: 0;
		background: none;
		background-image: none;
		box-shadow: none;
		color: var(--text);
		font-weight: 400;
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
		font-size: var(--fs-body);
		font-weight: 700;
		color: var(--text-strong);
		text-decoration: underline 1px;
		text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
		text-underline-offset: 5px;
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
		font-size: var(--fs-body);
		color: var(--text-muted);
		overflow-wrap: anywhere;
	}
	details.part[open] > summary.part-head .part-summary {
		color: var(--text);
	}
	.part-arrow {
		display: inline-block;
		vertical-align: middle;
		margin-left: var(--space-2);
		width: 0;
		height: 0;
		border-left: 5px solid transparent;
		border-right: 5px solid transparent;
		border-top: 6px solid currentColor;
	}
	details.part[open] > summary.part-head .part-arrow {
		transform: rotate(180deg);
	}
	.part-body {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: 0 var(--space-1) var(--space-4);
	}
	.part-lines,
	.part-card {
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
		font-weight: 700;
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
		font-weight: 700;
		color: var(--text-strong);
	}
	.shift-place {
		color: var(--text);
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
		font-weight: 700;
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
		font-weight: 700;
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
		details.part > summary.part-head,
		.part-plain {
			grid-template-columns: minmax(8.5rem, 10.5rem) minmax(0, 1fr);
		}
	}
</style>
