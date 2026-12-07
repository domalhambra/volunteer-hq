<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import CopyBlock from '../../../lib/components/CopyBlock.svelte';
	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Settings | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<h1>Settings</h1>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	<section class="paper">
		<div class="plate"><h2>Who can sign in</h2></div>
		<div class="card">
			<ul class="paper lines">
				{#each data.members as m (m.id)}
					<li>
						<span class="grow">
							<strong>{m.name?.trim() || m.email}</strong>{m.name?.trim() ? ` · ${m.email}` : ''} · {m.role === 'organizer' ? 'Organizer' : 'Viewer'}{m.isYou ? ' (you)' : ''}
							{#if !m.canRemove}<br /><span class="quiet">The only organizer. Add another before you can remove this one.</span>{/if}
						</span>
						<form method="POST" action="?/rename" class="rename">
							<input type="hidden" name="id" value={m.id} />
							<label for={`name-${m.id}`}>{m.isYou ? 'Your name' : 'Their name'}</label>
							<input id={`name-${m.id}`} type="text" name="name" value={m.name ?? ''} autocomplete={m.isYou ? 'name' : 'off'} />
							<Button variant="row">Save</Button>
						</form>
						{#if m.role === 'viewer'}
							<form method="POST" action="?/private">
								<input type="hidden" name="id" value={m.id} /><input type="hidden" name="on" value={m.sees_private ? '0' : '1'} />
								<Button variant="row">{m.sees_private ? 'Sees private events: turn off' : 'Let them see private events'}</Button>
							</form>
						{/if}
						{#if m.canRemove}
							<form method="POST" action="?/remove">
								<input type="hidden" name="id" value={m.id} />
								<Button variant="row">{m.isYou ? 'Remove me (signs you out)' : 'Remove'}</Button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
			<h3>Add someone to your team</h3>
			<form method="POST" action="?/add" class="stack">
				<label for="email">Their email: the Google account they will sign in with</label>
				<input id="email" type="email" name="email" />
				<label for="name">Their name</label>
				<input id="name" type="text" name="name" />
				<p class="quiet">Shown on call history and the call script. Leave blank to show the email.</p>
				<fieldset>
					<legend>What they can do</legend>
					<label class="choice"><input type="radio" name="role" value="organizer" checked /><span><strong>Organizer</strong>: everything you can do.</span></label>
					<label class="choice"><input type="radio" name="role" value="viewer" /><span><strong>Viewer</strong>: sees the schedule and the petition count, short names only. No phones, no addresses, no changes.</span></label>
				</fieldset>
				<p><Button variant="action">Let them sign in</Button></p>
			</form>
		</div>
	</section>

	<section class="paper">
		<div class="plate"><h2>Your workbook</h2></div>
		<div class="card">
			{#if data.group.mode === 'moved'}
				<p>You moved over. You work in the app now, and the workbook is no longer read.</p>
				{#if data.group.canMoveBack}
					<p>Nothing has been changed in the app yet, so you can still go back to the workbook.</p>
					<form method="POST" action="?/moveback"><Button variant="action">Move back to the workbook</Button></form>
				{:else}
					<p class="quiet">To leave, take a copy of everything. It opens in Excel or Google Sheets.</p>
				{/if}
				<p><Button variant="action" href="/export">Take a copy of everything</Button></p>
			{:else}
				<p>{data.group.lastMatched}</p>
				{#if data.group.mode === 'synced'}
					<p>Changes made here also go into the workbook. The workbook is still read.</p>
					{#if data.isOperator}
						<form method="POST" action="?/syncoff"><Button variant="action">Stop writing to the workbook</Button></form>
					{/if}
					<h3>Volunteers without their link</h3>
					<p>Anyone can find themself by phone or email and book one shift, which shows up on your list to check. Someone not on People goes to the Onboarding form.</p>
					<form method="POST" action="?/setupform" class="stack">
						<label for="setup">The Onboarding form's address</label>
						<input id="setup" type="url" name="url" value={data.group.setupFormUrl ?? ''} placeholder="https://" />
						<p><Button variant="action">Save</Button></p>
					</form>
				{:else if data.isOperator && data.group.connected}
					<h3>Write changes to the workbook</h3>
					<p>Volunteers get their own links to book shifts, and those bookings also go into the workbook. The workbook is still read.</p>
					<form method="POST" action="?/sync"><Button variant="action">Write changes to the workbook too</Button></form>
				{/if}
				<p><Button variant="action" href="/home/connect">{data.group.connected ? 'Workbook settings and counts' : 'Connect your workbook'}</Button></p>
				{#if !data.group.connected}
					<p>No workbook? Start in the app instead, and bring in a list of people.</p>
					<p><Button variant="action" href="/settings/move">Start working in the app</Button></p>
				{/if}
				{#if data.group.connected && data.group.mode !== 'synced'}
					<h3>Move over</h3>
					<p>When you are ready, the app becomes the place where you make changes. Volunteers get their own links. You can go back until you make the first change.</p>
					<p><Button variant="primary" href="/settings/move">Get ready to move over</Button></p>
				{/if}
			{/if}
		</div>
	</section>

	{#if data.group.slug && (data.group.publicPages || data.group.mode === 'synced')}
		<section class="paper">
			<div class="plate"><h2>Links to share</h2></div>
			<div class="card stack">
				<div class="stack">
					<p>For volunteers already on People. They type their phone number or email and go to their own page to book. Someone not found is sent to the Onboarding form.</p>
					<CopyBlock label="Sign-up link" text={`${data.origin}/join/${data.group.slug}`} />
				</div>
				{#if data.group.publicPages}
					<div class="stack">
						<p>For new volunteers. It signs them up and lets them pick spots. Each new sign-up waits for you to mark them reviewed before the sign-up link opens their page.</p>
						<CopyBlock label="Sign-up form link" text={`${data.origin}/join/${data.group.slug}/new`} />
					</div>
				{/if}
				{#if data.group.publicPages}
					<div class="stack">
						<p>For volunteers who have no spot that works. They say which days they are free, and you match them to spots.</p>
						<CopyBlock label="When are you free link" text={`${data.origin}/free/${data.group.slug}`} />
					</div>
				{/if}
			</div>
		</section>
	{/if}

	<section class="paper">
		<div class="plate"><h2>How volunteers reach you</h2></div>
		<div class="card">
			<p class="quiet">Shown on a volunteer's page when their link is turned off, so they can ask for a new one. Leave a box empty to hide it.</p>
			<form method="POST" action="?/reach" class="stack">
				<label for="cname">Your name, as volunteers know you</label>
				<input id="cname" type="text" name="name" autocomplete="off" value={data.group.contact.name} />
				<label for="cphone">Phone for calls and texts</label>
				<input id="cphone" type="tel" name="phone" autocomplete="off" value={data.group.contact.phone} />
				<label for="cemail">Email</label>
				<input id="cemail" type="email" name="email" autocomplete="off" value={data.group.contact.email} />
				<p><Button variant="action">Save</Button></p>
			</form>
		</div>
	</section>

	<section class="paper">
		<div class="plate"><h2>Words in emails</h2></div>
		<div class="card">
			<p class="quiet">Dennis supplies these. A line stays out of the email until Dennis approves it, and any edit takes the approval back.</p>
			{#each [{ block: 'before_shift', title: 'Before your shift list', hint: 'One item per line.', rows: 8 }, { block: 'day_contact', title: 'Campaign contact', hint: 'Name and number, shown as "Questions on the day".', rows: 2 }] as b (b.block)}
				{@const w = data.emailWords[b.block as 'before_shift' | 'day_contact']}
				<form method="POST" action="?/words" class="stack">
					<input type="hidden" name="block" value={b.block} />
					<label for="words-{b.block}">{b.title}</label>
					<p class="quiet">{b.hint}</p>
					<textarea id="words-{b.block}" name="words" rows={b.rows}>{w.words}</textarea>
					<p><Button variant="action">Save words</Button></p>
				</form>
				<form method="POST" action="?/approve" class="inline">
					<input type="hidden" name="block" value={b.block} />
					<input type="hidden" name="ready" value={w.ready ? '0' : '1'} />
					<!-- The words as shown: Mark approved is refused when they changed since. -->
					<input type="hidden" name="shown" value={w.hash} />
					{#if w.ready}
						<span>Approved by Dennis.</span>
						<Button variant="quiet">Take back approval</Button>
					{:else}
						<span>Not yet approved by Dennis.</span>
						<Button variant="action">Mark approved</Button>
					{/if}
				</form>
			{/each}
		</div>
	</section>

	<section class="paper">
		<div class="plate"><h2>Time zone</h2></div>
		<div class="card">
			<form method="POST" action="?/zone" class="inline">
				<label for="zone">Your time zone</label>
				<select id="zone" class="grow" name="zone">
					{#each data.zones as z (z)}<option value={z} selected={z === data.group.zone}>{z.replace('_', ' ')}</option>{/each}
				</select>
				<Button variant="action">Save</Button>
			</form>
		</div>
	</section>

	<section class="paper">
		<div class="plate"><h2>Petition add-on</h2></div>
		<div class="card">
			<form method="POST" action="?/petition">
				<input type="hidden" name="on" value={data.group.petitionOn ? '0' : '1'} />
				<Button variant="action">{data.group.petitionOn ? 'Turn the petition add-on off' : 'Turn the petition add-on on'}</Button>
			</form>
			{#if data.group.petitionOn}
				{#if data.settings.from === 'workbook'}
					<p>
						While the workbook is read, the Settings at the bottom of its Home tab set these:
						a goal of <strong>{data.settings.goal?.toLocaleString('en-US') ?? 'none'}</strong>{#if data.settings.deadline} by <strong>{data.settings.deadline}</strong>{/if},
						a weekly goal of <strong>{data.settings.weeklyGoal?.toLocaleString('en-US') ?? 'none'}</strong>,
						and a pickup overdue after <strong>{data.settings.overdueDays} days</strong>. Change them there. What you save here is used after the move.
					</p>
				{/if}
				<form method="POST" action="?/goal" class="stack">
					<label for="sig">Signatures needed</label>
					<input id="sig" type="number" name="signatures" min="1" value={data.goal?.signatures ?? ''} />
					<label for="by">By this date (you can leave this empty)</label>
					<input id="by" type="date" name="by" value={data.goal?.by_date ?? ''} />
					<label for="weekly">Signatures a week (you can leave this empty)</label>
					<input id="weekly" type="number" name="weekly" min="1" value={data.goal?.weekly_signatures ?? ''} />
					<label for="overdue">Days sheets can be out before a pickup is overdue (empty means 10)</label>
					<input id="overdue" type="number" name="overdue" min="1" value={data.goal?.overdue_days ?? ''} />
					<p><Button variant="action">Save the goal</Button></p>
				</form>
			{/if}
		</div>
	</section>

	{#if data.group.petitionOn}
		<section class="paper">
			<div class="plate"><h2>Petition sheets</h2></div>
			<div class="card">
				<form method="POST" action="?/sheets" class="stack">
					<!-- Two roles move sheets (Dom, 2026-12-06): keepers take them at a place and need an app login;
					     runners carry them between people and use their own link. Side by side so the difference shows. -->
					<div class="roles">
						<section class="role" aria-labelledby="role-keepers">
							<h3 id="role-keepers">Petition Keepers</h3>
							<p class="role-what">Take signed sheets at a drop spot and confirm them on Updates. <strong class="role-tag login">Needs an app login</strong></p>
							<h4>Where volunteers can drop signed sheets</h4>
							<p class="hint">For example: Office front desk, weekdays 9 to 5</p>
							{#each data.group.spotRows as row, i (i)}
								<div class="spot">
									<label for={`spot-name-${i}`}>Place {i + 1}, and a short note</label>
									<input id={`spot-name-${i}`} type="text" name="spot_name" maxlength="120" autocomplete="off" value={row.name} />
									<label for={`spot-taker-${i}`}>Who takes sheets here</label>
									<select id={`spot-taker-${i}`} name="spot_taker">
										<option value="" selected={!row.taker || row.orphaned}>Nobody set</option>
										{#each data.members as m (m.id)}
											<option value={m.email} selected={m.email === row.taker}>{m.name?.trim() || m.email}</option>
										{/each}
									</select>
									{#if row.orphaned}<span class="tag">Nobody takes sheets here</span>{/if}
								</div>
							{/each}
							<p class="hint">Only people on your team are listed. Add someone under Who can sign in to make them a keeper.</p>
						</section>
						<section class="role" aria-labelledby="role-runners">
							<h3 id="role-runners">Runners</h3>
							<p class="role-what">Carry sheets between volunteers and to the keepers. <strong class="role-tag nologin">No login: they use their own link</strong></p>
							{#if data.runners.length}
								<ul class="runners">
									{#each data.runners as r (r.key)}
										<li>
											<span class="disc" aria-hidden="true">{r.initials}</span>
											<a href={`/people/${encodeURIComponent(r.key)}`}>{r.name}</a>
											{#if r.part}<span class="quiet">{r.part}</span>{/if}
										</li>
									{/each}
								</ul>
							{:else}
								<p class="quiet">Nobody is a runner yet.</p>
							{/if}
							<p class="hint">To add a runner, open the person on People and turn on <strong>Can deliver and pick up petition sheets</strong>.</p>
							<p><a href="/people?show=all">Go to People</a></p>
						</section>
					</div>
					<label class="choice"><input type="checkbox" name="print_own" value="1" checked={data.group.printOwn} />Volunteers may print their own sheets</label>
					<p><Button variant="action">Save</Button></p>
				</form>
			</div>
		</section>
	{/if}
</main>

<style>
	/* The name form sits on its own line under the row's words, label above its field, key beside it. */
	/* The two roles that move sheets, side by side; stacked on a phone. */
	.roles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 18em), 1fr));
		gap: var(--space-4);
	}
	.role {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		border: 1px solid var(--rule);
		border-top: 4px solid var(--section-800);
		border-radius: var(--radius);
		background: var(--surface-raised);
	}
	.role h3 {
		margin: 0;
	}
	.role-what {
		margin: 0;
	}
	/* Each role's login need as a tag: graphite for keepers (an app account), malachite for runners (none). */
	.role-tag {
		display: block;
		width: fit-content;
		margin-top: var(--space-2);
		padding: var(--space-1) var(--space-2);
		border-left: 4px solid var(--section-800);
		border-radius: var(--radius);
		background: var(--section-150);
		color: var(--section-800);
	}
	.role-tag.nologin {
		border-left-color: var(--success-fill);
		background: var(--success-wash);
		color: var(--success);
	}
	.runners {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.runners li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	/* The graphite disc the Pipeline uses for whoever moves the paper (G9). */
	.disc {
		flex: none;
		display: inline-grid;
		place-items: center;
		width: 2em;
		height: 2em;
		border-radius: 50%;
		font-size: var(--fs-label);
		font-weight: 700;
		background: var(--section-800);
		color: var(--on-fill);
	}
	.spot {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		align-items: flex-start;
	}
	.rename {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--gap-item);
		flex-basis: 100%;
	}
</style>
