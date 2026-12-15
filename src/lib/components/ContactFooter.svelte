<script lang="ts">
	// C5, mockup 7 (Dennis, 2026-12-12): who to ask, at the foot of every volunteer
	// page and in the page head of scheduling and sign-up entry pages (Dom, 2026-12-15).
	// Email is a plain link (minimum control height); name and title added at Dennis's ask
	// (2026-12-13 call). Text or call is plain text, not a link: Windows has no handler for sms: and tel: (Dom, 2026-12-15).
	import { CONTACT, type Contact } from '../schedule/contact';

	let { contact = CONTACT, place = 'foot' }: { contact?: Contact; place?: 'head' | 'foot' } = $props();
	const ask = $derived(
		contact.fullName ? (contact.title ? `${contact.fullName}, ${contact.title}` : contact.fullName) : null
	);
</script>

<svelte:element
	this={place === 'head' ? 'aside' : 'footer'}
	class="contact"
	class:contact-head={place === 'head'}
	aria-label={place === 'head' ? 'Contact' : undefined}
>
	{#if ask}
		<span>Questions? Ask {ask}.</span>
		{#if contact.email || contact.phone}
			{' '}<span class="reach">
				{#if contact.email}<span>Email <a href={`mailto:${contact.email}`}>{contact.email}</a>.</span>{/if}
				{#if contact.email && contact.phone}{' '}{/if}
				{#if contact.phone}<span>Text or call {contact.phone}.</span>{/if}
			</span>
		{/if}
	{:else if contact.email && contact.phone}
		<span>Questions? Email <a href={`mailto:${contact.email}`}>{contact.email}</a>.</span>{' '}
		<span>Text or call {contact.phone}.</span>
	{:else if contact.email}
		<span>Questions? Email <a href={`mailto:${contact.email}`}>{contact.email}</a>.</span>
	{:else if contact.phone}
		<span>Questions? Text or call {contact.phone}.</span>
	{:else}
		<span>Questions? Ask {contact.name}.</span>
	{/if}
</svelte:element>

<style>
	.contact {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 var(--space-2);
		max-width: var(--public-max, 36rem);
		margin: var(--space-6) auto 0;
		padding: var(--space-3) var(--gutter) var(--space-4);
		border-top: 1px solid var(--rule);
		font-size: var(--fs-body);
		color: var(--text-muted);
	}
	.reach {
		display: contents;
	}
	.contact.contact-head {
		flex-direction: column;
		flex-wrap: nowrap;
		align-items: flex-start;
		justify-content: flex-start;
		gap: 0;
		max-width: none;
		margin: 0;
		padding: var(--space-2) var(--space-3);
		background: var(--surface-raised);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		font-size: var(--fs-body);
		line-height: var(--lh-body);
		color: var(--text-muted);
	}
	.contact.contact-head .reach {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 var(--space-2);
	}
	@media (prefers-contrast: more), (forced-colors: active), print {
		.contact.contact-head {
			border-color: var(--border-strong);
		}
	}
	.contact a {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		color: var(--link);
	}
</style>
