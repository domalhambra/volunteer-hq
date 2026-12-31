<script lang="ts">
	/**
	 * Searchable volunteer list for See As a Volunteer (used on `/next/as` and
	 * inside the "See Someone Else" dropdown of `RoleBand.svelte`). Works with
	 * plain GET search without JavaScript and filters live with JavaScript.
	 */
	import type { PickerItem } from '../../server/next/as';

	let {
		items,
		initialQuery = '',
		searchId = 'see-as-search',
		formAction = '/next/as',
		inBand = false
	}: {
		items: PickerItem[];
		initialQuery?: string;
		searchId?: string;
		formAction?: string;
		inBand?: boolean;
	} = $props();

	let typed = $state<string | null>(null);
	const query = $derived(typed !== null ? typed : initialQuery);

	const filtered = $derived.by(() => {
		const q = query.trim().toLowerCase();
		if (!q) return items;
		return items.filter(
			(it) => it.name.toLowerCase().includes(q) || it.sub.toLowerCase().includes(q)
		);
	});
</script>

<div class="see-as-panel" class:see-as-in-band={inBand}>
	<form method="GET" action={formAction} class="see-as-search-row" onsubmit={(e) => e.preventDefault()}>
		<label class="sr" for={searchId}>Find a Volunteer by Name</label>
		<input
			id={searchId}
			name="q"
			type="search"
			placeholder="Find someone by name"
			autocomplete="off"
			value={query}
			oninput={(e) => (typed = e.currentTarget.value)}
		/>
		<noscript>
			<button type="submit" class="key next-key search-btn">Find</button>
		</noscript>
	</form>

	<ul class="see-as-list">
		{#each filtered as it (it.key)}
			<li>
				<a class="key see-as-item-btn" href={it.href}>
					<span class="see-as-item-name">{it.name}</span>
					<span class="see-as-item-sub">{it.sub}</span>
				</a>
			</li>
		{:else}
			<li class="see-as-empty">Nobody matches that name.</li>
		{/each}
	</ul>
</div>

<style>
	.see-as-panel {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		background: var(--surface);
		color: var(--text);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		max-width: 45rem;
	}
	.see-as-in-band {
		margin-top: var(--space-2);
		max-width: 45rem;
	}
	.see-as-search-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.see-as-search-row input {
		flex: 1 1 14rem;
		width: 100%;
	}
	.search-btn {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
	}
	.see-as-list {
		list-style: none;
		margin: 0;
		padding: 0;
		max-height: 22rem;
		overflow-y: auto;
		border-top: 1px solid var(--next-row);
	}
	.see-as-item-btn {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		justify-content: start;
		justify-items: start;
		gap: var(--space-1);
		width: 100%;
		padding: var(--space-3) var(--space-2);
		color: var(--text);
		background: transparent;
		border: 0;
		border-bottom: 1px solid var(--next-row);
		border-radius: 0;
		box-shadow: none;
		font-weight: 400;
		text-align: start;
		text-decoration: none;
	}
	.see-as-item-btn:hover {
		background: var(--surface-raised);
		color: var(--text);
		text-decoration: none;
	}
	.see-as-item-name {
		font-size: var(--fs-body);
		font-weight: 600;
		color: var(--text);
	}
	.see-as-item-sub {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.see-as-empty {
		padding: var(--space-3) var(--space-2);
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
</style>
