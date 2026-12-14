<script lang="ts">
	// C5, mockup 7 (Dennis, 2026-12-12): who to ask, at the foot of every volunteer
	// page. Email, text or call: plain links, body size in the muted colour, each
	// link 36px tall to tap. Name and title added at Dennis's ask (2026-12-13 call).
	import { CONTACT } from '../schedule/contact';
</script>

<footer class="contact">
	<span>Questions? Ask {CONTACT.fullName}, {CONTACT.title}.</span>
	<span>Email <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>.</span>
	<span><a href={`sms:${CONTACT.dial}`}>Text</a> or <a href={`tel:${CONTACT.dial}`}>call {CONTACT.phone}</a>.</span>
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
