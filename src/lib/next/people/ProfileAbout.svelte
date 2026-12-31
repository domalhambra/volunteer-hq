<script lang="ts">
	import { browser } from '$app/env';
	import type { Profile } from '../types';
	import SaveForm from '../SaveForm.svelte';
	import StepTrack from '../StepTrack.svelte';
	import { settle } from '../settle';
	import CanWorkPicker from './CanWorkPicker.svelte';
	import type { ProfileEdit } from './edit';
	import { emailWaitingInStatus, formatHome, formatHomeParts, parseWards, telHref } from './filter';

	let { profile, edit = null }: { profile: Profile; edit?: ProfileEdit | null } = $props();

	const WARDS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
	const QUADRANTS = [
		{ value: 'NW', label: 'NW', full: 'Northwest' },
		{ value: 'NE', label: 'NE', full: 'Northeast' },
		{ value: 'SW', label: 'SW', full: 'Southwest' },
		{ value: 'SE', label: 'SE', full: 'Southeast' }
	] as const;

	const serverWards = $derived(parseWards(profile.wards));
	const wardsBase = $derived(profile.wards ?? '');
	let wardDraft = $state<{ base: string; set: Set<number> } | null>(null);
	const chosenWards = $derived(wardDraft && wardDraft.base === wardsBase ? wardDraft.set : serverWards);

	const homeText = $derived(edit ? formatHomeParts(edit.home) : formatHome(profile.address, profile.quadrant));
	const homeValues = $derived(
		edit?.home ?? {
			street: profile.address ?? '',
			unit: '',
			quadrant: profile.quadrant ?? '',
			zip: ''
		}
	);

	const welcomeWaiting = $derived(
		edit
			? edit.welcomeWaiting
			: (profile.parts.find((p) => p.id === 'emails')?.lines.some((l) => emailWaitingInStatus(l.value)) ?? false)
	);

	const notesList = $derived(edit ? edit.notes : profile.notes);
	let noteText = $state('');

	function toggleWard(w: number, input: HTMLInputElement) {
		const next = new Set(chosenWards);
		if (input.checked) next.add(w);
		else next.delete(w);
		wardDraft = { base: wardsBase, set: next };
		input.form?.requestSubmit();
	}
</script>

<div class="about-col">
	<section class="meta-panel" aria-label="Contact Details">
		<div class="contact-block">
			<div class="contact-row">
				{#if profile.who.phone}
					<a class="contact-link" href={telHref(profile.who.phone)}>{profile.who.phone}</a>
					<details class="inline-edit" use:settle>
						<summary class="next-link">Edit</summary>
						<div class="edit-box">
							<SaveForm save="phone" fields={{ person: profile.who.key }} label="Save the Phone Number" primary>
								<label class="field-label" for="profile-phone">Phone number</label>
								<input
									id="profile-phone"
									type="tel"
									name="phone"
									value={profile.who.phone}
									autocomplete="off"
								/>
							</SaveForm>
						</div>
					</details>
				{:else}
					<span class="quiet">No phone number</span>
					<details class="inline-edit" use:settle>
						<summary class="next-link">Add a Phone Number</summary>
						<div class="edit-box">
							<SaveForm save="phone" fields={{ person: profile.who.key }} label="Save the Phone Number" primary>
								<label class="field-label" for="profile-phone">Phone number</label>
								<input id="profile-phone" type="tel" name="phone" autocomplete="off" />
							</SaveForm>
						</div>
					</details>
				{/if}
			</div>

			<div class="contact-row">
				{#if profile.who.email}
					<a class="contact-link" href="mailto:{profile.who.email}">{profile.who.email}</a>
					<details class="inline-edit" use:settle>
						<summary class="next-link">Edit</summary>
						<div class="edit-box">
							{#if welcomeWaiting}
								<p class="email-wait">A Welcome email that is waiting can go out once the address is saved.</p>
							{/if}
							<SaveForm save="email" fields={{ person: profile.who.key }} label="Save the Email Address" primary>
								<label class="field-label" for="profile-email">Email address</label>
								<input
									id="profile-email"
									type="email"
									name="email"
									value={profile.who.email}
									autocomplete="off"
								/>
							</SaveForm>
						</div>
					</details>
				{:else}
					<span class="quiet">No email address</span>
					<details class="inline-edit" use:settle>
						<summary class="next-link">Add an Email Address</summary>
						<div class="edit-box">
							{#if welcomeWaiting}
								<p class="email-wait">A Welcome email that is waiting can go out once the address is saved.</p>
							{/if}
							<SaveForm save="email" fields={{ person: profile.who.key }} label="Save the Email Address" primary>
								<label class="field-label" for="profile-email">Email address</label>
								<input id="profile-email" type="email" name="email" autocomplete="off" />
							</SaveForm>
						</div>
					</details>
				{/if}
			</div>

			<div class="contact-row">
				{#if homeText}
					<span class="home-line">{homeText}</span>
					<details class="inline-edit" use:settle>
						<summary class="next-link">Edit</summary>
						<div class="edit-box">
							<SaveForm save="home" fields={{ person: profile.who.key }} label="Save the Home Address" primary>
								<div class="home-grid">
									<div class="home-field">
										<label class="field-label" for="profile-street">Street</label>
										<input
											id="profile-street"
											type="text"
											name="street"
											value={homeValues.street}
											autocomplete="off"
										/>
									</div>
									<div class="home-field">
										<label class="field-label" for="profile-unit">Unit</label>
										<input
											id="profile-unit"
											type="text"
											name="unit"
											value={homeValues.unit}
											autocomplete="off"
										/>
									</div>
									<fieldset class="quad-set">
										<legend class="field-label">Quadrant</legend>
										<div class="quad-grid">
											{#each QUADRANTS as q (q.value)}
												<label class="quad-choice">
													<input
														type="radio"
														name="quadrant"
														value={q.value}
														checked={homeValues.quadrant.toUpperCase() === q.value}
													/>
													<span>{q.label}</span>
													<span class="sr">, {q.full}</span>
												</label>
											{/each}
											<label class="quad-choice quad-none">
												<input
													type="radio"
													name="quadrant"
													value=""
													checked={!homeValues.quadrant}
												/>
												<span>None</span>
											</label>
										</div>
									</fieldset>
									<div class="home-field home-zip">
										<label class="field-label" for="profile-zip">ZIP</label>
										<input
											id="profile-zip"
											type="text"
											name="zip"
											inputmode="numeric"
											maxlength="10"
											value={homeValues.zip}
											autocomplete="off"
										/>
									</div>
								</div>
							</SaveForm>
						</div>
					</details>
				{:else}
					<span class="quiet">No home area yet.</span>
					<details class="inline-edit" use:settle>
						<summary class="next-link">Add a Home Area</summary>
						<div class="edit-box">
							<SaveForm save="home" fields={{ person: profile.who.key }} label="Save the Home Address" primary>
								<div class="home-grid">
									<div class="home-field">
										<label class="field-label" for="profile-street">Street</label>
										<input id="profile-street" type="text" name="street" autocomplete="off" />
									</div>
									<div class="home-field">
										<label class="field-label" for="profile-unit">Unit</label>
										<input id="profile-unit" type="text" name="unit" autocomplete="off" />
									</div>
									<fieldset class="quad-set">
										<legend class="field-label">Quadrant</legend>
										<div class="quad-grid">
											{#each QUADRANTS as q (q.value)}
												<label class="quad-choice">
													<input type="radio" name="quadrant" value={q.value} />
													<span>{q.label}</span>
													<span class="sr">, {q.full}</span>
												</label>
											{/each}
											<label class="quad-choice quad-none">
												<input type="radio" name="quadrant" value="" checked />
												<span>None</span>
											</label>
										</div>
									</fieldset>
									<div class="home-field home-zip">
										<label class="field-label" for="profile-zip">ZIP</label>
										<input
											id="profile-zip"
											type="text"
											name="zip"
											inputmode="numeric"
											maxlength="10"
											autocomplete="off"
										/>
									</div>
								</div>
							</SaveForm>
						</div>
					</details>
				{/if}
			</div>
		</div>

		<div class="meta-section">
			<StepTrack step={profile.step} />
		</div>

		<div class="meta-section ward-wrap">
			<h2 class="meta-heading">Wards Where {profile.who.name} Collects Signatures</h2>
			<div class="wards-form" class:has-js={browser}>
				<SaveForm save="wards" quick fields={{ person: profile.who.key }} label="Save the Wards">
					<fieldset class="ward-grid" aria-label="Wards where {profile.who.name} collects signatures">
						{#each WARDS as w (w)}
							{@const chosen = chosenWards.has(w)}
							<label class="ward-box" class:chosen>
								<input
									type="checkbox"
									class="sr"
									name="ward"
									value={String(w)}
									checked={chosen}
									onchange={(e) => toggleWard(w, e.currentTarget)}
								/>
								{#if chosen}
									<span aria-hidden="true">✓</span><span aria-hidden="true">{w}</span><span class="sr">Ward {w}, chosen</span>
								{:else}
									<span aria-hidden="true">{w}</span><span class="sr">Ward {w}</span>
								{/if}
							</label>
						{/each}
					</fieldset>
				</SaveForm>
			</div>
			{#if chosenWards.size === 0}
				<p class="quiet ward-note">{profile.wards ?? 'Any ward'}</p>
			{/if}
		</div>

		<div class="meta-section">
			<h2 class="meta-heading">When {profile.who.name} Can Work</h2>
			<CanWorkPicker
				person={profile.who.key}
				name={profile.who.name}
				days={edit?.usualDays ?? []}
				times={edit?.usualTimes ?? []}
				summary={profile.canWork}
			/>
		</div>
	</section>

	<section class="notes-panel">
		<h2 class="meta-heading">Notes About {profile.who.name}</h2>
		<div class="notes-form">
			<SaveForm
				save="note"
				fields={{ person: profile.who.key }}
				label="Add the Note"
				onsaved={(done) => {
					if (done.ok) noteText = '';
				}}
			>
				<label class="field-label" for="profile-note-text">Add a Note</label>
				<textarea
					id="profile-note-text"
					name="text"
					rows="3"
					required
					bind:value={noteText}
				></textarea>
			</SaveForm>
		</div>
		{#if notesList.length > 0}
			<ul class="notes-list">
				{#each notesList as note, i (i)}
					<li class="note-item">
						<p class="note-text">{note.text}</p>
						<p class="note-from">{note.from}</p>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="quiet">No notes yet.</p>
		{/if}
	</section>
</div>

<style>
	.about-col {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		min-width: 0;
	}
	.meta-panel,
	.notes-panel {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
		min-width: 0;
	}
	.contact-block {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.contact-row {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-3);
		min-width: 0;
	}
	.contact-link {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		overflow-wrap: anywhere;
	}
	.home-line {
		overflow-wrap: anywhere;
	}
	details.inline-edit {
		display: contents;
	}
	details.inline-edit > summary {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		padding: 0;
		border: 0;
		border-radius: 0;
		background: none;
		background-image: none;
		box-shadow: none;
		font-weight: 700;
		list-style: none;
	}
	details.inline-edit > summary::-webkit-details-marker {
		display: none;
	}
	details.inline-edit > summary::after {
		content: none;
	}
	.edit-box {
		flex: 1 1 100%;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.edit-box input[type='tel'],
	.edit-box input[type='email'],
	.edit-box input[type='text'] {
		width: 100%;
	}
	.field-label {
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--text-strong);
	}
	.email-wait {
		padding: var(--space-2) var(--space-3);
		background: var(--limonite-wash);
		color: var(--limonite-ink);
		border-left: 3px solid var(--limonite-fill);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 700;
	}
	.home-grid {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		width: 100%;
	}
	.home-field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		width: 100%;
	}
	.home-zip input {
		max-width: 9rem;
	}
	.quad-set {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		width: 100%;
	}
	.quad-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 6.5rem));
		gap: var(--space-1);
	}
	.quad-choice {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-1);
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-2);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--text);
	}
	.quad-choice:has(input:checked) {
		background: var(--next-sand);
		border-color: var(--text-strong);
		color: var(--text-strong);
	}
	.quad-choice input {
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
	}
	.quad-choice:has(input:focus-visible) {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.quad-none {
		grid-column: 1 / -1;
		font-weight: 400;
	}
	.meta-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding-top: var(--space-3);
		border-top: 1px solid var(--next-row);
	}
	.meta-heading {
		font-size: var(--fs-body);
		font-weight: 700;
		color: var(--text-strong);
	}
	.ward-wrap {
		container-type: inline-size;
	}
	.wards-form :global(.save) {
		width: 100%;
	}
	.wards-form.has-js :global(.save > button.key) {
		display: none;
	}
	.ward-grid {
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		gap: var(--space-1);
		width: 100%;
	}
	@container (max-width: 300px) {
		.ward-grid {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
	.ward-box {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0;
		min-height: var(--control-min);
		padding: var(--space-1) 0;
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text);
		line-height: 1;
	}
	.ward-box.chosen {
		background: var(--next-sand);
		border-color: var(--text-strong);
		color: var(--text-strong);
		font-weight: 700;
	}
	.ward-box:has(input:focus-visible) {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.ward-note {
		font-size: var(--fs-label);
	}
	.notes-form :global(.save) {
		width: 100%;
	}
	.notes-list {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.note-item {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding-top: var(--space-2);
		border-top: 1px solid var(--next-row);
	}
	.note-item:first-child {
		padding-top: 0;
		border-top: 0;
	}
	.note-text {
		font-size: var(--fs-body);
		color: var(--text);
	}
	.note-from {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
</style>
