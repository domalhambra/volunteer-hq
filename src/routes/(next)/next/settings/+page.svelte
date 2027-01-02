<script lang="ts">
	import type { PageProps } from './$types';
	import AddPerson from '../../../../lib/next/AddPerson.svelte';
	import DisplayRow from '../../../../lib/next/settings/DisplayRow.svelte';
	import SettingRow from '../../../../lib/next/settings/SettingRow.svelte';
	import TestAddressesSection from '../../../../lib/next/settings/TestAddressesSection.svelte';
	import {
		COLOR_OPTIONS,
		DEFAULT_DISPLAY,
		MOVEMENT_OPTIONS
	} from '../../../../lib/next/settings/display';
	import { dateWords, daysBetween } from '../../../../lib/schedule/dates';

	let { data }: PageProps = $props();

	const s = $derived(data.settings);
	const display = $derived(data.display ?? DEFAULT_DISPLAY);

	const MAX_GOAL = 1_000_000;
	const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
	const num = (n: number) => Math.round(n).toLocaleString('en-US');

	// Draft state for Goal and Deadline pace previews
	let goalDraft = $state<string | null>(null);
	let deadlineDraft = $state<string | null>(null);

	const goalText = $derived(
		goalDraft !== null ? goalDraft : s.goal.signatures !== null ? num(s.goal.signatures) : ''
	);
	const deadlineText = $derived(
		deadlineDraft !== null ? deadlineDraft : (s.goal.deadline ?? '')
	);

	const parsedGoal = $derived.by(() => {
		const cleaned = goalText.replace(/[,\s]/g, '').trim();
		if (!/^\d+$/.test(cleaned)) return null;
		const n = Number(cleaned);
		return Number.isInteger(n) && n >= 1 && n <= MAX_GOAL ? n : null;
	});

	const validDeadline = $derived.by(() => {
		const raw = deadlineText.trim();
		if (!raw) return { ok: true as const, value: null as string | null };
		if (!ISO_DATE.test(raw)) return { ok: false as const, value: null as string | null };
		const d = new Date(`${raw}T00:00:00Z`);
		if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) {
			return { ok: false as const, value: null as string | null };
		}
		if (raw < s.today) return { ok: false as const, value: null as string | null };
		return { ok: true as const, value: raw };
	});

	function paceNote(nextGoal: number | null, nextDeadline: string | null): string | null {
		if (nextGoal === null || !nextDeadline) return null;
		if (s.goal.collected === null) {
			return `The goal would be ${num(nextGoal)} ${nextGoal === 1 ? 'signature' : 'signatures'} by ${dateWords(nextDeadline)}.`;
		}
		const daysLeft = Math.max(0, daysBetween(s.today, nextDeadline));
		const toGo = Math.max(0, nextGoal - s.goal.collected);
		if (toGo === 0) return 'The campaign has already collected enough signatures (unverified).';
		const perDay = daysLeft > 0 ? Math.ceil(toGo / daysLeft) : toGo;
		return `That takes ${num(perDay)} signatures per day over ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} to reach ${num(nextGoal)} by ${dateWords(nextDeadline)}.`;
	}

	const goalPreview = $derived.by(() => {
		if (goalDraft === null) return null;
		if (parsedGoal === null) return `Type a whole number from 1 to ${num(MAX_GOAL)}.`;
		if (parsedGoal === s.goal.signatures) return null;
		return (
			paceNote(parsedGoal, s.goal.deadline) ??
			`The signature goal would be ${num(parsedGoal)} ${parsedGoal === 1 ? 'signature' : 'signatures'}. The Overview page changes for everyone.`
		);
	});

	const deadlinePreview = $derived.by(() => {
		if (deadlineDraft === null) return null;
		if (!validDeadline.ok) return `Pick a deadline on or after ${s.todayWords}, or leave the deadline blank.`;
		if (validDeadline.value === s.goal.deadline) return null;
		if (!validDeadline.value) return 'Clears the campaign deadline.';
		return (
			paceNote(s.goal.signatures, validDeadline.value) ??
			`The deadline would be ${dateWords(validDeadline.value)}.`
		);
	});

	const goalDisplay = $derived(
		s.goal.signatures !== null
			? `${num(s.goal.signatures)} ${s.goal.signatures === 1 ? 'signature' : 'signatures'}`
			: 'Not set'
	);

	const deadlineDisplay = $derived.by(() => {
		if (!s.goal.deadlineWords) return 'Not set';
		if (s.goal.daysLeft === null) return s.goal.deadlineWords;
		return `${s.goal.deadlineWords} (${num(s.goal.daysLeft)} ${s.goal.daysLeft === 1 ? 'day' : 'days'} away)`;
	});

	const dropSpotsDisplay = $derived.by(() => {
		if (s.dropSpots.length === 0) return 'No drop spots set';
		return s.dropSpots
			.map((spot) => {
				if (spot.keeperName) return `${spot.name} (${spot.keeperName})`;
				if (spot.orphaned) return `${spot.name} (keeper left the team)`;
				return spot.name;
			})
			.join(', ');
	});

	const goalReadOnlyNote = $derived(
		s.goalFromSpreadsheet
			? 'The goal and deadline come from the Home tab of the spreadsheet.'
			: !s.canEdit
				? 'Only organizers can change campaign settings.'
				: s.readsWorkbook
					? 'Edit the signature goal and deadline in the spreadsheet while the group is read-only.'
					: null
	);
</script>

<svelte:head>
	<title>Settings · Volunteer HQ</title>
</svelte:head>

<main class="wrap settings-page">
	<div class="settings-top">
		<div class="settings-nav">
			<a class="key next-key back-btn" href="/next">Back to Today’s Checklist</a>
			<AddPerson />
		</div>
		<h1>Settings</h1>
		<p class="quiet set-lead">
			Each setting saves on its own with Undo, except Display, which stays in your browser only.
		</p>
	</div>

	<section class="set-group" aria-labelledby="group-campaign">
		<div class="set-group-head">
			<h2 id="group-campaign">Campaign</h2>
			<p class="quiet">The same for everyone who uses Volunteer HQ.</p>
		</div>
		<div class="set-rows">
			<SettingRow
				id="campaign-name"
				label="Campaign Name"
				value={s.campaignName}
				help="Volunteers see the campaign name on their Volunteer Scheduling Page and in emails."
				action="/next/settings?/campaignName"
				saveLabel="Save Campaign Name"
				keepLabel="Keep Old Name"
				canEdit={s.canEdit}
				readOnlyNote="Only organizers can change campaign settings."
			>
				<div class="field-stack">
					<label class="field-lbl" for="set-campaign-name">Campaign Name</label>
					<input
						id="set-campaign-name"
						class="input-words"
						type="text"
						name="name"
						maxlength="120"
						required
						autocomplete="off"
						value={s.campaignName}
					/>
				</div>
			</SettingRow>

			<SettingRow
				id="goal"
				label="Signature Goal"
				value={goalDisplay}
				empty={s.goal.signatures === null}
				help="The Overview page measures collected signatures (unverified) against the signature goal."
				action="/next/save?/goal"
				hiddenFields={{ deadline: s.goal.deadline ?? '' }}
				saveLabel="Save Signature Goal"
				keepLabel="Keep Old Goal"
				canEdit={s.canEditGoal}
				readOnlyNote={goalReadOnlyNote}
				disabled={goalDraft !== null && parsedGoal === null}
				onreset={() => (goalDraft = null)}
				onsaved={() => (goalDraft = null)}
			>
				<div class="field-stack">
					<label class="field-lbl" for="set-goal">Signature Goal</label>
					<div class="num-row">
						<input
							id="set-goal"
							class="input-num"
							type="text"
							name="goal"
							inputmode="numeric"
							autocomplete="off"
							required
							value={goalText}
							oninput={(e) => (goalDraft = e.currentTarget.value)}
						/>
						<span class="set-unit quiet">signatures</span>
					</div>
					{#if goalPreview}
						<p class="field-preview quiet">{goalPreview}</p>
					{/if}
				</div>
			</SettingRow>

			<SettingRow
				id="deadline"
				label="Deadline"
				value={deadlineDisplay}
				empty={!s.goal.deadline}
				help="Used on the Overview page to work out the daily signature pace."
				action="/next/save?/goal"
				hiddenFields={{ goal: s.goal.signatures ?? '' }}
				saveLabel="Save Deadline"
				keepLabel="Keep Old Deadline"
				canEdit={s.canEditGoal && s.goal.signatures !== null}
				readOnlyNote={s.canEditGoal && s.goal.signatures === null
					? 'Set the Signature Goal first before setting a deadline.'
					: goalReadOnlyNote}
				disabled={deadlineDraft !== null && !validDeadline.ok}
				onreset={() => (deadlineDraft = null)}
				onsaved={() => (deadlineDraft = null)}
			>
				<div class="field-stack">
					<label class="field-lbl" for="set-deadline">Deadline</label>
					<input
						id="set-deadline"
						class="input-date"
						type="date"
						name="deadline"
						min={s.today}
						value={deadlineText}
						oninput={(e) => (deadlineDraft = e.currentTarget.value)}
					/>
					{#if deadlinePreview}
						<p class="field-preview quiet">{deadlinePreview}</p>
					{/if}
				</div>
			</SettingRow>

			<SettingRow
				id="time-zone"
				label="Time Zone"
				value={s.timeZone.label}
				help="Sets the campaign’s day and clock for shifts, check-ins, and reminders."
				action="/next/settings?/timeZone"
				saveLabel="Save Time Zone"
				keepLabel="Keep Old Time Zone"
				canEdit={s.canEdit}
				readOnlyNote="Only organizers can change campaign settings."
			>
				<div class="field-stack">
					<label class="field-lbl" for="set-time-zone">Time Zone</label>
					<select id="set-time-zone" name="zone" class="input-words">
						{#each s.timeZone.options as opt (opt.value)}
							<option value={opt.value} selected={opt.value === s.timeZone.value}>{opt.label}</option>
						{/each}
					</select>
				</div>
			</SettingRow>
		</div>
	</section>

	<section class="set-group" aria-labelledby="group-sheets">
		<div class="set-group-head">
			<h2 id="group-sheets">Sheets and Sign-Up</h2>
			<p class="quiet">Shown on Volunteer Scheduling Pages and the sign-up page.</p>
		</div>
		<div class="set-rows">
			<SettingRow
				id="drop-spots"
				label="Drop Spots for Completed Sheets"
				value={dropSpotsDisplay}
				empty={s.dropSpots.length === 0}
				help="Places where volunteers can drop completed sheets, and the teammate who receives sheets there."
				action="/next/settings?/dropSpots"
				saveLabel="Save Drop Spots"
				keepLabel="Keep Old Drop Spots"
				canEdit={s.canEdit}
				readOnlyNote="Only organizers can change drop spots."
			>
				<div class="spots-grid">
					{#each s.spotRows as row, i (i)}
						<div class="spot-pair">
							<div class="field-stack">
								<label class="field-lbl" for="set-spot-name-{i}">Drop Spot {i + 1}</label>
								<input
									id="set-spot-name-{i}"
									class="input-words"
									type="text"
									name="spot_name"
									maxlength="120"
									autocomplete="off"
									placeholder={i === 0 ? 'Office front desk, weekdays 9 to 5' : ''}
									value={row.name}
								/>
							</div>
							<div class="field-stack">
								<label class="field-lbl" for="set-spot-taker-{i}">Keeper for Drop Spot {i + 1}</label>
								<select id="set-spot-taker-{i}" name="spot_taker" class="input-words">
									<option value="" selected={!row.taker}>Nobody Set</option>
									{#each s.team as tm (tm.id)}
										<option value={tm.email} selected={tm.email === row.taker}>{tm.name}</option>
									{/each}
								</select>
							</div>
						</div>
					{/each}
				</div>
			</SettingRow>

			<SettingRow
				id="print-own"
				label="Print Own Blank Sheets"
				value={s.printOwn ? 'Allowed' : 'Not offered'}
				help="Whether volunteers see “I can print my own sheets” when booking a shift."
				action="/next/settings?/printOwn"
				saveLabel="Save Sheet Printing"
				keepLabel="Keep Old Choice"
				canEdit={s.canEdit}
				readOnlyNote="Only organizers can change sheet settings."
			>
				<fieldset class="radio-stack">
					<legend class="field-lbl">Allow Volunteers to Print Blank Sheets</legend>
					<label class="radio-opt">
						<input type="radio" name="print_own" value="1" checked={s.printOwn} />
						<span>Allowed</span>
					</label>
					<label class="radio-opt">
						<input type="radio" name="print_own" value="0" checked={!s.printOwn} />
						<span>Not offered</span>
					</label>
				</fieldset>
			</SettingRow>

			<SettingRow
				id="setup-form"
				label="Onboarding Form Link"
				value={s.setupFormUrl || 'Not set'}
				empty={!s.setupFormUrl}
				help="Where the sign-up page sends someone who is not on the People list yet."
				action="/next/settings?/setupForm"
				saveLabel="Save Onboarding Form Link"
				keepLabel="Keep Old Link"
				canEdit={s.canEdit}
				readOnlyNote="Only organizers can change the Onboarding form link."
			>
				<div class="field-stack">
					<label class="field-lbl" for="set-setup-form">Onboarding Form Address</label>
					<input
						id="set-setup-form"
						class="input-words"
						type="url"
						name="url"
						placeholder="https://"
						autocomplete="off"
						value={s.setupFormUrl}
					/>
					<p class="field-preview quiet">Leave blank to clear the Onboarding form address.</p>
				</div>
			</SettingRow>
		</div>
	</section>

	<section class="set-group" aria-labelledby="group-contact">
		<div class="set-group-head">
			<h2 id="group-contact">Volunteer Contact</h2>
			<p class="quiet">Shown on Volunteer Scheduling Pages so volunteers know who to call or email.</p>
		</div>
		<div class="set-rows">
			<SettingRow
				id="contact-name"
				label="Contact Name"
				value={s.contact.name || 'Not set'}
				empty={!s.contact.name}
				help="Your name as volunteers know you on their scheduling pages."
				action="/next/settings?/contactName"
				saveLabel="Save Contact Name"
				keepLabel="Keep Old Name"
				canEdit={s.canEdit}
				readOnlyNote="Only organizers can change contact details."
			>
				<div class="field-stack">
					<label class="field-lbl" for="set-contact-name">Contact Name</label>
					<input
						id="set-contact-name"
						class="input-words"
						type="text"
						name="contact_name"
						maxlength="120"
						autocomplete="off"
						value={s.contact.name}
					/>
				</div>
			</SettingRow>

			<SettingRow
				id="contact-phone"
				label="Contact Phone"
				value={s.contact.phone || 'Not set'}
				empty={!s.contact.phone}
				help="Phone number for calls and texts shown on volunteer pages."
				action="/next/settings?/contactPhone"
				saveLabel="Save Contact Phone"
				keepLabel="Keep Old Phone"
				canEdit={s.canEdit}
				readOnlyNote="Only organizers can change contact details."
			>
				<div class="field-stack">
					<label class="field-lbl" for="set-contact-phone">Contact Phone</label>
					<input
						id="set-contact-phone"
						class="input-words"
						type="tel"
						name="contact_phone"
						maxlength="40"
						autocomplete="off"
						value={s.contact.phone}
					/>
				</div>
			</SettingRow>

			<SettingRow
				id="contact-email"
				label="Contact Email"
				value={s.contact.email || 'Not set'}
				empty={!s.contact.email}
				help="Email address shown on volunteer pages and used for volunteer replies."
				action="/next/settings?/contactEmail"
				saveLabel="Save Contact Email"
				keepLabel="Keep Old Email"
				canEdit={s.canEdit}
				readOnlyNote="Only organizers can change contact details."
			>
				<div class="field-stack">
					<label class="field-lbl" for="set-contact-email">Contact Email</label>
					<input
						id="set-contact-email"
						class="input-words"
						type="email"
						name="contact_email"
						maxlength="200"
						autocomplete="off"
						value={s.contact.email}
					/>
				</div>
			</SettingRow>
		</div>
	</section>

	{#if s.canEdit && data.testAddresses}
		<TestAddressesSection state={data.testAddresses} />
	{/if}

	<section class="set-group" aria-labelledby="group-display">
		<div class="set-group-head">
			<h2 id="group-display">Display</h2>
			<p class="quiet">Only for you, in your browser. Does not change what teammates see.</p>
			<p class="quiet">For larger text, hold Command (or Ctrl) and press the plus key.</p>
		</div>
		<div class="set-rows">
			<DisplayRow
				kind="colors"
				label="Light or Dark"
				options={COLOR_OPTIONS}
				current={display}
			/>
			<DisplayRow
				kind="movement"
				label="Movement"
				help="How panels open and numbers change."
				options={MOVEMENT_OPTIONS}
				current={display}
			/>
		</div>
	</section>

	<section class="set-group" aria-labelledby="group-team">
		<div class="set-group-head">
			<h2 id="group-team">Team</h2>
			<p class="quiet">Who can sign in to Volunteer HQ. Read only on the new look.</p>
		</div>
		<div class="set-rows">
			<ul class="team-list">
				{#each s.team as tm (tm.id)}
					<li class="team-row">
						<div class="team-who">
							<span class="team-name">{tm.name}{#if tm.isYou}{' '}<span class="quiet">(you)</span>{/if}</span>
							<span class="team-email quiet">{tm.email}</span>
						</div>
						<span class="team-role">{tm.role === 'organizer' ? 'Organizer' : 'Viewer'}</span>
					</li>
				{:else}
					<li class="team-row"><span class="quiet">No teammates listed.</span></li>
				{/each}
			</ul>
		</div>
	</section>
</main>

<style>
	.settings-page {
		display: grid;
		gap: var(--space-6);
		padding-top: var(--space-3);
		padding-bottom: var(--space-6);
	}
	.settings-top {
		display: grid;
		gap: var(--space-2);
		justify-items: start;
	}
	.settings-nav {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
	}
	.settings-top h1 {
		font-size: var(--fs-title);
		line-height: var(--lh-tight);
		color: var(--text);
	}
	.back-btn {
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
	}
	.set-lead {
		max-width: 64ch;
		font-size: var(--fs-body);
	}
	.set-group {
		display: grid;
		gap: var(--space-3) var(--space-6);
		padding-top: var(--space-4);
		border-top: 1px solid var(--border);
	}
	.set-group-head {
		display: grid;
		gap: var(--space-1);
		align-content: start;
		max-width: 60ch;
	}
	.set-group-head h2 {
		font-size: var(--fs-h2);
		line-height: 1.2;
		color: var(--text);
	}
	.set-group-head p {
		font-size: var(--fs-label);
	}
	.set-rows {
		min-width: 0;
	}
	.field-stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		width: 100%;
	}
	.field-lbl {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
	}
	.field-preview {
		font-size: var(--fs-label);
	}
	.input-words {
		width: 100%;
	}
	.num-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.input-num {
		width: 8rem;
		font-variant-numeric: tabular-nums;
	}
	.input-date {
		width: auto;
		min-width: 11rem;
	}
	.set-unit {
		font-size: var(--fs-label);
	}
	.spots-grid {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		width: 100%;
	}
	.spot-pair {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-2);
		border-top: 1px solid var(--next-row);
	}
	.spot-pair:first-child {
		padding-top: 0;
		border-top: 0;
	}
	.radio-stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		border: 0;
		padding: 0;
		margin: 0;
	}
	.radio-opt {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-min);
		font-weight: 400;
		color: var(--text);
	}
	.radio-opt input {
		width: 18px;
		height: 18px;
		margin: 0;
		flex: none;
	}
	.team-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.team-row {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-4);
		padding-block: var(--space-3);
		border-top: 1px solid var(--next-row);
	}
	.team-row:first-child {
		padding-top: var(--space-1);
		border-top: 0;
	}
	.team-who {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-3);
	}
	.team-name {
		font-weight: 600;
		color: var(--text);
	}
	.team-email {
		font-size: var(--fs-label);
		overflow-wrap: anywhere;
	}
	.team-role {
		display: inline-block;
		padding: 0 var(--space-2);
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius-key);
	}
	@media (min-width: 1000px) {
		.set-group {
			grid-template-columns: 16rem minmax(0, 56rem);
			max-width: 75rem;
		}
	}
</style>
