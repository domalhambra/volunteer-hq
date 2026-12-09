<script lang="ts">
	import type { LinkOff } from '../server/app/volunteer';
	import Button from './Button.svelte';

	// What a volunteer sees on a link the organizer turned off: the way back, not a bare error.
	let { off }: { off: LinkOff } = $props();
	const nobody = $derived(!off.phone && !off.email);
</script>

<main class="wrap">
	<p class="quiet">{off.group}</p>
	<h1>This link is turned off</h1>
	<p>Your organizer turned it off, usually because they sent you a newer one. Check your messages for a newer link first. Your shifts have not changed.</p>

	<section class="paper panel">
		<div class="plate"><h2>Ask {off.who} for a new link</h2></div>
		<div class="card stack">
			{#if nobody}
				<p>Ask your organizer for a new link.</p>
			{:else}
				{#if off.phone}<p class="big"><a href={off.phone.tel}>{off.phone.words}</a></p>{/if}
				<div class="buttons">
					{#if off.phone}
						<Button variant="primary" href={off.phone.tel}>Call {off.who}</Button>
						<Button variant="action" href={off.phone.sms}>Message {off.who}</Button>
					{/if}
					{#if off.email}<Button variant={off.phone ? 'action' : 'primary'} href={off.email.mailto}>Email {off.who}</Button>{/if}
				</div>
				<p class="quiet">{off.phone && off.email ? 'Message and Email start a message' : off.phone ? 'Message starts one' : 'Email starts a message'} for you, asking for a new link.</p>
				{#if off.email}<p class="quiet">Email: <a href={off.email.mailto}>{off.email.address}</a></p>{/if}
			{/if}
		</div>
	</section>

	{#if off.signup}
		<section class="paper panel">
			<div class="plate"><h2>Or find your page now</h2></div>
			<div class="card stack">
				<p>You don't need the old link. Type the phone number or email you gave us, and you go straight to your Volunteer Scheduling Page to book shifts.</p>
				<div class="buttons">
					<Button variant={nobody ? 'primary' : 'action'} href={off.signup}>Find your page</Button>
				</div>
			</div>
		</section>
	{/if}
</main>

<style>
	main {
		display: flex;
		flex-direction: column;
		gap: var(--gap-row);
	}
	p,
	h1 {
		margin: 0;
	}
	.big {
		font-size: var(--fs-title);
		font-weight: 700;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
</style>
