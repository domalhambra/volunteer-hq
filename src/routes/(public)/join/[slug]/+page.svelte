<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import CollectingHelp from '../../../../lib/components/CollectingHelp.svelte';
	import ContactFooter from '../../../../lib/components/ContactFooter.svelte';
	let { data, form }: PageProps = $props();
	// An outside sign-up form (the workbook's Google Form) opens in a new tab, so this page stays open
	// to come back to (Dom, 2026-12-15). The moved group's own form, /join/<slug>/new, stays in this tab.
	const newTab = (url: string) => (/^https?:\/\//i.test(url) ? { target: '_blank', rel: 'noopener noreferrer' } : {});
	// The page has three screens after the find step, each from the find's answer (spec 5, mockup "Sign-up link").
	const screen = $derived(form?.screen ?? 'find');
	const problem = $derived(form && 'error' in form ? form.error : null);
	const typed = $derived(form && 'who' in form ? (form.who ?? '') : '');
	const formAction = $derived('formAction' in data && typeof data.formAction === 'string' ? data.formAction : `/join/${data.slug}`);
</script>

<svelte:head>
	<title>Book a shift | {data.group}</title>
</svelte:head>

<main class="wrap">
	{#snippet pageHead(title: string)}
		<div class="page-head">
			<div class="head-title">
				<p class="quiet">{data.group}</p>
				<h1>{title}</h1>
			</div>
			<ContactFooter contact={data.contact} place="head" />
		</div>
	{/snippet}

	{#if screen === 'pending'}
		{@render pageHead('Thanks, we have your details')}
		<p role="status">Lea or Dennis looks at every new sign-up first, and may call you.</p>
		<p>After that, they send you your scheduling link. You book shifts there, and they get petition sheets to you.</p>
		<p class="quiet">Our emails come from a JainForDC.com address. Check your spam folder if you don't see your scheduling link or shift emails.</p>
		<p class="quiet">There is nothing else to do for now.</p>
	{:else if screen === 'shared' && form && 'ask' in form}
		{@render pageHead(form.by === 'email' ? 'More than one person uses this email' : 'More than one person uses this number')}
		{#if form.ask === 'none'}
			<p role="status">We can't tell which page is yours. Contact {data.contact.name} and we'll sort it out.</p>
			<form method="POST">
				<input type="hidden" name="who" value={typed} />
				<input type="hidden" name="retry" value="1" />
				<p><Button variant="primary">Try again</Button></p>
			</form>
		{:else}
			{#if form.ask === 'full'}
				<p role="status">Type your first and last name, the way you gave them to us.</p>
			{:else}
				<p role="status">Type your first name, so we open your page.</p>
				{#if form.tried}
					<p class="attention" role="alert">
						{form.by === 'email'
							? 'That name is not one we have for this email. Type it the way you gave it to us, or use your phone number.'
							: 'That name is not one we have for this number. Type it the way you gave it to us, or use your email.'}
					</p>
				{/if}
			{/if}
			<form method="POST" class="find">
				<input type="hidden" name="who" value={typed} />
				{#if form.ask === 'full'}
					<label for="full"><strong>Your first and last name</strong></label>
					<input id="full" type="text" name="full" autocomplete="name" required />
				{:else}
					<label for="first"><strong>Your first name</strong></label>
					<input id="first" type="text" name="first" autocomplete="given-name" required />
				{/if}
				<div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" type="text" name="website" tabindex="-1" autocomplete="off" /></div>
				<p><Button variant="primary">Continue</Button></p>
			</form>
		{/if}
	{:else if screen === 'notfound' && form && 'setupUrl' in form}
		{@render pageHead("We couldn't find you")}
		<p role="status">{typed} is not on our volunteer list.</p>
		<p>Check it and try again. If you are new, fill in the volunteer sign-up form first. An organizer then sends you your scheduling link.</p>
		<form method="POST">
			<input type="hidden" name="who" value={typed} />
			<input type="hidden" name="retry" value="1" />
			<p><Button variant="primary">Try again</Button></p>
		</form>
		{#if form.setupUrl}
			<p><a class="textlink" href={form.setupUrl} {...newTab(form.setupUrl)}>Open the volunteer sign-up form</a></p>
		{:else}
			<p>Ask your organizer for the volunteer sign-up form.</p>
		{/if}
	{:else}
		{@render pageHead('Book a shift')}
		<p>Type the phone number or email you gave us when you signed up. This will take you to a page to see shifts to book and shifts you've already booked.</p>
		{#if data.petition}<CollectingHelp place="line" />{/if}
		{#if problem}<p class="attention" role="alert">{problem}</p>{/if}
		<!-- The form names its address: without it, the browser carries an email link's #before-you-collect
		     through Continue, and the person's page opens at its foot. -->
		<form method="POST" action={formAction} class="find">
			<label for="who"><strong>Your phone number or email</strong></label>
			<input id="who" type="text" name="who" autocomplete="email" value={typed} required />
			<div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" type="text" name="website" tabindex="-1" autocomplete="off" /></div>
			<p><Button variant="primary">Continue</Button></p>
		</form>
		<p class="quiet">Our emails come from a JainForDC.com address. Check your spam folder if you don't see your scheduling link or shift emails.</p>
		{#if data.setupUrl}
			<p class="quiet">New here? <a class="textlink" href={data.setupUrl} {...newTab(data.setupUrl)}>Open the volunteer sign-up form</a></p>
		{/if}
		{#if data.petition}<CollectingHelp contact={data.contact} />{/if}
	{/if}
</main>

<style>
	h1,
	p {
		margin: 0;
	}
	.page-head {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.find {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.find label {
		color: var(--text-strong);
	}
	/* The one field, larger than body text, as the mockup draws it. */
	.find input#who,
	.find input#first,
	.find input#full {
		font-size: var(--fs-h2);
		color: var(--text-strong);
	}
	/* A link that is the screen's second action stands as tall as a control. */
	.textlink {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-h);
		color: var(--link);
	}
	.textlink:hover {
		color: var(--link-hover);
	}
</style>
