<script lang="ts">
	import SaveForm from '../SaveForm.svelte';
	import type { LocationFieldConflicts } from './types';

	const WARDS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;
	const QUADRANTS = ['NW', 'NE', 'SE', 'SW'] as const;

	let {
		locationKey,
		kind,
		name,
		address,
		ward,
		quadrant,
		notes,
		conflicts,
		canSyncUpdate
	}: {
		locationKey: string;
		kind: 'place' | 'event';
		name: string;
		address: string | null;
		ward: string | null;
		quadrant: string | null;
		notes: string | null;
		conflicts: LocationFieldConflicts;
		canSyncUpdate: boolean;
	} = $props();

	const safeId = $derived(locationKey.replace(/[^a-zA-Z0-9_-]/g, '_'));
	const allBlocked = $derived(
		!canSyncUpdate ||
			(conflicts.address && conflicts.ward && (kind === 'event' || conflicts.quadrant) && conflicts.notes)
	);
</script>

<div class="edit-loc-box">
	<h3 class="sr">Edit {name}</h3>

	{#if !canSyncUpdate}
		<p class="edit-note" role="status">
			Edit {name} on the Places tab of the spreadsheet for now.
		</p>
	{/if}

	<SaveForm
		save="editPlace"
		fields={{ place: locationKey }}
		label="Save Changes"
		primary
		disabled={allBlocked}
	>
		<div class="field">
			{#if conflicts.address}
				<span class="field-lbl">Address or Where to Meet</span>
				<p class="conflict-words">
					Rows for {name} on the Places tab hold different Address values. Edit Address in the spreadsheet.
				</p>
			{:else}
				<label for={`edit-addr-${safeId}`}>Address or Where to Meet</label>
				<input
					id={`edit-addr-${safeId}`}
					name="address"
					type="text"
					value={address ?? ''}
					disabled={!canSyncUpdate}
				/>
			{/if}
		</div>

		<div class="area-row" class:single-col={kind === 'event'}>
			<div class="field">
				{#if conflicts.ward}
					<span class="field-lbl">Ward</span>
					<p class="conflict-words">
						Rows for {name} on the Places tab hold different Area values. Edit Area in the spreadsheet.
					</p>
				{:else}
					<label for={`edit-ward-${safeId}`}>Ward</label>
					<select
						id={`edit-ward-${safeId}`}
						name="ward"
						value={ward ? `Ward ${ward}` : ''}
						disabled={!canSyncUpdate}
					>
						<option value="">No Ward Set</option>
						{#each WARDS as w (w)}
							<option value={`Ward ${w}`}>Ward {w}</option>
						{/each}
					</select>
				{/if}
			</div>

			{#if kind === 'place'}
				<div class="field">
					{#if conflicts.quadrant}
						<span class="field-lbl">Quadrant</span>
						<p class="conflict-words">
							Rows for {name} on the Places tab hold different Quadrant values. Edit Quadrant in the spreadsheet.
						</p>
					{:else}
						<label for={`edit-quad-${safeId}`}>Quadrant</label>
						<select
							id={`edit-quad-${safeId}`}
							name="quadrant"
							value={quadrant ?? ''}
							disabled={!canSyncUpdate}
						>
							<option value="">No Quadrant</option>
							{#each QUADRANTS as q (q)}
								<option value={q}>{q}</option>
							{/each}
						</select>
					{/if}
				</div>
			{/if}
		</div>

		<div class="field">
			{#if conflicts.notes}
				<span class="field-lbl">Notes</span>
				<p class="conflict-words">
					Rows for {name} on the Places tab hold different Notes values. Edit Notes in the spreadsheet.
				</p>
			{:else}
				<label for={`edit-notes-${safeId}`}>Notes</label>
				<textarea
					id={`edit-notes-${safeId}`}
					name="notes"
					rows="2"
					value={notes ?? ''}
					disabled={!canSyncUpdate}
				></textarea>
			{/if}
		</div>
		<p class="quiet field-hint">To rename {name}, use the Places tab of the spreadsheet.</p>
	</SaveForm>
</div>

<style>
	.edit-loc-box {
		width: min(100%, 34rem);
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.edit-note {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		background: var(--next-sand);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		width: 100%;
		min-width: 0;
	}
	.field label,
	.field-lbl {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
	}
	.field input,
	.field select,
	.field textarea {
		width: 100%;
	}
	.field-hint {
		margin: 0;
		font-size: var(--fs-label);
	}
	.conflict-words {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		background: var(--limonite-wash);
		border: 1px solid var(--limonite-fill);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
	}
	.area-row {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-3);
		width: 100%;
	}
	.area-row.single-col {
		grid-template-columns: minmax(0, 1fr);
	}
	.quiet {
		color: var(--text-muted);
	}
	@media (max-width: 520px) {
		.area-row {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
