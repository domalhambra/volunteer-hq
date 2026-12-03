<script lang="ts">
	import type { PageProps } from './$types';
	import { phoneWords, shortDateWords } from '../../../lib/schedule/dates';
	let { data, form }: PageProps = $props();
	const first = (n: string) => n.split(' ')[0];
</script>

<svelte:head>
	<title>Fill a spot | Volunteer HQ</title>
</svelte:head>

<main>
	<p><a href={`/schedule?day=${data.shift.date}`}>Back to the day</a></p>
	<h1>{data.title}</h1>
	<p class="lead">{data.when}</p>
	<p>{data.state}</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	<h2>People who fit · {data.fits.length}</h2>
	<p class="quiet">Free that day, or usually go that day, or live in that part of town, and not booked anywhere else then. Best fit first.</p>
	<ul class="plain">
		{#each data.fits as f (f.key)}
			<li class="card stack">
				<div>
					<a href={`/people/${encodeURIComponent(f.key)}`}><strong>{f.name}</strong></a>
					{#each f.reasons as r (r)}<p>{r}</p>{/each}
					<p class="quiet">
						{[f.lastHelped ? `Last helped ${shortDateWords(f.lastHelped)}` : null, f.phone ? phoneWords(f.phone) : null].filter(Boolean).join(' · ')}
					</p>
					{#if f.labels.length}<p>{#each f.labels as l (l)}<span class="pill">{l}</span> {/each}</p>{/if}
				</div>
				{#if f.pencilled}
					<p>Pencilled in. The spot is held for {first(f.name)}.</p>
					{#if data.moved}
						<div class="row">
							<form method="POST" action="?/answer">
								<input type="hidden" name="booking" value={f.pencilled} /><input type="hidden" name="answer" value="yes" />
								<button class="dark" type="submit">{first(f.name)} said yes</button>
							</form>
							<form method="POST" action="?/answer">
								<input type="hidden" name="booking" value={f.pencilled} /><input type="hidden" name="answer" value="no" />
								<button class="ghost" type="submit">{first(f.name)} said no</button>
							</form>
						</div>
					{/if}
				{:else if data.shift.open > 0}
					<div class="row">
						<a class="dark" href={`/refill/ask?shift=${encodeURIComponent(data.key)}&person=${encodeURIComponent(f.key)}`}>Ask {first(f.name)}</a>
						{#if data.moved}
							<form method="POST" action="?/book">
								<input type="hidden" name="person" value={f.key} /><input type="hidden" name="shift" value={data.key} />
								<button class="ghost" type="submit">Already said yes: book</button>
							</form>
						{/if}
					</div>
				{/if}
			</li>
		{:else}
			<li class="card">Nobody fits yet. <a href="/people?show=all">Look through everyone</a>.</li>
		{/each}
	</ul>

	{#if data.shift.open > 0}
		<section class="card stack">
			<h2>Or do nothing</h2>
			<p>{data.moved ? 'The spot already shows as open on the sign-up page, so a volunteer may take it.' : 'The spot stays open.'}</p>
			<form method="POST" action="?/leave">
				<input type="hidden" name="shift" value={data.key} />
				<button class="ghost" type="submit">Leave it open</button>
			</form>
		</section>
	{/if}
</main>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
</style>
