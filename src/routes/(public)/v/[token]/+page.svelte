<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import TurnedOff from '../../../../lib/components/TurnedOff.svelte';
	import { bookingStateWord } from '../../../../lib/schedule/personWords';
	import OpenSpots from '../../../../lib/components/OpenSpots.svelte';
	let { data, form }: PageProps = $props();
	const live = $derived(data.off ? 0 : data.mine.filter((m) => m.state !== 'cancelled').length);
	const swapping = $derived(data.off ? undefined : data.mine.find((m) => m.bookingKey === data.swap));
	const stateWord = bookingStateWord;
	const fill = (filled: number, spots: number, state: string) =>
		filled === 1 && state !== 'cancelled' ? "You're the first one here." : `${filled} of ${spots} spots filled here.`;
	const swapHref = (key: string) => `/v/${data.off ? '' : data.token}?swap=${encodeURIComponent(key)}#open-spots`;
</script>

<svelte:head>
	<title>{data.off ? 'This link is turned off' : 'Your shifts'} | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if data.off}
	<TurnedOff off={data} />
{:else}
<main class="wrap">
	<p class="quiet">{data.group}</p>
	<h1>Hi {data.first}</h1>
	{#if data.done}<p class="paper card" role="status">{data.done}</p>{/if}
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	{#if data.report}
		<section class="paper panel">
			<div class="plate"><h2>{data.report.question}</h2></div>
			<div class="pad"><Button variant="primary" href={`/v/${data.token}/report?booking=${encodeURIComponent(data.report.bookingKey)}`}>Tell us how it went</Button></div>
		</section>
	{/if}

	{#if data.mine.length}
		<section class="paper panel">
			<div class="plate"><h2>Your shifts</h2><span class="label">{live} coming up</span></div>
			<ul class="shifts">
				{#each data.mine as m (m.bookingKey)}
					<li>
						<div class="head"><strong>{m.shift.where}</strong><span class="state">{stateWord[m.state]}</span></div>
						<p>{m.words}</p>
						<p class="quiet">
							{#if m.shift.address}{m.shift.address} · <a href={`https://maps.google.com/?q=${encodeURIComponent(m.shift.address)}`}>Open in maps</a> · {/if}{fill(m.shift.filled, m.shift.spots, m.state)}
						</p>
						{#if data.petitionOn && m.state !== 'cancelled'}<p>Sheets: {m.sheets}</p>{/if}
						{#if m.state !== 'cancelled'}
							<div class="buttons">
								{#if data.petitionOn}<Button variant="row" href={`/v/${data.token}/sheets?booking=${encodeURIComponent(m.bookingKey)}&step=has`}>{m.sheetsAnswered ? 'Change' : 'Tell us about sheets'}</Button>{/if}
								{#if m.canConfirm}
									<form method="POST" action="?/confirm">
										<input type="hidden" name="booking" value={m.bookingKey} />
										<Button variant="row">I'll be there</Button>
									</form>
								{/if}
								{#if data.moved}<Button variant="row" href={swapHref(m.bookingKey)}>I want another spot instead</Button>{/if}
								<Button variant="row" href={`/v/${data.token}/cant?booking=${encodeURIComponent(m.bookingKey)}`}>I can't make it</Button>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
			{#if data.moved && live}
				<p class="quiet hint">I want another spot instead shows the open spots below; your spot stays yours until you pick a new one, then it opens for someone else.</p>
			{/if}
		</section>
	{:else}
		<p class="paper card">You have no shifts coming up.</p>
	{/if}

	{#if data.setupNeeded}
		<section class="paper panel" id="open-spots">
			<div class="plate"><h2>Open spots</h2></div>
			<p class="pad">
				Fill in the Setup form first. Then you can pick a shift here.
				{#if data.setupUrl}<br /><a href={data.setupUrl}>Open the Setup form</a>{/if}
			</p>
		</section>
	{:else}
		{#if swapping}
			<p class="paper card" role="status">
				You are looking for a spot to take the place of {swapping.shift.where}, {swapping.words}. It stays yours until you pick a new one.
			</p>
		{/if}
		<OpenSpots spots={data.spots} total={data.total} held={data.held} query={{ ...data.query, swap: data.swap }} action="?/take" primary={!data.report} />
	{/if}

	{#if data.slug}
		<section class="paper panel">
			<div class="plate"><h2>None of these work?</h2></div>
			<p class="pad"><a href={`/free/${data.slug}?from=${data.token}`}>Tell us when you are free</a> and your organizer will match you to spots.</p>
		</section>
	{/if}
</main>
{/if}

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
	.shifts {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.shifts li {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
	}
	.shifts li:first-child {
		border-top: 0;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-1) var(--gap-item);
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		padding-top: var(--space-2);
	}
	.buttons form {
		display: contents;
	}
	.pad,
	.hint {
		padding: var(--pad-card);
	}
</style>
