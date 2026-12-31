<script lang="ts">
	import AddPerson from '../../../../lib/next/AddPerson.svelte';
	import EmailSteps from '../../../../lib/next/emails/EmailSteps.svelte';
	import { settle } from '../../../../lib/next/settle';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const pageData = $derived(data.emails);
	const stepEmailCount = $derived(
		pageData.boxes.reduce((sum, b) => sum + b.inside.length + b.after.length, 0)
	);
</script>

<svelte:head><title>Emails · Volunteer HQ</title></svelte:head>

<main class="wrap emails-page">
	<div class="sent-door">
		<a class="key next-key sent-door-btn" href="/next/emails/history">See Every Email Sent</a>
		<p class="role-count">
			{#if pageData.historyCount > 0}
				{pageData.historyCount} {pageData.historyCount === 1 ? 'sent email' : 'sent emails'} on People and Shifts
			{:else}
				No emails sent yet
			{/if}
		</p>
		<div class="sent-door-adder">
			<AddPerson />
		</div>
	</div>

	<section class="emails-sec" aria-label="Email Blast">
		<div class="emails-head">
			<h2 class="sec-head">Email Blast</h2>
			<a class="key next-key blast-edit-btn" href="/next/emails/{encodeURIComponent(pageData.blast.key)}">
				Edit the Email
			</a>
		</div>
		<p class="role-help">
			<span class="role-help-mark" aria-hidden="true">?</span>
			<span>
				Sending starts from the spreadsheet: tick Ready for Email Blast on People, then tick Send Email Blast on the Email templates tab.
			</span>
		</p>

		<div class="blast-card">
			<div class="blast-row">
				<div class="blast-fact">
					<p class="role-label">Subject</p>
					<p class="blast-subj">{pageData.blast.subjectPreview}</p>
				</div>
				<div class="blast-fact">
					<p class="role-label">Who Gets the Email</p>
					<p>{pageData.blast.whoGetsIt}</p>
				</div>
			</div>
			{#if pageData.blast.checkNote}
				<p class="blast-check" class:is-red={pageData.blast.check.tone === 'red'}>
					{pageData.blast.checkNote}
				</p>
			{/if}
		</div>
	</section>

	<section class="emails-sec" aria-label="Emails at Each Step">
		<div class="emails-head">
			<h2 class="sec-head">
				Emails at Each Step <span class="sec-count">({stepEmailCount})</span>
			</h2>
		</div>
		<p class="role-help">
			<span class="role-help-mark" aria-hidden="true">?</span>
			<span>{pageData.intro}</span>
		</p>

		<EmailSteps boxes={pageData.boxes} />
	</section>

	{#if pageData.otherTemplates.length > 0}
		<section class="emails-sec other-sec" aria-label="Other Templates in the Spreadsheet">
			<details class="other-details" use:settle>
				<summary class="other-summary">
					<span class="pipe-caret" aria-hidden="true"></span>
					<span>Other Templates on Email Templates ({pageData.otherTemplates.length})</span>
				</summary>
				<ul class="other-list">
					{#each pageData.otherTemplates as item (item.key)}
						<li class="other-row">
							<div class="other-info">
								<p class="other-name">{item.name}</p>
								<p class="other-subj">{item.subjectPreview}</p>
							</div>
							<a class="key next-key other-edit" href="/next/emails/{encodeURIComponent(item.key)}">
								Edit the Email
							</a>
						</li>
					{/each}
				</ul>
			</details>
		</section>
	{/if}
</main>

<style>
	.emails-page {
		display: grid;
		gap: var(--space-6);
		padding-top: var(--space-4);
	}
	.sent-door {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	.sent-door-adder {
		margin-inline-start: auto;
	}
	.sent-door-btn,
	.blast-edit-btn,
	.other-edit {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		text-decoration: none;
		white-space: nowrap;
	}
	.emails-sec {
		display: grid;
		gap: var(--space-3);
	}
	.emails-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	.sec-head {
		margin: 0;
		font-size: var(--fs-h2);
		font-weight: 600;
		color: var(--text);
	}
	.sec-count {
		font-weight: 400;
		color: var(--text-muted);
	}
	.role-help {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		margin: 0;
		max-width: 80ch;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.role-help-mark {
		flex: none;
		display: grid;
		place-items: center;
		width: calc(var(--space-4) + var(--space-1));
		height: calc(var(--space-4) + var(--space-1));
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1;
	}
	.role-count {
		margin: 0;
		font-size: var(--fs-label);
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	.role-label {
		margin: 0;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.blast-card {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
	}
	.blast-row {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 28ch), 1fr));
		gap: var(--space-3) var(--space-6);
	}
	.blast-fact {
		display: grid;
		gap: var(--space-1);
		align-content: start;
	}
	.blast-fact p {
		margin: 0;
	}
	.blast-subj {
		font-weight: 600;
		color: var(--text);
	}
	.blast-check {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-key);
		background: var(--limonite-wash);
		color: var(--limonite-ink);
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.blast-check.is-red {
		background: var(--danger-wash);
		color: var(--danger);
	}

	.other-sec {
		padding-top: var(--space-4);
		border-top: 1px solid var(--next-row);
	}
	.other-details {
		display: grid;
		gap: var(--space-3);
	}
	.other-summary {
		list-style: none;
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-h);
		padding: 0;
		border: 0;
		background: transparent;
		box-shadow: none;
		font-size: var(--fs-body);
		font-weight: 600;
		color: var(--text-muted);
	}
	.other-summary::-webkit-details-marker {
		display: none;
	}
	.other-summary::after {
		content: none;
		display: none;
	}
	.other-summary:hover {
		color: var(--text);
	}
	.pipe-caret {
		flex: none;
		display: inline-block;
		width: 0;
		height: 0;
		border: 5px solid transparent;
		border-top: 6px solid currentColor;
		border-bottom: 0;
		transition: transform 0.16s;
	}
	.other-details[open] > .other-summary .pipe-caret {
		transform: rotate(180deg);
	}
	.other-list {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--next-row);
	}
	.other-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--next-row);
	}
	.other-info {
		min-width: 24ch;
		display: grid;
		gap: var(--space-1);
	}
	.other-name {
		margin: 0;
		font-weight: 600;
		color: var(--text);
	}
	.other-subj {
		margin: 0;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
</style>
