<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import MessageCard from '../../../../lib/components/MessageCard.svelte';
	import Stepper from '../../../../lib/components/Stepper.svelte';
	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Email the week | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<p><a class="back" href={`/week?week=${data.monday}`}>Back to the week</a></p>
	<div class="head">
		<div class="head-title">
			<p class="quiet">{data.range}</p>
			<h1>Email the week</h1>
		</div>
		<div class="tools">
			<Stepper label="Move through the weeks" earlier={`/week/email?week=${data.earlier}`} later={`/week/email?week=${data.later}`} />
		</div>
	</div>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	<section class="paper">
		<div class="plate"><h2>Who gets it?</h2></div>
		<div class="card">
			<ul class="paper lines">
				{#each data.recipients as r (r.id)}
					<li>
						<span class="grow">{r.name} · {r.email}</span>
						<form method="POST" action="?/remove">
							<input type="hidden" name="id" value={r.id} />
							<Button variant="row">Take off<span class="sr"> {r.name} from the list</span></Button>
						</form>
					</li>
				{:else}
					<li class="quiet">Nobody yet. Add your field director or your candidate.</li>
				{/each}
			</ul>
			<form method="POST" action="?/add" class="inline">
				<label for="rname">Name</label>
				<input id="rname" class="grow" type="text" name="name" />
				<label for="remail">Email</label>
				<input id="remail" class="grow" type="email" name="email" />
				<Button variant="action">Add someone</Button>
			</form>
			<p class="quiet">The app remembers this list for next time.</p>
		</div>
	</section>

	<form method="GET" class="paper card">
		<input type="hidden" name="week" value={data.monday} />
		<label for="line">Add a line of your own (you can skip this)</label>
		<input id="line" type="text" name="line" value={data.extra} />
		<label class="choice"
			><input type="checkbox" name="private" value="1" checked={data.withPrivate} />Put private events in the email</label
		>
		{#if data.privateCount && !data.withPrivate}
			<p class="quiet">{data.privateCount} private {data.privateCount === 1 ? 'event is' : 'events are'} left out.</p>
		{/if}
		<p><Button variant="action">Show the email again</Button></p>
	</form>

	<section class="group">
		<h2>What they will get</h2>
		<p class="quiet">Places, times and first names. No phone numbers or addresses of volunteers.</p>
		<MessageCard message={data.message} title="The week" sent={data.sent} back={data.self} />
	</section>
</main>
