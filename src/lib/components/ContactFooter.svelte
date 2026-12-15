<script lang="ts">
	// C5, mockup 7 (Dennis, 2026-12-12): who to ask, at the foot of every volunteer
	// page. Email, text or call: plain links, body size in the muted colour, each
	// link 36px tall to tap. Name and title added at Dennis's ask (2026-12-13 call).
	// Text or call is plain text, not a link: Windows has no handler for sms: and tel: (Dom, 2026-12-15).
	// The same line also sits at the top of every volunteer page, under the bar (Dom, 2026-12-15).
	import { CONTACT, type Contact } from '../schedule/contact';

	let { contact = CONTACT, place = 'foot' }: { contact?: Contact; place?: 'top' | 'foot' } = $props();
	const ask = $derived(
		contact.fullName ? (contact.title ? `${contact.fullName}, ${contact.title}` : contact.fullName) : null
	);
</script>

<svelte:element this={place === 'top' ? 'aside' : 'footer'} class="contact" class:top={place === 'top'} aria-label={place === 'top' ? 'Contact' : undefined}>
	{#if ask}
		<span>Questions? Ask {ask}.</span>
		{#if contact.email}<span>Email <a href={`mailto:${contact.email}`}>{contact.email}</a>.</span>{/if}
		{#if contact.phone}<span>Text or call {contact.phone}.</span>{/if}
	{:else if contact.email && contact.phone}
		<span>Questions? Email <a href={`mailto:${contact.email}`}>{contact.email}</a>.</span>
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
		max-width: 36rem;
		margin: var(--space-6) auto 0;
		padding: var(--space-3) var(--gutter) var(--space-4);
		border-top: 1px solid var(--rule);
		font-size: var(--fs-body);
		color: var(--text-muted);
	}
	.contact.top {
		margin: 0 auto;
		padding: var(--space-2) var(--gutter);
		border-top: 0;
		border-bottom: 1px solid var(--rule);
	}
	.contact a {
		display: inline-flex;
		align-items: center;
		min-height: 36px;
		color: var(--link);
	}
</style>
