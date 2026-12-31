<script lang="ts">
	import AddPerson from '../../../../../lib/next/AddPerson.svelte';
	import EmailEditor from '../../../../../lib/next/emails/EmailEditor.svelte';
	import EmailSteps from '../../../../../lib/next/emails/EmailSteps.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const detail = $derived(data.detail);
	const email = $derived(detail.email);
	const historyKey = $derived(email.key === 'booked-scheduled' ? 'booked' : email.key);
</script>

<svelte:head><title>{email.name} · Emails · Volunteer HQ</title></svelte:head>

<main class="wrap email-detail">
	<div class="sub-head">
		<a class="key next-key back-btn" href="/next/emails">Back to Emails</a>
		<h1 class="detail-title">{email.name}</h1>
		<div class="sub-head-adder">
			<AddPerson />
		</div>
	</div>

	{#if detail.pieceBoxes.length > 0}
		<EmailSteps boxes={detail.pieceBoxes} isPiece />
	{:else if email.isBlast}
		<div class="blast-banner">
			<p class="blast-banner-lead">
				Sending starts from the spreadsheet: tick Ready for Email Blast on People, then tick Send Email Blast on the Email templates tab.
			</p>
			<p class="blast-banner-sub">{email.whoGetsIt}</p>
		</div>
	{:else}
		<div class="blast-banner">
			<p class="blast-banner-lead">{email.sentWhen}</p>
			<p class="blast-banner-sub">{email.whoGetsIt}</p>
		</div>
	{/if}

	<div class="mode-strip">
		<p class="mode-line"><strong>Spreadsheet Switch:</strong> {email.modeNote}</p>
		{#if email.sentCount > 0}
			<a class="next-link" href="/next/emails/history?email={encodeURIComponent(historyKey)}">
				See {email.sentCount} Recorded {email.sentCount === 1 ? 'Send' : 'Sends'} in Email History
			</a>
		{/if}
	</div>

	<EmailEditor
		{email}
		fillIns={detail.fillIns}
		exampleValues={detail.exampleValues}
		exampleVolunteer={detail.exampleVolunteer}
		fromLine={detail.fromLine}
		saveRefusal={detail.saveRefusal}
		heldNotice={detail.heldNotice}
	/>
</main>

<style>
	.email-detail {
		display: grid;
		gap: var(--space-4);
		padding-top: var(--space-4);
	}
	.sub-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	.sub-head-adder {
		margin-inline-start: auto;
	}
	.back-btn {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		text-decoration: none;
	}
	.detail-title {
		margin: 0;
		font-size: var(--fs-title);
		font-weight: 600;
		color: var(--text);
	}
	.blast-banner {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-3) var(--space-4);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.blast-banner-lead {
		margin: 0;
		font-weight: 600;
		color: var(--text);
	}
	.blast-banner-sub {
		margin: 0;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.mode-strip {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2) var(--space-4);
		padding-bottom: var(--space-3);
		border-bottom: 1px solid var(--next-row);
	}
	.mode-line {
		margin: 0;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.mode-line strong {
		color: var(--text);
	}
</style>
