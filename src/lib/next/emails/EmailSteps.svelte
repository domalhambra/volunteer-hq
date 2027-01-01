<script lang="ts">
	/**
	 * Vertical step rail showing each email the spreadsheet can send at the step
	 * where the email belongs. Mirrors the mockup's `ui-emailsteps.js` and
	 * `emailsteps.css` using `/next` tokens and `<details use:settle>` so every
	 * card opens smoothly with the shared spring and works without JavaScript.
	 */
	import { settle } from '../settle';
	import Figure from '../motion/Figure.svelte';
	import type { EmailStepBox, EmailSummary } from './types';

	let {
		boxes,
		isPiece = false
	}: {
		boxes: readonly EmailStepBox[];
		/** True on a single email's page, showing only the piece of the rail around that email. */
		isPiece?: boolean;
	} = $props();

	function historyHrefFor(email: EmailSummary): string {
		const filterKey = email.key === 'booked-scheduled' ? 'booked' : email.key;
		return `/next/emails/history?email=${encodeURIComponent(filterKey)}`;
	}
</script>

{#snippet envelope()}
	<svg
		class="role-email-mark"
		width="20"
		height="16"
		viewBox="0 0 20 16"
		fill="none"
		aria-hidden="true"
	>
		<path
			d="M1.5 1.5H18.5V14.5H1.5ZM1.5 2.5L10 9L18.5 2.5"
			stroke="currentColor"
			stroke-width="1.75"
			stroke-linejoin="round"
		/>
	</svg>
{/snippet}

{#snippet emailCard(email: EmailSummary)}
	{#if isPiece}
		<div class="es-mine">
			<div class="es-this role-email">
				{@render envelope()}
				<strong class="role-email-name">{email.name}</strong>
				<span class="email-tag" class:is-auto={email.mode === 'send'} class:is-off={email.mode === 'off'}>
					{email.modeLabel}
				</span>
			</div>
			<div class="role-fact">
				<p class="role-label">Who Gets the Email</p>
				<p>{email.whoGetsIt}</p>
			</div>
		</div>
	{:else}
		<details class="email-card" data-email-card={email.key} use:settle>
			<summary class="email-card-row">
				<span class="email-card-head">
					<span class="pipe-caret" aria-hidden="true"></span>
					{@render envelope()}
					<span class="role-email-name">{email.name}</span>
					<span class="email-tag" class:is-auto={email.mode === 'send'} class:is-off={email.mode === 'off'}>
						{email.modeLabel}
					</span>
				</span>
				<a
					class="key next-key email-card-edit"
					href="/next/emails/{encodeURIComponent(email.key)}"
					aria-label="Edit the Email “{email.name}”"
				>
					Edit the Email
				</a>
			</summary>

			<div class="email-card-body">
				<div class="email-parts">
					<div class="role-fact">
						<p class="role-label">Subject</p>
						<p class="email-subj-preview">{email.subjectPreview}</p>
					</div>
					<div class="role-fact">
						<p class="role-label">Who Gets the Email</p>
						<p>{email.whoGetsIt}</p>
					</div>
					<div class="role-fact">
						<p class="role-label">What the Email Says</p>
						<p>{email.about}</p>
					</div>
					<div class="role-fact">
						<p class="role-label">Spreadsheet Switch</p>
						<p>{email.modeNote}</p>
					</div>
					{#if email.spreadsheetDetail}
						<div class="role-fact">
							<p class="role-label">In the Spreadsheet</p>
							<p>{email.spreadsheetDetail}</p>
						</div>
					{/if}
				</div>

				{#if email.checkNote}
					<p class="email-check-note" class:is-red={email.check.tone === 'red'}>
						{email.checkNote}
					</p>
				{/if}

				<div class="email-card-foot">
					<a class="key next-key" href="/next/emails/{encodeURIComponent(email.key)}">Edit the Email</a>
					{#if email.sentCount > 0}
						<a class="next-link" href={historyHrefFor(email)}>
							See {email.sentCount} Sent {email.sentCount === 1 ? 'Email' : 'Emails'}
						</a>
					{:else}
						<span class="role-count">No emails sent yet</span>
					{/if}
				</div>
			</div>
		</details>
	{/if}
{/snippet}

{#snippet mailRow(email: EmailSummary)}
	<div class="es-row es-mail">
		<div class="es-when role-when">
			<p class="role-label">Sent When</p>
			<p class="es-trigger"><span>{email.sentWhen}</span></p>
			{#if email.notSentWhen}
				<div class="role-fact">
					<p class="role-label">Not Sent When</p>
					<p>{email.notSentWhen}</p>
				</div>
			{/if}
		</div>
		<div class="es-card">
			{@render emailCard(email)}
		</div>
	</div>
{/snippet}

<div class="es-line" class:is-piece={isPiece}>
	{#each boxes as box, bi (bi)}
		<div class="es-box">
			{#each box.steps as step (step.id)}
				<div class="es-row es-step">
					{#if isPiece}
						<p class="role-step">
							<span class="role-step-num" aria-hidden="true">{step.n}</span>
							<span><span class="sr">Step {step.n}: </span>{step.heading}</span>
						</p>
					{:else}
						<h3 class="role-step">
							<span class="role-step-num" aria-hidden="true">{step.n}</span>
							<span><span class="sr">Step {step.n}: </span>{step.heading}</span>
						</h3>
						<div class="es-what">
							{#if step.count === 0}
								<span class="role-count">Nobody</span>
							{:else}
								<a class="role-count role-count-link" href="/next/pipeline?open={step.id}#pipe-step-{step.id}">
									<strong><Figure value={step.count} /></strong>
									{step.count === 1 ? 'volunteer' : 'volunteers'}
								</a>
							{/if}
							<p class="role-does">{step.does}</p>
						</div>
					{/if}
				</div>
			{/each}

			{#each box.inside as email (email.key)}
				{@render mailRow(email)}
			{/each}
		</div>

		{#if box.after.length > 0}
			<div class="es-way">
				{#each box.after as email (email.key)}
					{@render mailRow(email)}
				{/each}
			</div>
		{/if}
	{/each}
</div>

<style>
	.es-line {
		--rail: calc(var(--space-6) + var(--space-4));
		--mid: calc(var(--space-4) + var(--space-2));
		--num: calc(var(--space-6) + var(--space-1));
		margin-top: var(--space-2);
		font-variant-numeric: tabular-nums;
	}
	.es-box,
	.es-way {
		--ground: var(--section-100);
		border: 1px solid transparent;
	}
	.es-box {
		--ground: var(--section-150);
		position: relative;
		background: var(--ground);
		border-color: var(--next-row);
		border-radius: var(--radius);
	}
	.es-line > * + .es-box {
		margin-top: var(--space-4);
	}
	.es-line > * + .es-box::before {
		content: '';
		position: absolute;
		left: var(--mid);
		top: calc(-1 * var(--space-4) - 2px);
		width: 2px;
		height: calc(var(--space-4) - 2px);
		background: var(--border);
	}
	.es-line > * + .es-box::after {
		content: '';
		position: absolute;
		left: calc(var(--mid) - 5px);
		top: calc(-1 * var(--space-2) - 2px);
		border: 6px solid transparent;
		border-top: 9px solid var(--border);
		border-bottom: 0;
	}

	.es-row {
		position: relative;
		display: grid;
		padding-inline-start: var(--rail);
		padding-inline-end: var(--space-3);
	}
	.es-row::before {
		content: '';
		position: absolute;
		left: var(--mid);
		top: -1px;
		bottom: -1px;
		width: 2px;
		background: var(--border);
	}
	.es-line > :first-child > .es-row:first-child::before {
		top: calc(var(--space-4) + var(--space-2));
	}
	.es-line > :last-child > .es-row:last-child::before {
		bottom: auto;
		height: calc(var(--space-4) + var(--space-2));
	}

	.es-step {
		align-items: center;
		gap: var(--space-1) var(--space-4);
		min-height: var(--control-h);
		padding-block: var(--space-3);
	}
	.role-step {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
		font-size: var(--fs-h2);
		line-height: 1.3;
		font-weight: 600;
		color: var(--text);
	}
	.role-step-num {
		flex: none;
		position: absolute;
		left: calc(var(--mid) + 1px - var(--num) / 2);
		top: calc(var(--space-4) + var(--space-2) - var(--num) / 2);
		display: grid;
		place-items: center;
		width: var(--num);
		height: var(--num);
		border: 2px solid var(--text);
		border-radius: var(--radius-key);
		background: var(--surface-raised);
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1;
	}
	.es-what {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-4);
	}
	.role-count {
		font-size: var(--fs-label);
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	.es-what .role-count {
		flex: 0 0 11ch;
	}
	.role-count-link {
		color: var(--text);
		white-space: nowrap;
	}
	.role-count strong {
		font-size: var(--fs-body);
		font-weight: 600;
	}
	.role-does {
		margin: 0;
		font-size: var(--fs-body);
		color: var(--text);
	}

	.es-mail {
		gap: var(--space-2) 0;
		padding-block: var(--space-3);
		align-items: start;
	}
	.es-mail::after {
		content: '';
		position: absolute;
		left: var(--mid);
		top: calc(var(--space-4) + var(--space-1));
		width: calc(var(--rail) - var(--mid) - var(--space-2));
		height: 2px;
		background: var(--border);
	}
	.role-label {
		margin: 0;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.role-when {
		font-size: var(--fs-body);
	}
	.role-when .role-fact {
		margin-top: var(--space-2);
	}
	.es-trigger {
		margin: 0;
	}
	.role-fact {
		display: grid;
		align-content: start;
		justify-items: start;
		gap: var(--space-1);
	}
	.role-fact > p {
		margin: 0;
		max-width: 68ch;
	}
	.role-email {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-3);
	}
	.role-email-mark {
		flex: none;
		color: var(--text);
	}
	.role-email-name {
		font-size: var(--fs-h2);
		line-height: 1.3;
		font-weight: 600;
		color: var(--text);
	}
	.email-tag {
		display: inline-block;
		padding: var(--space-1) var(--space-2);
		border: 1px solid var(--text);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1.25;
		white-space: nowrap;
		background: var(--surface-raised);
		color: var(--text);
	}
	.email-tag.is-auto {
		background: var(--text);
		color: var(--surface-raised);
	}
	.email-tag.is-off {
		border-style: dashed;
		color: var(--text-muted);
	}

	.es-mine {
		display: grid;
		justify-items: start;
		gap: var(--space-3);
	}
	.es-this {
		min-height: var(--control-h);
		padding: var(--space-2) var(--space-3);
		background: var(--surface);
		border: 2px solid var(--text);
		border-radius: var(--radius);
	}

	/* Email card */
	.email-card {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.email-card-row {
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
		padding: var(--space-2) var(--space-3);
		border: 0;
		border-radius: var(--radius);
		background: transparent;
		box-shadow: none;
	}
	.email-card-row::-webkit-details-marker {
		display: none;
	}
	.email-card-row::after {
		content: none;
		display: none;
	}
	.email-card-row:hover {
		background: var(--section-150);
	}
	.email-card-head {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		min-height: var(--control-h);
	}
	.pipe-caret {
		flex: none;
		display: inline-block;
		width: 0;
		height: 0;
		border: 5px solid transparent;
		border-top: 6px solid var(--text-muted);
		border-bottom: 0;
		transition: transform 0.16s, border-top-color 0.16s;
	}
	.email-card[open] > .email-card-row .pipe-caret {
		border-top-color: var(--text);
		transform: rotate(180deg);
	}
	.email-card-edit {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		text-decoration: none;
		white-space: nowrap;
	}
	.email-card-body {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-2) var(--space-4) var(--space-4);
		border-top: 1px solid var(--next-row);
	}
	.email-parts {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-3) var(--space-6);
	}
	@media (min-width: 700px) {
		.email-parts {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	.email-subj-preview {
		font-weight: 600;
	}
	.email-check-note {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-key);
		background: var(--limonite-wash);
		color: var(--limonite-ink);
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.email-check-note.is-red {
		background: var(--danger-wash);
		color: var(--danger);
	}
	.email-card-foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3) var(--space-4);
	}
	.email-card-foot .key {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		text-decoration: none;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}

	@media (max-width: 699px) {
		.es-line {
			--rail: calc(var(--space-6) + var(--space-2));
			--mid: var(--space-4);
			--num: calc(var(--space-4) + var(--space-2));
		}
		.es-what .role-count {
			display: none;
		}
		.es-row {
			padding-inline-end: var(--space-2);
		}
		.email-card-body {
			padding-inline: var(--space-3);
		}
	}

	@media (min-width: 900px) {
		.es-step,
		.es-mail {
			grid-template-columns: minmax(0, 0.46fr) minmax(0, 1fr);
			column-gap: 0;
		}
		.is-piece .es-step {
			grid-template-columns: minmax(0, 1fr);
		}
		.es-step {
			padding-block: var(--space-2);
		}
		.es-step .role-step {
			padding-inline-end: var(--space-4);
		}
		.es-step .role-step-num {
			top: calc(50% - var(--num) / 2);
		}
		.es-mail::after {
			display: none;
		}
		.es-when {
			position: relative;
			padding-top: var(--space-1);
		}
		.es-when::before {
			content: '';
			position: absolute;
			left: calc(var(--mid) - var(--rail));
			right: 0;
			top: calc(var(--space-6) + var(--space-1));
			height: 2px;
			background: var(--border);
		}
		.es-trigger {
			position: relative;
			margin-inline: calc(-1 * var(--space-2)) var(--space-4);
		}
		.es-trigger span {
			padding-inline: var(--space-2);
			background: var(--ground);
			box-decoration-break: clone;
			-webkit-box-decoration-break: clone;
		}
		.es-when .role-fact {
			padding-inline-end: var(--space-4);
		}
	}

	@media (min-width: 1100px) {
		.email-card-head {
			min-width: 52ch;
		}
	}
</style>
