<script lang="ts">
	import { RESTING, STEPS, type PeopleFilters } from '../types';
	import { settle } from '../settle';
	import AddPerson from '../AddPerson.svelte';
	import { MISSING_OPTIONS, activeFilterLabels } from './filter';

	let {
		filters,
		wards,
		query,
		onQueryChange,
		onClear
	}: {
		filters: PeopleFilters;
		wards: string[];
		query: string;
		onQueryChange: (value: string) => void;
		onClear?: () => void;
	} = $props();

	const activeLabels = $derived(activeFilterLabels(filters));

	function submitParentForm(event: Event) {
		const select = event.currentTarget as HTMLSelectElement;
		select.form?.submit();
	}
</script>

<div class="tools-shell">
	<div class="tools-row">
		<form method="GET" action="/next/people" class="tools-form">
			<div class="search-wrap">
				<label class="sr" for="people-search">Find a Volunteer by Name, Email or Phone</label>
				<input
					id="people-search"
					class="search-field"
					type="search"
					name="q"
					placeholder="Name, email or phone"
					value={query}
					oninput={(e) => onQueryChange((e.currentTarget as HTMLInputElement).value)}
				/>
				<button type="submit" class="sr" tabindex="-1">Search</button>
			</div>

			<details class="filters-box" use:settle>
				<summary class="key next-key filter-trigger">
					<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
						<path
							d="M1 4h9M14 4h3M10 2v4h4V2zM1 9h3M8 9h9M4 7v4h4V7zM1 14h8M13 14h4M9 12v4h4v-4z"
							fill="none"
							stroke="currentColor"
							stroke-width="1.6"
						/>
					</svg>
					Filters
				</summary>
				<div class="filter-panel">
					<div class="filter-field">
						<label for="filter-step">Step</label>
						<select id="filter-step" name="step" onchange={submitParentForm}>
							<option value="" selected={!filters.step}>Every Step</option>
							{#each STEPS as s (s.id)}
								<option value={s.id} selected={filters.step === s.id}>{s.n}. {s.name}</option>
							{/each}
							<option value="resting" selected={filters.step === 'resting'}>{RESTING}</option>
						</select>
					</div>

					<div class="filter-field">
						<label for="filter-ward">Ward</label>
						<select id="filter-ward" name="ward" onchange={submitParentForm}>
							<option value="" selected={!filters.ward}>Every Ward</option>
							{#each wards as w (w)}
								<option value={w} selected={filters.ward === w}>Ward {w}</option>
							{/each}
						</select>
					</div>

					<div class="filter-field">
						<label for="filter-missing">Missing Details</label>
						<select id="filter-missing" name="missing" onchange={submitParentForm}>
							<option value="" selected={!filters.missing}>Everyone</option>
							{#each MISSING_OPTIONS as opt (opt.value)}
								<option value={opt.value} selected={filters.missing === opt.value}>{opt.label}</option>
							{/each}
						</select>
					</div>

					<div class="filter-submit">
						<button type="submit" class="key next-key">Apply Filters</button>
					</div>
				</div>
			</details>

			<button
				type="submit"
				name="stars"
				value={filters.stars ? '0' : '1'}
				class="key star-toggle"
				aria-pressed={filters.stars ? 'true' : 'false'}
			>
				<span aria-hidden="true">★</span> Show Only Priority Volunteers
			</button>

			{#if filters.stars}
				<input type="hidden" name="stars" value="1" />
			{/if}
		</form>

		<div class="add-wrap">
			<AddPerson />
		</div>
	</div>

	{#if activeLabels.length > 0}
		<div class="active-line">
			<p class="active-words">Showing: {activeLabels.join(', ')}</p>
			<a class="key next-key" href="/next/people" onclick={() => onClear?.()}>Clear the Filters</a>
		</div>
	{/if}
</div>

<style>
	.tools-shell {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
		max-width: 100%;
	}
	.tools-form {
		display: contents;
	}
	.tools-row {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-2);
		min-width: 0;
		max-width: 100%;
		position: relative;
	}
	.search-wrap {
		flex: 0 1 16rem;
		min-width: 0;
		width: 100%;
		max-width: 100%;
	}
	.search-field {
		width: 100%;
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-body);
	}
	.filters-box {
		min-width: 0;
		max-width: 100%;
	}
	.filters-box > summary.filter-trigger {
		list-style: none;
		width: max-content;
		max-width: 100%;
		min-height: var(--control-h);
		background-image: none;
		box-shadow: none;
	}
	.filters-box > summary.filter-trigger::-webkit-details-marker {
		display: none;
	}
	.filters-box[open] > summary.filter-trigger {
		background: var(--surface-raised);
		border-color: var(--text);
		box-shadow: none;
	}
	.filter-panel {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		min-width: 0;
		max-width: 100%;
	}
	/* The filters open over the list, right under the row of tools, so no button moves */
	@media (min-width: 700px) {
		.filter-panel {
			position: absolute;
			top: calc(100% + var(--space-2));
			left: 0;
			right: 0;
			z-index: 5;
			max-width: 50rem;
			border: 2px solid var(--text);
		}
	}
	@media (max-width: 699px) {
		.filter-panel { margin-top: var(--space-2); }
	}
	.filter-field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		flex: 1 1 13rem;
		min-width: 0;
		max-width: 100%;
	}
	.filter-field label {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
	}
	.filter-field select {
		width: 100%;
		min-width: 0;
		max-width: 100%;
		min-height: var(--control-h);
		font-size: var(--fs-body);
		text-overflow: ellipsis;
	}
	.filter-submit {
		display: flex;
		align-items: flex-end;
	}
	.star-toggle {
		min-height: var(--control-h);
		max-width: 100%;
		white-space: normal;
		background: var(--next-gold);
		color: var(--next-on-gold);
		border: 1px solid var(--border-strong);
		box-shadow: none;
		background-image: none;
	}
	.star-toggle:hover {
		background: var(--next-gold);
		color: var(--next-on-gold);
		border-color: var(--text-strong);
	}
	.star-toggle[aria-pressed='true'] {
		background: var(--next-gold);
		border: 2px solid var(--text-strong);
		box-shadow: none;
	}
	.add-wrap {
		display: inline-flex;
		align-items: flex-start;
		max-width: 100%;
	}
	@media (min-width: 700px) {
		.add-wrap {
			margin-inline-start: auto;
		}
	}
	.active-line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.active-words {
		font-size: var(--fs-body);
		font-weight: 600;
		color: var(--text);
	}
	@media (max-width: 699px) {
		.search-wrap {
			flex: 1 1 100%;
		}
		.filter-trigger,
		.star-toggle {
			font-size: var(--fs-label);
			padding: var(--space-1) var(--space-2);
		}
		.filters-box[open] {
			flex: 1 1 100%;
		}
		.filter-field {
			flex: 1 1 100%;
		}
	}
</style>
