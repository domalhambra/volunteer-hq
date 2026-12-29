<script lang="ts">
	// What a volunteer needs to know before collecting signatures (Dom, 2026-12-29), in the campaign's
	// own words. `foot` is the instructions, at the end of the sign-up link, the Volunteer Scheduling
	// Page and You're booked. `line` is the one line near the top that jumps down to them.
	// Shown only while the petition is on.
	import { COLLECTING_ID } from '../schedule/collecting';
	import { CONTACT, campaignSite, type Contact } from '../schedule/contact';

	let { place = 'foot', href = `#${COLLECTING_ID}`, contact = CONTACT }: { place?: 'foot' | 'line'; href?: string; contact?: Contact } = $props();
	const site = $derived(campaignSite(contact));
</script>

{#if place === 'line'}
	<p class="line">New to collecting signatures? <a {href}>Read what to do</a></p>
{:else}
	<section class="paper help" id={COLLECTING_ID} aria-labelledby="h-collecting">
		<div class="plate head"><h2 id="h-collecting">What to do when you collect signatures</h2></div>
		<div class="part">
			<h3>Before you go collecting, do you have:</h3>
			<ul>
				<li>Blank petition sheets</li>
				<li>Clipboard</li>
				<li>Reliable black pen for outdoors</li>
				<li>Literature. You can ask us for some!</li>
				<li>
					{#if site}Website URLs: <a href={site} target="_blank" rel="noopener">{site}</a> and{:else}Website URL:{/if}
					<a href="https://DCBOE.org" target="_blank" rel="noopener">https://DCBOE.org</a> (Board of Elections)
				</li>
			</ul>
		</div>
		<div class="part">
			<h3>Before any voter signs your petition sheet:</h3>
			<ul>
				<li>Always first print your name and complete address in the circulator affidavit section at the bottom of each sheet. If you misplace it, no one else can write their name and sign as circulator!</li>
				<li>But don't sign your name as circulator until after the last voter has signed the sheet.</li>
			</ul>
		</div>
		<div class="part">
			<h3>Always ask voters:</h3>
			<p>Write clearly. Print their name, their address below it, and sign and date their row!</p>
		</div>
	</section>
{/if}

<style>
	p,
	h3,
	ul {
		margin: 0;
	}
	.line {
		color: var(--text-muted);
	}
	.line a {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
	}
	a {
		color: var(--link);
	}
	a:hover {
		color: var(--link-hover);
	}
	.help {
		margin-top: var(--gap-group);
		scroll-margin-top: var(--space-4);
		overflow: hidden;
		color: var(--text);
	}
	/* The volunteer page's section heading: azurite wash and edge. */
	.head {
		background-image: none;
		background-color: var(--azurite-wash);
		border-left: 6px solid var(--accent-fill);
	}
	.part {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-4) var(--pad-card);
	}
	.part + .part {
		border-top: 1px solid var(--rule);
	}
	h3 {
		font-size: var(--fs-body);
		color: var(--text-strong);
	}
	ul {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		list-style: disc;
		padding-left: var(--space-4);
	}
	li a {
		overflow-wrap: anywhere;
	}
</style>
