<script lang="ts">
	/**
	 * The strip of new VHQ signups at the top of every organizer page, right
	 * under the trial strip. Each volunteer's name opens their facts inline
	 * with the shared settle motion (or links directly to their profile without
	 * JavaScript). "Close" hides the strip for the rest of the day via a cookie.
	 */
	import { tick } from 'svelte';
	import Facts from '../Facts.svelte';
	import { collapseRow } from './rows';
	import { settlePanel } from './settle';
	import { SIGNUPS_COOKIE, type NewSignupItem } from './signups';

	let {
		items,
		today,
		path
	}: {
		items: NewSignupItem[];
		today: string;
		path: string;
	} = $props();

	let dismissed = $state(false);
	let openKey = $state<string | null>(null);
	let stripEl = $state<HTMLElement | null>(null);
	let cardEl = $state<HTMLElement | null>(null);
	let lastTrigger: HTMLElement | null = null;
	let stopPanel: (() => void) | null = null;

	const openItem = $derived(items.find((x) => x.who.key === openKey) ?? null);
	const possessive = (name: string) => (/s$/i.test(name) ? `${name}’` : `${name}’s`);

	async function togglePerson(e: MouseEvent, item: NewSignupItem) {
		e.preventDefault();
		lastTrigger = e.currentTarget as HTMLElement;
		if (openKey === item.who.key) {
			stopPanel?.();
			stopPanel = null;
			openKey = null;
			return;
		}
		openKey = item.who.key;
		await tick();
		stopPanel?.();
		stopPanel = cardEl ? settlePanel(cardEl, lastTrigger) : null;
	}

	function closeCard() {
		stopPanel?.();
		stopPanel = null;
		openKey = null;
		lastTrigger?.focus({ preventScroll: true });
	}

	async function closeStrip(e: SubmitEvent) {
		e.preventDefault();
		document.cookie = `${SIGNUPS_COOKIE}=${encodeURIComponent(today)}; path=/next; max-age=86400; SameSite=Lax`;
		stopPanel?.();
		stopPanel = null;
		openKey = null;
		if (stripEl) await collapseRow(stripEl);
		dismissed = true;
	}

	function onKeyDown(e: KeyboardEvent) {
		if (e.key === 'Escape' && openKey) {
			e.preventDefault();
			closeCard();
		}
	}
</script>

<svelte:window onkeydown={onKeyDown} />

{#if !dismissed && items.length > 0}
	<section class="signup-strip" aria-label="New VHQ Signups" bind:this={stripEl}>
		<div class="wrap signup-inner">
			<p class="signup-text">
				{#if items.length === 1}
					<b>New VHQ signup: </b>
					<a
						class="signup-link"
						href={items[0].who.href}
						aria-expanded={openKey === items[0].who.key ? 'true' : 'false'}
						onclick={(e) => togglePerson(e, items[0])}
					>{items[0].who.name}<span class="signup-arrow" aria-hidden="true"></span></a>.
				{:else}
					<b>{items.length} new VHQ signups: </b>
					{#each items as item, i (item.who.key)}
						{#if i > 0}{#if i === items.length - 1}{' and '}{:else}{', '}{/if}{/if}<a
							class="signup-link"
							href={item.who.href}
							aria-expanded={openKey === item.who.key ? 'true' : 'false'}
							onclick={(e) => togglePerson(e, item)}
						>{item.who.name}<span class="signup-arrow" aria-hidden="true"></span></a>{/each}.
				{/if}
			</p>
			<form class="signup-form" method="GET" action={path} onsubmit={closeStrip}>
				<input type="hidden" name="closeSignups" value="1" />
				<button type="submit" class="key next-key signup-close" aria-label="Close the Notice About New VHQ Signups">
					Close
				</button>
			</form>
		</div>

		{#if openItem}
			<div class="wrap signup-slot">
				<div class="signup-card" bind:this={cardEl}>
					<div class="signup-card-head">
						<h2 class="signup-card-name">{openItem.who.name}</h2>
						<div class="signup-card-acts">
							<a class="key next-key" href={openItem.who.href}>Open {possessive(openItem.who.name)} Page</a>
							<button type="button" class="key next-key" onclick={closeCard}>Close</button>
						</div>
					</div>
					<div class="signup-contact">
						{#if openItem.who.phone}
							<a href={`tel:${openItem.who.phone.replace(/[^+\d]/g, '')}`}>{openItem.who.phone}</a>
						{:else}
							<span class="quiet">No phone number</span>
						{/if}
						{#if openItem.who.email}
							<a href={`mailto:${openItem.who.email}`}>{openItem.who.email}</a>
						{:else}
							<span class="quiet">No email address</span>
						{/if}
					</div>
					{#if openItem.facts.length > 0}
						<Facts facts={openItem.facts} />
					{/if}
					{#if openItem.wards || openItem.canWork}
						<p class="signup-meta">
							{#if openItem.wards}<span>{openItem.wards}</span>{/if}
							{#if openItem.wards && openItem.canWork}<span aria-hidden="true"> · </span>{/if}
							{#if openItem.canWork}<span>Can work: {openItem.canWork}</span>{/if}
						</p>
					{/if}
					{#if openItem.note}
						<div class="signup-note">
							<p class="signup-note-from">{openItem.note.from}</p>
							<p>{openItem.note.text}</p>
						</div>
					{/if}
				</div>
			</div>
		{/if}
	</section>
{/if}

<style>
	.signup-strip {
		background: var(--next-sand);
		color: var(--text);
		border-bottom: 1px solid var(--border);
	}
	.signup-inner {
		display: flex;
		flex-wrap: nowrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--space-4);
		padding-block: var(--space-2);
	}
	.signup-text {
		font-size: var(--fs-label);
		color: var(--text);
		min-width: 0;
	}
	.signup-text a.signup-link {
		color: inherit;
		font-weight: 600;
	}
	.signup-arrow {
		display: inline-block;
		vertical-align: middle;
		margin-inline-start: var(--space-1);
		width: 0;
		height: 0;
		border: 4px solid transparent;
		border-top: 5px solid currentColor;
		border-bottom: 0;
	}
	.signup-link[aria-expanded='true'] .signup-arrow {
		transform: rotate(180deg);
	}
	.signup-form {
		flex: none;
	}
	.signup-close {
		min-height: var(--control-min);
		flex: none;
		white-space: nowrap;
	}
	.signup-slot {
		padding-bottom: var(--space-3);
	}
	.signup-card {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		max-width: 44rem;
	}
	.signup-card-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	.signup-card-name {
		font-size: var(--fs-h2);
		line-height: var(--lh-tight);
		color: var(--text);
	}
	.signup-card-acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.signup-contact {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-4);
	}
	.signup-meta {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.signup-note {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-2) var(--space-3);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius-key);
	}
	.signup-note-from {
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
</style>
