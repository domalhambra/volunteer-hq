<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import { phoneWords, shortDateWords } from '../../../lib/schedule/dates';
	let { data, form }: PageProps = $props();
	const first = (n: string) => n.split(' ')[0];
</script>

<svelte:head>
	<title>Fill a spot | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href={`/schedule?day=${data.shift.date}`}>Back to the day</a></p>
	<h1>{data.title}</h1>
	{#if data.opened}<p class="lead">{data.opened}</p>{/if}
	<p class={data.opened ? '' : 'lead'}>{data.when}</p>
	<p>{data.state}</p>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	<section class="paper">
		<div class="plate"><h2>People who fit</h2><span class="label">{data.fits.length}</span></div>
		<p class="card quiet">Free that day, or usually go that day, or live in that part of town, and not booked anywhere else then. Best fit first.</p>
		<ul class="list">
			{#each data.fits as f (f.key)}
				<li class="stack">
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
									<Button variant="row">{first(f.name)} said yes</Button>
								</form>
								<form method="POST" action="?/answer">
									<input type="hidden" name="booking" value={f.pencilled} /><input type="hidden" name="answer" value="no" />
									<Button variant="row">{first(f.name)} said no</Button>
								</form>
							</div>
						{/if}
					{:else if data.shift.open > 0}
						<div class="row">
							<Button variant="row" href={`/refill/ask?shift=${encodeURIComponent(data.key)}&person=${encodeURIComponent(f.key)}`}>Ask {first(f.name)}</Button>
							{#if data.moved}
								<form method="POST" action="?/book">
									<input type="hidden" name="person" value={f.key} /><input type="hidden" name="shift" value={data.key} />
									<Button variant="row">Already said yes: book</Button>
								</form>
							{/if}
						</div>
					{/if}
				</li>
			{:else}
				<li>Nobody fits yet. <a href="/people?show=all">Look through everyone</a>.</li>
			{/each}
		</ul>
	</section>

	{#if data.shift.open > 0}
		<section class="paper">
			<div class="plate"><h2>Or do nothing</h2></div>
			<div class="card">
				<p>{data.moved ? 'The spot already shows as open on the sign-up page, so a volunteer may take it.' : 'The spot stays open.'}</p>
				<form method="POST" action="?/leave">
					<input type="hidden" name="shift" value={data.key} />
					<Button variant="action">Leave it open</Button>
				</form>
			</div>
		</section>
	{/if}
</main>
