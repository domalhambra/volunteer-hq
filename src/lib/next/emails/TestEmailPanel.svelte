<script lang="ts">
	/**
	 * Inline "Send a Test" panel beside "Save the Email" on `/next/emails/[key]`.
	 * Opens in place with the shared `settle` spring, works with unsaved wording,
	 * polls `/next/emails/test?id=` every 20 seconds for up to 7 minutes only while
	 * the page is visible, and works without JavaScript via formaction POST.
	 */
	import { onDestroy, onMount } from 'svelte';
	import { settle } from '../settle';
	import type { TestEmailClientState } from '../../server/next/testEmails';

	const POLL_MS = 20_000;
	const MAX_POLL_MS = 7 * 60_000;

	let {
		emailKey,
		subjectMarks,
		bodyMarks,
		initialState,
		insideForm = false,
		wordingOk = true
	}: {
		emailKey: string;
		subjectMarks: string;
		bodyMarks: string;
		initialState: TestEmailClientState;
		/** True when rendered inside the no-JS editor <form> so submit uses formaction. */
		insideForm?: boolean;
		wordingOk?: boolean;
	} = $props();

	let jsReady = $state(false);
	// svelte-ignore state_referenced_locally
	let listState = $state<TestEmailClientState>(initialState);
	let selected = $state<string[]>([]);
	let how = $state<'Send' | 'Draft'>('Send');
	let busy = $state(false);
	let errorText = $state('');
	let statusText = $state('');
	let statusDone = $state(false);
	let activeId = $state<string | null>(null);
	let pollTimer: ReturnType<typeof setTimeout> | undefined;
	let pollStartedAt = 0;

	$effect(() => {
		listState = initialState;
	});

	function stopPolling() {
		clearTimeout(pollTimer);
		pollTimer = undefined;
	}

	async function checkStatusOnce() {
		if (!activeId) return;
		if (Date.now() - pollStartedAt >= MAX_POLL_MS) {
			stopPolling();
			activeId = null;
			statusText = 'Still waiting after seven minutes. Check the Test emails tab in the spreadsheet.';
			statusDone = true;
			return;
		}
		if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
			return;
		}
		try {
			const res = await fetch(`/next/emails/test?id=${encodeURIComponent(activeId)}`, {
				headers: { accept: 'application/json' }
			});
			if (res.ok) {
				const data = await res.json();
				if (data.ok && data.request && data.request.statusLine) {
					statusText = data.request.statusLine;
					statusDone = true;
					activeId = null;
					stopPolling();
					return;
				}
			}
		} catch {
			// Keep polling until the 7-minute limit if a transient network error happens.
		}
		if (activeId) scheduleNextPoll();
	}

	function scheduleNextPoll() {
		stopPolling();
		if (!activeId) return;
		const elapsed = Date.now() - pollStartedAt;
		if (elapsed >= MAX_POLL_MS) {
			activeId = null;
			statusText = 'Still waiting after seven minutes. Check the Test emails tab in the spreadsheet.';
			statusDone = true;
			return;
		}
		if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
			return;
		}
		const wait = Math.min(POLL_MS, MAX_POLL_MS - elapsed);
		pollTimer = setTimeout(() => {
			void checkStatusOnce();
		}, wait);
	}

	onMount(() => {
		jsReady = true;
		const onVisibility = () => {
			if (!activeId) return;
			if (document.visibilityState === 'visible') {
				void checkStatusOnce();
			} else {
				stopPolling();
			}
		};
		document.addEventListener('visibilitychange', onVisibility);
		return () => {
			document.removeEventListener('visibilitychange', onVisibility);
			stopPolling();
		};
	});

	onDestroy(() => {
		stopPolling();
	});

	/** Opening the panel tries again when the page could not read the list. */
	async function onOpen(e: Event) {
		if (!(e.currentTarget as HTMLDetailsElement).open || listState.ok || listState.missingTab) return;
		try {
			const res = await fetch('/next/emails/test', { headers: { accept: 'application/json' } });
			const data = res.ok ? await res.json() : null;
			if (data?.ok) listState = { ok: true, list: data.list };
		} catch {
			// The words already on the panel say the list could not be read.
		}
	}

	function toggleAddress(addr: string, checked: boolean) {
		errorText = '';
		if (checked) {
			if (!selected.includes(addr)) selected = [...selected, addr];
		} else {
			selected = selected.filter((a) => a !== addr);
		}
	}

	async function sendTest(ev?: SubmitEvent) {
		if (!jsReady) return;
		ev?.preventDefault();
		if (busy) return;
		errorText = '';
		if (selected.length === 0) {
			errorText = 'Choose at least one person.';
			return;
		}
		busy = true;
		stopPolling();
		activeId = null;
		statusDone = false;
		try {
			const res = await fetch('/next/emails/test', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					accept: 'application/json'
				},
				body: JSON.stringify({
					email: emailKey,
					subject: subjectMarks,
					body: bodyMarks,
					how,
					to: selected
				})
			});
			const data = await res.json().catch(() => ({
				ok: false,
				why: 'Could not reach the server. Check the connection, then try again.'
			}));
			if (!data.ok) {
				if (data.missingTab) {
					listState = { ok: false, missingTab: true, why: data.why };
				}
				errorText = data.why || 'Could not ask for a test email.';
				return;
			}
			statusText = data.message;
			statusDone = false;
			activeId = data.id;
			pollStartedAt = Date.now();
			scheduleNextPoll();
		} catch {
			errorText = 'Could not reach the server. Check the connection, then try again.';
		} finally {
			busy = false;
		}
	}

	const buttonLabel = $derived(how === 'Draft' ? 'Save Test Draft' : 'Send Test Email');
</script>

<details class="test-card" use:settle ontoggle={onOpen}>
	<summary class="key next-key test-trigger">Send a Test</summary>
	<div class="test-panel">
		{#if !listState.ok}
			<p class="test-note" role="status">{listState.why}</p>
		{:else if listState.list.length === 0}
			<p class="test-note" role="status">
				No test addresses yet.
				<a class="next-link" href="/next/settings#test-addresses">Add Test Addresses in Settings</a>
			</p>
		{:else if insideForm}
			<div class="test-body">
				<fieldset class="test-group">
					<legend class="test-legend">Send to</legend>
					{#each listState.list as person, i (person.address)}
						<label class="test-choice" for="test-to-nojs-{i}">
							<input id="test-to-nojs-{i}" type="checkbox" name="to" value={person.address} />
							<span>
								{#if person.name}<strong>{person.name}</strong> ({person.address}){:else}{person.address}{/if}
							</span>
						</label>
					{/each}
				</fieldset>

				<fieldset class="test-group">
					<legend class="test-legend">Delivery</legend>
					<label class="test-choice">
						<input type="radio" name="how" value="Send" checked />
						<span>Send</span>
					</label>
					<label class="test-choice">
						<input type="radio" name="how" value="Draft" />
						<span>Save as a Draft</span>
					</label>
				</fieldset>

				<div class="test-acts">
					<button
						type="submit"
						class="key next-primary test-submit"
						formaction="/next/emails/test"
						formnovalidate
					>
						Send Test Email
					</button>
				</div>
			</div>
		{:else}
			<form class="test-body" method="POST" action="/next/emails/test" onsubmit={sendTest}>
				<input type="hidden" name="email" value={emailKey} />
				<input type="hidden" name="subject" value={subjectMarks} />
				<input type="hidden" name="body" value={bodyMarks} />

				<fieldset class="test-group">
					<legend class="test-legend">Send to</legend>
					{#each listState.list as person, i (person.address)}
						<label class="test-choice" for="test-to-{i}">
							<input
								id="test-to-{i}"
								type="checkbox"
								name="to"
								value={person.address}
								checked={selected.includes(person.address)}
								onchange={(e) => toggleAddress(person.address, e.currentTarget.checked)}
							/>
							<span>
								{#if person.name}<strong>{person.name}</strong> ({person.address}){:else}{person.address}{/if}
							</span>
						</label>
					{/each}
				</fieldset>

				<fieldset class="test-group">
					<legend class="test-legend">Delivery</legend>
					<label class="test-choice">
						<input
							type="radio"
							name="how"
							value="Send"
							checked={how === 'Send'}
							onchange={() => (how = 'Send')}
						/>
						<span>Send</span>
					</label>
					<label class="test-choice">
						<input
							type="radio"
							name="how"
							value="Draft"
							checked={how === 'Draft'}
							onchange={() => (how = 'Draft')}
						/>
						<span>Save as a Draft</span>
					</label>
				</fieldset>

				<p class="test-help">
					Uses the wording on the page, saved or not, with a made-up volunteer’s details.
					{#if how === 'Draft'}The draft waits in the campaign’s own Gmail, under Drafts. Nobody gets an email.{/if}
				</p>

				{#if errorText}
					<p class="test-error" role="alert">{errorText}</p>
				{/if}

				{#if statusText}
					<p class="test-status" class:is-done={statusDone} role="status">{statusText}</p>
				{/if}

				<div class="test-acts">
					<button
						type="submit"
						class="key next-primary test-submit"
						disabled={busy || !wordingOk}
						aria-busy={busy}
					>
						{busy ? 'Asking…' : buttonLabel}
					</button>
				</div>
			</form>
		{/if}
	</div>
</details>

<style>
	.test-card {
		display: contents;
	}
	.test-card[open] {
		display: block;
		flex: 1 0 100%;
	}
	.test-trigger {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		list-style: none;
		width: fit-content;
	}
	.test-trigger::-webkit-details-marker {
		display: none;
	}
	.test-trigger::after {
		content: none;
		display: none;
	}
	.test-card[open] > .test-trigger {
		background: var(--surface);
		border-color: var(--text);
		box-shadow: none;
	}
	.test-panel {
		margin-top: var(--space-3);
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		max-width: 100%;
	}
	.test-note {
		margin: 0;
		font-size: var(--fs-body);
		color: var(--text);
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2);
	}
	.test-body {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		min-width: 0;
	}
	.test-group {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		border: 0;
		padding: 0;
		margin: 0;
		min-width: 0;
		width: 100%;
	}
	.test-legend {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
		margin-bottom: var(--space-1);
	}
	.test-choice {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-min);
		font-size: var(--fs-body);
		color: var(--text);
		overflow-wrap: anywhere;
		cursor: pointer;
	}
	.test-choice input {
		flex: none;
		width: 1.15em;
		height: 1.15em;
		margin: 0;
	}
	.test-help {
		margin: 0;
		max-width: 60ch;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.test-error {
		margin: 0;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--danger);
	}
	.test-status {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-key);
		background: var(--next-sand);
		color: var(--next-on-sand);
		font-size: var(--fs-body);
		font-weight: 600;
	}
	.test-acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.test-submit {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-4);
	}
</style>
