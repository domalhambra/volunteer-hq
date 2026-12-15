<script lang="ts">
	// C5, mockup 7 (Dennis, 2026-12-12): who to ask, at the foot of every volunteer
	// page. Email, text or call: plain links, body size in the muted colour, each
	// link 36px tall to tap. Name and title added at Dennis's ask (2026-12-13 call).
	import { CONTACT, type Contact } from '../schedule/contact';

	let { contact = CONTACT }: { contact?: Contact } = $props();
	const ask = $derived(
		contact.fullName ? (contact.title ? `${contact.fullName}, ${contact.title}` : contact.fullName) : null
	);
</script>

<footer class="contact">
	{#if ask}
		<span>Questions? Ask {ask}.</span>
		{#if contact.email}<span>Email <a href={`mailto:${contact.email}`}>{contact.email}</a>.</span>{/if}
		{#if contact.phone && contact.dial}<span><a href={`sms:${contact.dial}`}>Text</a> or <a href={`tel:${contact.dial}`}>call {contact.phone}</a>.</span>{/if}
	{:else if contact.email && contact.phone && contact.dial}
		<span>Questions? Email <a href={`mailto:${contact.email}`}>{contact.email}</a>.</span>
		<span><a href={`sms:${contact.dial}`}>Text</a> or <a href={`tel:${contact.dial}`}>call {contact.phone}</a>.</span>
	{:else if contact.email}
		<span>Questions? Email <a href={`mailto:${contact.email}`}>{contact.email}</a>.</span>
	{:else if contact.phone && contact.dial}
		<span>Questions? <a href={`sms:${contact.dial}`}>Text</a> or <a href={`tel:${contact.dial}`}>call {contact.phone}</a>.</span>
	{:else}
		<span>Questions? Ask {contact.name}.</span>
	{/if}
</footer>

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
	.contact a {
		display: inline-flex;
		align-items: center;
		min-height: 36px;
		color: var(--link);
	}
</style>
