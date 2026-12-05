<script lang="ts">
	import Button from './Button.svelte';
	import { phoneWords } from '../schedule/dates';
	import { contactFlags } from '../schedule/fit';

	/** How to reach a person: their phone and email with Call, Text and Email, or what is missing, in red. */
	let { phone, email, name }: { phone: string | null; email: string | null; name: string } = $props();
	const flags = $derived(contactFlags(phone, email));
	const digits = $derived((phone ?? '').replace(/\D/g, ''));
</script>

<div class="reach" aria-label={`How to reach ${name}`}>
	{#if flags.phoneMissing}
		<span class="pill act">Phone missing</span>
	{:else}
		<span class="phone">{phoneWords(phone)}</span>
		{#if flags.phoneCheck}<span class="pill act">Check number</span>{/if}
		<Button variant="row" href={`tel:${digits}`}>Call</Button>
		<Button variant="row" href={`sms:${digits}`}>Text</Button>
	{/if}
	{#if flags.emailMissing}
		<span class="pill act">Email missing</span>
	{:else}
		<Button variant="row" href={`mailto:${encodeURIComponent((email ?? '').trim())}`}>Email</Button>
	{/if}
</div>

<style>
	.reach {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.phone {
		white-space: nowrap;
	}
</style>
