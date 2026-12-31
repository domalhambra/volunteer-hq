<script lang="ts">
	import { tick } from 'svelte';
	import { browser } from '$app/env';
	import { goto } from '$app/navigation';
	import { settlePanel } from './motion';
	import SaveForm from './SaveForm.svelte';
	import type { Saved } from './saves';

	type PersonMatch = {
		key: string;
		name: string;
		href: string;
		by: 'phone' | 'email' | 'both';
	};

	let { standalone = false }: { standalone?: boolean } = $props();

	let open = $state(false);
	let alignLeft = $state(false);
	let name = $state('');
	let phone = $state('');
	let email = $state('');
	let wantBook = $state(false);
	let matches = $state<PersonMatch[]>([]);
	let adderEl = $state<HTMLDivElement | null>(null);
	let triggerEl = $state<HTMLAnchorElement | null>(null);
	let panelEl = $state<HTMLDivElement | null>(null);
	let nameInput = $state<HTMLInputElement | null>(null);
	let stopSettle: (() => void) | null = null;

	const possessive = (n: string) => (/s$/i.test(n) ? `${n}’` : `${n}’s`);
	const trimmedName = $derived(name.trim());
	const hasReach = $derived(phone.trim().length > 0 || email.trim().length > 0);
	const ready = $derived(trimmedName.length > 0 && hasReach);
	const addLabel = $derived(trimmedName ? `Add ${trimmedName}` : 'Add Person');
	const bookLabel = $derived(
		trimmedName ? `Add ${trimmedName} and Book a Shift` : 'Add Person and Book a Shift'
	);

	async function openCard(e: MouseEvent) {
		e.preventDefault();
		e.stopPropagation();
		const fromBtn = triggerEl;
		const triggerRect = fromBtn?.getBoundingClientRect();
		const panelW = Math.min(544, window.innerWidth - 32);
		alignLeft = Boolean(triggerRect && triggerRect.right - panelW < 16);
		open = true;
		await tick();
		stopSettle?.();
		stopSettle = panelEl ? settlePanel(panelEl, fromBtn) : null;
		nameInput?.focus({ preventScroll: true });
	}

	async function closeCard(restoreFocus = true) {
		stopSettle?.();
		stopSettle = null;
		open = false;
		if (restoreFocus) {
			await tick();
			triggerEl?.focus({ preventScroll: true });
		}
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (!standalone && open && e.key === 'Escape') {
			e.preventDefault();
			closeCard(true);
		}
	}

	function handleWindowClick(e: MouseEvent) {
		if (standalone || !open) return;
		const target = e.target as Node | null;
		if (!target || !target.isConnected) return;
		if (adderEl && !adderEl.contains(target)) {
			closeCard(false);
		}
	}

	function handleSubmitCapture(e: SubmitEvent) {
		const submitter = e.submitter as HTMLElement | null;
		wantBook = submitter?.dataset.intent === 'book';
	}

	function handleSaved(done: Saved) {
		if (!done.ok) return;
		if (wantBook && done.person) {
			goto(`/next/people/${encodeURIComponent(done.person)}/book`);
			return;
		}
		name = '';
		phone = '';
		email = '';
		matches = [];
	}

	function matchLine(m: PersonMatch): string {
		if (m.by === 'both') return `${m.name} is already listed with ${phone.trim()} and ${email.trim()}.`;
		if (m.by === 'phone') return `${m.name} is already listed with ${phone.trim()}.`;
		return `${m.name} is already listed with ${email.trim()}.`;
	}

	$effect(() => {
		if (!browser || (!standalone && !open)) return;
		const p = phone.trim();
		const em = email.trim();
		const phoneDigits = p.replace(/\D/g, '');
		const checkPhone = phoneDigits.length >= 10;
		const checkEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em);
		if (!checkPhone && !checkEmail) {
			matches = [];
			return;
		}
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			try {
				// In the body: a phone number or an email address never goes in a web address.
				const res = await fetch('/next/people/match', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ phone: checkPhone ? p : '', email: checkEmail ? em : '' }),
					signal: controller.signal
				});
				if (!res.ok) return;
				const body = (await res.json()) as { matches?: PersonMatch[] };
				matches = body.matches ?? [];
			} catch {
				// Aborted or offline: keep current form usable.
			}
		}, 150);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	});
</script>

<svelte:window onkeydown={handleKeyDown} onclick={handleWindowClick} />

<div class="adder" class:is-standalone={standalone} class:is-open={standalone || open} bind:this={adderEl}>
	{#if !standalone && !open}
		<a
			class="key next-primary add-trigger"
			href="/next/people/add"
			aria-expanded="false"
			bind:this={triggerEl}
			onclick={openCard}
		>
			Add a Person
		</a>
	{:else}
		{#if !standalone}
			<span class="key next-primary add-trigger adder-hold" aria-hidden="true">Add a Person</span>
		{/if}
		<div class="adder-panel" class:align-left={alignLeft} bind:this={panelEl}>
			<div class="adder-head">
				{#if !standalone}
					<h2>Add a Person</h2>
					<button type="button" class="key next-key" onclick={() => closeCard(true)}>Close</button>
				{/if}
			</div>

			<div class="add-form" onsubmitcapture={handleSubmitCapture}>
				<SaveForm
					save="addPerson"
					label={addLabel}
					disabled={browser && !ready}
					onsaved={handleSaved}
				>
					<div class="add-fields">
						<div class="add-field">
							<label for="add-person-name">Full Name</label>
							<input
								id="add-person-name"
								type="text"
								name="name"
								required
								autocomplete="off"
								bind:this={nameInput}
								bind:value={name}
							/>
						</div>

						<div class="add-row">
							<div class="add-field">
								<label for="add-person-phone">Phone Number</label>
								<input
									id="add-person-phone"
									type="tel"
									name="phone"
									autocomplete="off"
									bind:value={phone}
								/>
							</div>

							<div class="add-field">
								<label for="add-person-email">Email Address</label>
								<input
									id="add-person-email"
									type="email"
									name="email"
									autocomplete="off"
									bind:value={email}
								/>
							</div>
						</div>

						<p class="add-hint">Enter a full name and a phone number or email address.</p>

						{#if matches.length > 0}
							<div class="match-box" role="status">
								<p class="match-title">Already in People</p>
								<ul class="match-list">
									{#each matches as m (m.key)}
										<li class="match-item">
											<span>{matchLine(m)}</span>
											<a href={m.href}>Open {possessive(m.name)} Profile</a>
										</li>
									{/each}
								</ul>
							</div>
						{/if}
					</div>

					<button
						type="submit"
						name="then"
						value="book"
						data-intent="book"
						class="key next-primary book-btn"
						disabled={browser && !ready}
					>
						{bookLabel}
					</button>
				</SaveForm>
			</div>
		</div>
	{/if}
</div>

<style>
	.adder {
		position: relative;
		max-width: 100%;
	}
	.add-trigger {
		white-space: nowrap;
	}
	.adder-hold {
		visibility: hidden;
		pointer-events: none;
	}
	.adder-panel {
		position: absolute;
		top: 0;
		right: 0;
		z-index: 40;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
		background: var(--surface);
		border: 2px solid var(--text-strong);
		border-radius: var(--radius);
		width: min(34rem, calc(100vw - var(--gutter) * 2));
		max-width: calc(100vw - var(--gutter) * 2);
	}
	.adder-panel.align-left {
		left: 0;
		right: auto;
	}
	.adder.is-standalone .adder-panel {
		position: static;
		border-width: 1px;
		border-color: var(--border);
		width: min(36rem, 100%);
		max-width: 100%;
	}
	.adder-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--space-4);
	}
	.adder-head:empty {
		display: none;
	}
	.add-form :global(.save) {
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.add-fields {
		flex: 1 1 100%;
		order: 1;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
	}
	.add-form :global(.save > button.next-key) {
		order: 2;
	}
	.book-btn {
		order: 3;
	}
	.add-row {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-3);
	}
	@media (max-width: 699px) {
		.adder:not(.is-standalone) {
			position: static;
		}
		.adder:not(.is-standalone) .adder-panel {
			left: 0;
			right: 0;
			width: auto;
			max-width: 100%;
		}
	}
	@media (max-width: 559px) {
		.add-row {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.add-field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}
	.add-field label {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-strong);
	}
	.add-field input {
		width: 100%;
	}
	.add-hint {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.match-box {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		background: var(--limonite-wash);
		color: var(--limonite-ink);
		border-left: 3px solid var(--limonite-fill);
		border-radius: var(--radius-key);
	}
	.match-title {
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.match-list {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.match-item {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-3);
	}
</style>
