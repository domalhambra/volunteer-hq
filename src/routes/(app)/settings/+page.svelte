<script lang="ts">
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Settings | Volunteer HQ</title>
</svelte:head>

<main>
	<h1>Settings</h1>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	<section class="card stack">
		<h2>Who can sign in</h2>
		<p class="quiet">Organizers can do everything. Viewers see the schedule and the petition count, with short names only. No phones, no addresses, no changes.</p>
		<ul class="plain">
			{#each data.members as m (m.id)}
				<li class="who">
					<span><strong>{m.email}</strong> · {m.role === 'organizer' ? 'Organizer' : 'Viewer'}{m.id === data.me ? ' (you)' : ''}</span>
					<span class="row">
						{#if m.role === 'viewer'}
							<form method="POST" action="?/private">
								<input type="hidden" name="id" value={m.id} /><input type="hidden" name="on" value={m.sees_private ? '0' : '1'} />
								<button class="ghost" type="submit">{m.sees_private ? 'Sees private events: turn off' : 'Let them see private events'}</button>
							</form>
						{/if}
						<form method="POST" action="?/remove">
							<input type="hidden" name="id" value={m.id} />
							<button class="link" type="submit">Remove</button>
						</form>
					</span>
				</li>
			{/each}
		</ul>
		<form method="POST" action="?/add" class="stack">
			<label for="email">Google address</label>
			<input id="email" type="email" name="email" />
			<fieldset>
				<legend>As</legend>
				<label class="choice"><input type="radio" name="role" value="organizer" checked />Organizer</label>
				<label class="choice"><input type="radio" name="role" value="viewer" />Viewer</label>
			</fieldset>
			<p><button class="ghost" type="submit">Add this address</button></p>
		</form>
	</section>

	<section class="card stack">
		<h2>Your workbook</h2>
		{#if data.group.mode === 'moved'}
			<p>You moved over. You work in the app now, and the workbook is no longer read.</p>
			{#if data.group.canMoveBack}
				<p>Nothing has been changed in the app yet, so you can still go back to the workbook.</p>
				<form method="POST" action="?/moveback"><button class="ghost" type="submit">Move back to the workbook</button></form>
			{:else}
				<p class="quiet">To leave, take a copy of everything. It opens in Excel or Google Sheets.</p>
			{/if}
			<p><a class="ghost" href="/export">Take a copy of everything</a></p>
		{:else}
			<p>{data.group.lastMatched}</p>
			<p><a class="ghost" href="/home/connect">{data.group.connected ? 'Workbook settings and counts' : 'Connect your workbook'}</a></p>
			{#if !data.group.connected}
				<p>No workbook? Start in the app instead, and bring in a list of people.</p>
				<p><a class="ghost" href="/settings/move">Start working in the app</a></p>
			{/if}
			{#if data.group.connected}
				<h3>Move over</h3>
				<p>When you are ready, the app becomes the place where you make changes. Volunteers get their own links. You can go back until you make the first change.</p>
				<p><a class="button" href="/settings/move">Get ready to move over</a></p>
			{/if}
		{/if}
		{#if data.group.mode === 'moved' && data.group.slug}
			<h3>Your public pages</h3>
			<p>Sign-up page for new volunteers:</p>
			<pre class="window copy">{data.origin}/join/{data.group.slug}</pre>
			<p>"When are you free" page:</p>
			<pre class="window copy">{data.origin}/free/{data.group.slug}</pre>
		{/if}
	</section>

	<section class="card stack">
		<h2>Time zone</h2>
		<form method="POST" action="?/zone" class="row">
			<label for="zone">Your time zone</label>
			<select id="zone" name="zone" style="flex: 1 1 14rem">
				{#each data.zones as z (z)}<option value={z} selected={z === data.group.zone}>{z.replace('_', ' ')}</option>{/each}
			</select>
			<button class="ghost" type="submit">Save</button>
		</form>
	</section>

	<section class="card stack">
		<h2>Petition add-on</h2>
		<form method="POST" action="?/petition">
			<input type="hidden" name="on" value={data.group.petitionOn ? '0' : '1'} />
			<button class="ghost" type="submit">{data.group.petitionOn ? 'Turn the petition add-on off' : 'Turn the petition add-on on'}</button>
		</form>
		{#if data.group.petitionOn}
			<form method="POST" action="?/goal" class="stack">
				<label for="sig">Signatures needed</label>
				<input id="sig" type="number" name="signatures" min="1" value={data.goal?.signatures ?? ''} style="max-width: 12rem" />
				<label for="by">By this date (you can leave this empty)</label>
				<input id="by" type="date" name="by" value={data.goal?.by_date ?? ''} style="max-width: 14rem" />
				<p><button class="ghost" type="submit">Save the goal</button></p>
			</form>
		{/if}
	</section>
</main>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	h3 {
		margin: 0.5rem 0 0;
	}
</style>
