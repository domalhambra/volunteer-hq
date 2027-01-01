<script lang="ts">
	/**
	 * Organizers-only "Test Addresses" section on `/next/settings`.
	 * Add, edit, remove, and save up to 20 test addresses stored in the hidden
	 * `Test emails` tab. Works with JavaScript (dynamic rows + enhance) and
	 * without JavaScript (extra blank rows + standard POST redirect with flash).
	 */
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import type { SaveTestAddressesResult, TestEmailClientState } from '../../server/next/testEmails';

	const MAX_ROWS = 20;

	let {
		state: initialState
	}: {
		state: TestEmailClientState;
	} = $props();

	type RowDraft = { id: number; name: string; address: string };
	let nextRowId = 1;
	const toDrafts = (list: { name: string; address: string }[]): RowDraft[] =>
		list.map((item) => ({ id: nextRowId++, name: item.name, address: item.address }));

	let jsReady = $state(false);
	let busy = $state(false);
	let savedWords = $state('');
	let errorWords = $state('');
	// svelte-ignore state_referenced_locally
	let rows = $state<RowDraft[]>(initialState.ok ? toDrafts(initialState.list) : []);

	// Keep rows synced when initialState updates (e.g., after invalidateAll).
	$effect(() => {
		if (initialState.ok) {
			rows = toDrafts(initialState.list);
		}
	});

	onMount(() => {
		jsReady = true;
	});

	const back = $derived(page.url.pathname + page.url.search);

	// Without JS, show existing rows plus up to 3 blank rows (capped at 20 total).
	const noJsBlankCount = $derived(
		initialState.ok ? Math.min(3, Math.max(0, MAX_ROWS - initialState.list.length)) : 0
	);

	function addRow() {
		if (rows.length >= MAX_ROWS) return;
		savedWords = '';
		errorWords = '';
		rows = [...rows, { id: nextRowId++, name: '', address: '' }];
	}

	function removeRow(id: number) {
		savedWords = '';
		errorWords = '';
		rows = rows.filter((r) => r.id !== id);
	}

	const sendSave = () => () => {
		busy = true;
		savedWords = '';
		errorWords = '';
		return async ({ result }: { result: { type: string; data?: unknown } }) => {
			busy = false;
			const said =
				result.type === 'success'
					? (result.data as SaveTestAddressesResult)
					: ({
							ok: false,
							why: 'Not saved. Check the connection, then press Save Test Addresses again.'
						} as const);
			if (!said.ok) {
				errorWords = said.why;
				return;
			}
			savedWords = said.words;
			rows = toDrafts(said.list);
			await invalidateAll();
		};
	};
</script>

<section class="set-group" id="test-addresses" aria-labelledby="group-test-addresses">
	<div class="set-group-head">
		<h2 id="group-test-addresses">Test Addresses</h2>
		<p class="quiet">Test emails can only go to these addresses.</p>
	</div>

	<div class="set-rows">
		{#if !initialState.ok}
			<p class="test-addr-note" role="status">{initialState.why}</p>
		{:else}
			<form
				class="test-addr-form"
				method="POST"
				action="/next/settings?/testAddresses"
				use:enhance={sendSave()}
			>
				<input type="hidden" name="back" value={back} />

				<div class="test-addr-list">
					{#if jsReady}
						{#each rows as row, i (row.id)}
							<div class="test-addr-row">
								<div class="field-stack">
									<label class="field-lbl" for="test-name-{row.id}">Name {i + 1}</label>
									<input
										id="test-name-{row.id}"
										class="input-words"
										type="text"
										name="test_name"
										maxlength="120"
										autocomplete="off"
										bind:value={row.name}
									/>
								</div>
								<div class="field-stack">
									<label class="field-lbl" for="test-addr-{row.id}">Email Address {i + 1}</label>
									<input
										id="test-addr-{row.id}"
										class="input-words"
										type="email"
										name="test_address"
										maxlength="200"
										autocomplete="off"
										bind:value={row.address}
									/>
								</div>
								<div class="test-addr-rm-wrap">
									<button
										type="button"
										class="key next-key test-addr-btn"
										onclick={() => removeRow(row.id)}
									>
										Remove
									</button>
								</div>
							</div>
						{:else}
							<p class="quiet test-addr-empty">No test addresses yet.</p>
						{/each}
					{:else}
						{#each initialState.list as item, i (i)}
							<div class="test-addr-row">
								<div class="field-stack">
									<label class="field-lbl" for="test-name-nojs-{i}">Name {i + 1}</label>
									<input
										id="test-name-nojs-{i}"
										class="input-words"
										type="text"
										name="test_name"
										maxlength="120"
										autocomplete="off"
										value={item.name}
									/>
								</div>
								<div class="field-stack">
									<label class="field-lbl" for="test-addr-nojs-{i}">Email Address {i + 1}</label>
									<input
										id="test-addr-nojs-{i}"
										class="input-words"
										type="email"
										name="test_address"
										maxlength="200"
										autocomplete="off"
										value={item.address}
									/>
								</div>
							</div>
						{/each}
						{#each Array.from({ length: noJsBlankCount }, (_, j) => j) as j (j)}
							{@const idx = initialState.list.length + j}
							<div class="test-addr-row">
								<div class="field-stack">
									<label class="field-lbl" for="test-name-nojs-add-{idx}">Name {idx + 1}</label>
									<input
										id="test-name-nojs-add-{idx}"
										class="input-words"
										type="text"
										name="test_name"
										maxlength="120"
										autocomplete="off"
										value=""
									/>
								</div>
								<div class="field-stack">
									<label class="field-lbl" for="test-addr-nojs-add-{idx}">Email Address {idx + 1}</label>
									<input
										id="test-addr-nojs-add-{idx}"
										class="input-words"
										type="email"
										name="test_address"
										maxlength="200"
										autocomplete="off"
										value=""
									/>
								</div>
							</div>
						{/each}
					{/if}
				</div>

				{#if errorWords}
					<p class="test-addr-err" role="alert">{errorWords}</p>
				{/if}

				{#if savedWords}
					<p class="test-addr-saved" role="status">{savedWords}</p>
				{/if}

				<div class="test-addr-acts">
					{#if jsReady && rows.length < MAX_ROWS}
						<button type="button" class="key next-key test-addr-btn" onclick={addRow}>
							Add Test Address
						</button>
					{/if}
					<button
						type="submit"
						class="key next-primary test-addr-btn"
						disabled={busy}
						aria-busy={busy}
					>
						Save Test Addresses
					</button>
				</div>
			</form>
		{/if}
	</div>
</section>

<style>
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
	.test-addr-note {
		margin: 0;
		font-size: var(--fs-body);
		color: var(--text);
	}
	.test-addr-form {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		width: 100%;
		min-width: 0;
	}
	.test-addr-list {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		width: 100%;
	}
	.test-addr-row {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-3);
		border-top: 1px solid var(--next-row);
		width: 100%;
	}
	.test-addr-row:first-child {
		padding-top: 0;
		border-top: 0;
	}
	.field-stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}
	.field-lbl {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
	}
	.input-words {
		width: 100%;
		min-width: 0;
	}
	.test-addr-rm-wrap {
		display: flex;
		align-items: flex-end;
	}
	.test-addr-empty {
		margin: 0;
		font-size: var(--fs-body);
	}
	.test-addr-acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.test-addr-btn {
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
	}
	.test-addr-err {
		margin: 0;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--danger);
	}
	.test-addr-saved {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-key);
		background: var(--next-sand);
		color: var(--next-on-sand);
		font-size: var(--fs-label);
		font-weight: 600;
	}
	@media (min-width: 680px) {
		.test-addr-row {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr) auto;
			align-items: end;
		}
	}
	@media (min-width: 1000px) {
		.set-group {
			grid-template-columns: 16rem minmax(0, 56rem);
			max-width: 75rem;
		}
	}
</style>
