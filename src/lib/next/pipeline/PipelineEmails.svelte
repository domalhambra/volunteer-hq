<script lang="ts">
	import type { StepId } from '../types';
	import type { PipelineEmail, PipelineEmailBox } from './types';
	import Figure from '../motion/Figure.svelte';

	let {
		boxes,
		intro,
		counts,
		onpick
	}: {
		boxes: readonly PipelineEmailBox[];
		intro: string;
		counts: Record<StepId, number>;
		onpick?: (id: StepId) => void;
	} = $props();

	function handleStepJump(e: MouseEvent, id: StepId) {
		if (!onpick) return;
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
		e.preventDefault();
		onpick(id);
	}
</script>

{#snippet emailRow(email: PipelineEmail)}
	<div class="es-row es-mail">
		<div class="es-when">
			<p class="es-label"><span>Sent When</span></p>
			<p class="es-trigger">{email.sentWhen}</p>
			{#if email.notSentWhen}
				<div class="es-fact">
					<p class="es-label">Not Sent When</p>
					<p>{email.notSentWhen}</p>
				</div>
			{/if}
		</div>
		<div class="es-email-box">
			<div class="es-email-head">
				<svg
					class="es-envelope"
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
				<h4 class="es-email-name">{email.name}</h4>
				<span class="es-tag" class:is-script={email.kind !== 'hand'}>{email.kindLabel}</span>
			</div>
			<p class="es-email-about">{email.about}</p>
		</div>
	</div>
{/snippet}

<section class="es-section" aria-label="Emails and Contacts at Each Step">
	<h2 class="es-heading">Emails and Contacts at Each Step</h2>
	<p class="es-help">
		<span class="es-help-mark" aria-hidden="true">?</span>
		<span>{intro}</span>
	</p>

	<div class="es-line">
		{#each boxes as box, bi (bi)}
			<div class="es-box">
				{#each box.steps as s (s.id)}
					{@const n = counts[s.id] ?? s.count}
					<div class="es-row es-step">
						<h3 class="es-step-name">
							<span class="es-step-num" aria-hidden="true">{s.n}</span>
							<span><span class="sr">Step {s.n}: </span>{s.heading}</span>
						</h3>
						<div class="es-what">
							{#if n === 0}
								<span class="es-count is-nobody">Nobody</span>
							{:else}
								<a
									class="es-count es-count-link"
									href="/next/pipeline?open={s.id}#pipe-step-{s.id}"
									onclick={(e) => handleStepJump(e, s.id)}
								>
									<span class="es-count-num"><Figure value={n} /></span>
									{n === 1 ? 'volunteer' : 'volunteers'}
								</a>
							{/if}
							<p class="es-does">{s.does}</p>
						</div>
					</div>
				{/each}
				{#each box.inside as email (email.id)}
					{@render emailRow(email)}
				{/each}
			</div>

			{#if box.after.length > 0}
				<div class="es-way">
					{#each box.after as email (email.id)}
						{@render emailRow(email)}
					{/each}
				</div>
			{/if}
		{/each}
	</div>
</section>

<style>
	.es-section {
		margin-top: var(--space-6);
		padding-top: var(--space-4);
		border-top: 1px solid var(--next-row);
		font-variant-numeric: tabular-nums;
	}
	.es-heading {
		font-size: var(--fs-h2);
		font-weight: 600;
		color: var(--text);
	}
	.es-help {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		margin-top: var(--space-2);
		margin-bottom: var(--space-4);
		max-width: 80ch;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.es-help-mark {
		flex: none;
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1;
	}

	.es-line {
		--rail: calc(var(--space-6) + var(--space-4));
		--mid: 22px;
		--num: 28px;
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
		top: -18px;
		width: 2px;
		height: 14px;
		background: var(--border);
	}
	.es-line > * + .es-box::after {
		content: '';
		position: absolute;
		left: calc(var(--mid) - 5px);
		top: -9px;
		border: 6px solid transparent;
		border-top: 9px solid var(--border);
		border-bottom: 0;
	}

	.es-row {
		position: relative;
		display: grid;
		padding-inline-start: var(--space-6);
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
		top: 22px;
	}
	.es-line > :last-child > .es-row:last-child::before {
		bottom: auto;
		height: 22px;
	}

	.es-step {
		align-items: center;
		gap: var(--space-1) var(--space-4);
		min-height: 46px;
		padding-block: var(--space-2);
		padding-inline-start: var(--rail);
	}
	.es-step-name {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--fs-body);
		font-weight: 600;
		line-height: 1.3;
		color: var(--text);
	}
	.es-step-num {
		position: absolute;
		left: calc(var(--mid) + 1px - var(--num) / 2);
		top: calc(22px - var(--num) / 2);
		flex: none;
		display: grid;
		place-items: center;
		width: var(--num);
		height: var(--num);
		border: 2px solid var(--text);
		border-radius: var(--radius-key);
		background: var(--surface-raised);
		color: var(--text);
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
	.es-count {
		flex: 0 0 110px;
		font-size: var(--fs-label);
		color: var(--text-muted);
		white-space: nowrap;
	}
	.es-count-link {
		color: var(--text);
	}
	.es-count-num {
		font-size: var(--fs-body);
		font-weight: 600;
	}
	.es-does {
		flex: 1 1 240px;
		font-size: var(--fs-label);
		line-height: 1.4;
		color: var(--text);
	}

	.es-mail {
		gap: var(--space-2) 0;
		padding-block: var(--space-2);
		padding-inline-start: var(--rail);
		align-items: start;
	}
	.es-mail::after {
		content: '';
		position: absolute;
		left: var(--mid);
		top: 17px;
		width: calc(var(--rail) - var(--mid) - 4px);
		height: 2px;
		background: var(--border);
	}
	.es-when {
		font-size: var(--fs-label);
		line-height: 1.4;
	}
	.es-label {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.es-fact {
		display: grid;
		gap: var(--space-1);
		margin-top: var(--space-2);
	}

	.es-email-box {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-3) var(--space-4);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.es-email-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-3);
	}
	.es-envelope {
		flex: none;
		color: var(--text);
	}
	.es-email-name {
		font-size: var(--fs-body);
		font-weight: 600;
		color: var(--text);
	}
	.es-tag {
		display: inline-block;
		padding: 0 var(--space-2);
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		background: var(--surface-raised);
		color: var(--text);
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1.4;
	}
	.es-tag.is-script {
		background: var(--text);
		border-color: var(--text);
		color: var(--surface-raised);
	}
	.es-email-about {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}

	@media (max-width: 699px) {
		.es-line {
			--rail: calc(var(--space-6) + var(--space-2));
			--mid: 18px;
			--num: 26px;
		}
		.es-step,
		.es-mail {
			padding-inline-start: var(--rail);
			padding-inline-end: var(--space-2);
		}
		.es-what .es-count {
			flex-basis: auto;
		}
	}

	@media (min-width: 900px) {
		.es-step,
		.es-mail {
			grid-template-columns: minmax(0, 0.46fr) minmax(0, 1fr);
			column-gap: 0;
		}
		.es-step-name {
			padding-inline-end: var(--space-4);
		}
		.es-step-num {
			top: calc(50% - var(--num) / 2);
		}
		.es-mail::after {
			display: none;
		}
		.es-when {
			position: relative;
			padding-inline-end: var(--space-4);
		}
		.es-when::before {
			content: '';
			position: absolute;
			left: calc(var(--mid) - var(--rail));
			right: 0;
			top: 10px;
			height: 2px;
			background: var(--border);
		}
		.es-label {
			position: relative;
		}
		.es-label span {
			background: var(--ground);
			padding-inline: var(--space-1) var(--space-2);
		}
	}
</style>
