<script lang="ts">
	// B2 and C1 (Dennis, 2026-12-12): the big Call key with the number on it, then
	// Text. Plain links (`tel:` and `sms:`), so they work without script. Used where
	// a shift starts within the hour and sheets cannot reach anyone online.
	import { CONTACT, type Contact } from '../schedule/contact';

	let { contact = CONTACT }: { contact?: Contact } = $props();
</script>

{#if contact.phone && contact.dial}
	<a class="key key-action call" href={`tel:${contact.dial}`}>
		<span class="who">Call {contact.name}</span>
		<span class="num">{contact.phone}</span>
	</a>
	<a class="key key-action text" href={`sms:${contact.dial}`}>Text {contact.name}</a>
{:else if contact.email}
	<a class="key key-action call" href={`mailto:${contact.email}`}>
		<span class="who">Email {contact.name}</span>
		<span class="num">{contact.email}</span>
	</a>
{/if}

<style>
	.call,
	.text {
		width: 100%;
		justify-content: flex-start;
		text-decoration: none;
	}
	.call {
		flex-direction: column;
		align-items: flex-start;
		gap: 0;
		min-height: 56px;
		padding-top: var(--space-1);
		padding-bottom: var(--space-1);
		line-height: 1.15;
	}
	.who {
		font-weight: 700;
	}
	.num {
		font-size: var(--fs-h2);
		font-weight: 700;
	}
</style>
