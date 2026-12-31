<script lang="ts">
	import type { Profile } from '../types';
	import StepTrack from '../StepTrack.svelte';
	import Later from '../Later.svelte';
	import { formatHome, parseWards, telHref } from './filter';

	let { profile }: { profile: Profile } = $props();

	const WARDS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
	const chosenWards = $derived(parseWards(profile.wards));
	const home = $derived(formatHome(profile.address, profile.quadrant));
</script>

<div class="about-col">
	<section class="meta-panel" aria-label="Contact Details">
		<div class="contact-block">
			{#if profile.who.phone}
				<p><a class="contact-link" href={telHref(profile.who.phone)}>{profile.who.phone}</a></p>
			{:else}
				<p class="quiet">No phone number</p>
			{/if}

			{#if profile.who.email}
				<p><a class="contact-link" href="mailto:{profile.who.email}">{profile.who.email}</a></p>
			{:else}
				<p class="quiet">No email address</p>
			{/if}

			{#if home}
				<p class="home-line">{home}</p>
			{:else}
				<p class="quiet">No home area yet.</p>
			{/if}
		</div>

		<div class="meta-section">
			<StepTrack step={profile.step} />
		</div>

		<div class="meta-section ward-wrap">
			<h2 class="meta-heading">Wards Where {profile.who.name} Collects Signatures</h2>
			<ol class="ward-grid" aria-label="Wards where {profile.who.name} collects signatures">
				{#each WARDS as w (w)}
					{@const chosen = chosenWards.has(w)}
					<li class="ward-box" class:chosen>
						{#if chosen}
							<span aria-hidden="true">✓</span><span aria-hidden="true">{w}</span><span class="sr">Ward {w}, chosen</span>
						{:else}
							<span aria-hidden="true">{w}</span><span class="sr">Ward {w}</span>
						{/if}
					</li>
				{/each}
			</ol>
			{#if chosenWards.size === 0}
				<p class="quiet ward-note">{profile.wards ?? 'Any ward'}</p>
			{/if}
		</div>

		{#if profile.canWork}
			<div class="meta-section">
				<h2 class="meta-heading">When {profile.who.name} Can Work</h2>
				<p>{profile.canWork}</p>
			</div>
		{/if}
	</section>

	<section class="notes-panel">
		<h2 class="meta-heading">Notes About {profile.who.name}</h2>
		{#if profile.notes.length > 0}
			<ul class="notes-list">
				{#each profile.notes as note, i (i)}
					<li class="note-item">
						<p class="note-text">{note.text}</p>
						<p class="note-from">{note.from}</p>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="quiet">No notes yet.</p>
		{/if}
		<div class="notes-action">
			<Later label="Add a Note" />
		</div>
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
	.contact-link {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		overflow-wrap: anywhere;
	}
	.home-line {
		overflow-wrap: anywhere;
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
	.ward-grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		gap: var(--space-1);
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
		color: var(--text);
		line-height: 1;
	}
	.ward-box.chosen {
		background: var(--next-sand);
		border-color: var(--text-strong);
		color: var(--text-strong);
		font-weight: 700;
	}
	.ward-note {
		font-size: var(--fs-label);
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
	.notes-action {
		display: flex;
		align-items: flex-start;
	}
</style>
