<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import CopyBlock from '../../../lib/components/CopyBlock.svelte';
	import SettingsPreview from '../../../lib/components/SettingsPreview.svelte';
	import { shown, type HideablePage } from '../../../lib/pages';
	import { clockAt, daysBetween, dateWords, todayIn } from '../../../lib/schedule/dates';

	let { data, form }: PageProps = $props();

	// Settings as eight plain questions (docs/superpowers/mockups/settings-questions/index.html). Each control is a
	// plain form that works without JavaScript; with JavaScript, the preview beside it follows what is typed.
	const g = $derived(data.group);
	const hidden = $derived(g.hidden);
	const petitionOn = $derived(g.petitionOn);
	const pv = $derived(data.preview);
	const waiting = $derived(data.frame?.waiting ?? null);
	const peopleShown = $derived(shown('people', hidden));

	type PageRow = { key: HideablePage; label: string; viewer: boolean; on: string; off: string; impact: string };
	const PAGES: PageRow[] = [
		{
			key: 'pipeline',
			label: 'Pipeline',
			viewer: false,
			on: 'The board that follows each volunteer from sign-up to report.',
			off: 'Hidden. Links to it, like "Open the pipeline" on Schedule, are gone.',
			impact: 'Pipeline is hidden: links to it, like "Open the pipeline" on Schedule, go away.'
		},
		{
			key: 'people',
			label: 'People',
			viewer: false,
			on: 'The volunteer list, their history, and who to call.',
			off: 'Hidden. Volunteer names on Schedule and Pipeline are plain names, not links.',
			impact: 'People is hidden: volunteer names on Schedule and Pipeline become plain names instead of links.'
		},
		{
			key: 'places',
			label: 'Places',
			viewer: false,
			on: 'Regular places, their hours, and one-time events.',
			off: 'Hidden. The place links and "Add a place" are gone. Nothing is deleted.',
			impact: 'Places is hidden: the Places page and "Add a place" links go away. Nothing is deleted.'
		},
		{
			key: 'messages',
			label: 'Messages',
			viewer: false,
			on: 'Ready-to-send emails, grouped by step.',
			off: 'Hidden. Its waiting count and "Messages for this day" on Schedule are gone.',
			impact: 'Messages is hidden: its waiting count and "Messages for this day" on Schedule go away.'
		},
		{
			key: 'petition',
			label: 'Petition',
			viewer: true,
			on: 'The signature goal, the pace, sheet runs and drop-offs.',
			off: 'The petition add-on is off. Its page and links are gone, and questions 7 and 8 are paused.',
			impact: 'Petition is off: the Petition page and its links go away, and questions 7 and 8 are paused. Nothing is deleted.'
		},
		{
			key: 'updates',
			label: 'Updates',
			viewer: false,
			on: 'What happened since your last visit, and keepers confirming drop-offs.',
			off: 'Hidden. The Updates page and links to it are gone.',
			impact: 'Updates is hidden: the Updates page and links to it go away.'
		}
	];
	const shownCount = $derived(2 + PAGES.filter((p) => shown(p.key, hidden)).length);
	const hiddenRows = $derived(PAGES.filter((p) => !shown(p.key, hidden)));

	// 2. Who can sign in: the preview reads as the first viewer, or as you on the call script.
	let signinTab = $state<'viewer' | 'script'>('viewer');
	const viewer = $derived(data.members.find((m) => m.role === 'viewer') ?? null);
	const you = $derived(data.members.find((m) => m.isYou) ?? null);
	const yourName = $derived(you?.name?.trim() || 'the organizer');
	const teamWords = $derived(`${data.members.length} ${data.members.length === 1 ? 'teammate' : 'teammates'} can sign in`);

	// 3. Where changes are made: the group's way now, and any way to look at in the preview.
	type Way = 'mirror' | 'synced' | 'moved' | 'none';
	const WAYS: { key: Way; label: string; badge: string }[] = [
		{ key: 'mirror', label: 'Workbook only', badge: 'Reading the workbook only' },
		{ key: 'synced', label: 'App and workbook', badge: 'Writing to the workbook too' },
		{ key: 'moved', label: 'App only', badge: 'Moved over to the app' },
		{ key: 'none', label: 'No workbook yet', badge: 'No workbook connected' }
	];
	const way = $derived<Way>(g.mode === 'mirror' && !g.connected ? 'none' : g.mode);
	let lookAt = $state<Way | null>(null);
	const seen = $derived(lookAt ?? way);
	let setupUrl = $derived(g.setupFormUrl ?? '');

	// 4. Links: the sign-up link in synced and moved; the sign-up form and When are you free once moved.
	const joinOn = $derived(!!g.slug && (g.mode === 'synced' || g.mode === 'moved'));
	const publicOn = $derived(!!g.slug && g.publicPages);
	const linkCount = $derived(joinOn ? (publicOn ? 3 : 1) : 0);
	let linkTab = $state<'join' | 'new' | 'free'>('join');
	const linkSeen = $derived(publicOn ? linkTab : 'join');

	// 5. How volunteers reach you: the turned-off page, as it reads with what is typed.
	// Each typed value starts from what is saved, and starts again from it after each save.
	let cname = $derived(g.contact.name);
	let cphone = $derived(g.contact.phone);
	let cemail = $derived(g.contact.email);
	const reachWho = $derived(cname.trim().split(/\s+/)[0] || 'your organizer');

	// 6. Time zone: what today is and the clock, in the zone picked.
	const ZONE_NAMES: Record<string, string> = {
		'America/New_York': 'Eastern',
		'America/Chicago': 'Central',
		'America/Denver': 'Mountain',
		'America/Phoenix': 'Arizona, no daylight saving',
		'America/Los_Angeles': 'Pacific',
		'America/Anchorage': 'Alaska',
		'Pacific/Honolulu': 'Hawaii'
	};
	let zone = $derived(g.zone);
	const zoneName = $derived(ZONE_NAMES[zone] ?? zone.replace('_', ' '));
	const nowAt = $derived(new Date(pv.now));

	// 7. The goal: the count in hand against what is typed.
	let sigGoal = $derived(String(data.goal?.signatures ?? ''));
	let sigBy = $derived(data.goal?.by_date ?? '');
	let sigWeekly = $derived(String(data.goal?.weekly_signatures ?? ''));
	let sigOverdue = $derived(String(data.goal?.overdue_days ?? ''));
	const goalN = $derived(Math.max(0, Math.floor(Number(sigGoal) || 0)));
	const pct = $derived(goalN ? Math.min(100, Math.round((pv.signatures / goalN) * 100)) : 0);
	const left = $derived(Math.max(0, goalN - pv.signatures));
	const daysLeft = $derived(/^\d{4}-\d{2}-\d{2}$/.test(sigBy) ? daysBetween(pv.today, sigBy) : null);
	const overdueN = $derived(Number(sigOverdue) > 0 ? Math.floor(Number(sigOverdue)) : 10);
	const weeklyN = $derived(Number(sigWeekly) > 0 ? Math.floor(Number(sigWeekly)) : 0);

	// 8. Sheets: the drop spots as a volunteer's own page lists them.
	let spots = $derived(g.spotRows.map((r) => ({ name: r.name, taker: r.orphaned ? '' : (r.taker ?? '') })));
	let printOwn = $derived(g.printOwn);
	const keeperName = (email: string) => {
		const m = data.members.find((x) => x.email === email);
		return m ? m.name?.trim() || m.email : 'Nobody set yet';
	};

	const n = (v: number) => v.toLocaleString('en-US');
</script>

<svelte:head>
	<title>Settings | Volunteer HQ</title>
</svelte:head>

<main class="wrap settings">
	<div class="stack">
		<h1>Settings</h1>
		<p class="lead">Every setting below answers one question in plain words. Change anything on the left, and the preview beside it shows what your teammates or volunteers will see.</p>
	</div>
	{#if form?.error}<p class="attention" role="alert">{form.error}</p>{/if}

	<nav class="jump" aria-label="Jump to a question">
		<a href="#q-pages">1. Which pages?</a>
		<a href="#q-signin">2. Who can sign in?</a>
		<a href="#q-workbook">3. Where you edit</a>
		<a href="#q-links">4. Links to share</a>
		<a href="#q-reach">5. How volunteers reach you</a>
		<a href="#q-zone">6. Time zone</a>
		<a href="#q-goal" class:muted={!petitionOn}>7. Signature goal</a>
		<a href="#q-sheets" class:muted={!petitionOn}>8. Petition sheets</a>
	</nav>

	<!-- 1. Which pages does your team use? -->
	<section class="paper question" id="q-pages" aria-labelledby="h-pages">
		<div class="plate">
			<h2 id="h-pages">1. Which pages does your team use?</h2>
			<span class="label">{shownCount} of 8 pages shown</span>
		</div>
		<div class="q-cols">
			<div class="q-controls">
				<p>Turn off any page your team does not need. Turning a page off hides it for everyone on your team, removes links to it across the app, and sends its web address to Schedule. <strong>Nothing is deleted</strong> when you turn a page off.</p>
				<ul class="page-list">
					<li class="page-row">
						<div class="page-info">
							<div class="page-name"><strong>Schedule</strong> <span class="tag ok">Always on</span></div>
							<p class="note">The home page, and the one page viewers always have, so it cannot be hidden.</p>
						</div>
						<button type="button" class="key key-row switch" aria-pressed="true" disabled><span class="switch-dot" aria-hidden="true"></span>Always on</button>
					</li>
					{#each PAGES as p (p.key)}
						{@const on = shown(p.key, hidden)}
						<li class="page-row" class:is-off={!on}>
							<div class="page-info">
								<div class="page-name">
									<strong>{p.label}</strong>
									{#if p.key === 'petition'}<span class="tag new">Add-on</span>{/if}
									{#if !on}<span class="tag">Hidden</span>{/if}
								</div>
								<p class="note">{on ? p.on : p.off}</p>
							</div>
							<form method="POST" action="?/pages">
								<input type="hidden" name="page" value={p.key} />
								<input type="hidden" name="on" value={on ? '0' : '1'} />
								<button type="submit" class="key key-row switch" aria-pressed={on}
									><span class="switch-dot" aria-hidden="true"></span>{on ? 'Shown' : 'Hidden'}<span class="sr">. {on ? `Hide ${p.label}` : `Show ${p.label}`}</span></button
								>
							</form>
						</li>
					{/each}
				</ul>
				<ul class="page-list">
					<li class="page-row">
						<div class="page-info">
							<div class="page-name"><strong>Settings</strong> <span class="tag ok">Always on</span></div>
							<p class="note">Settings can never be hidden, so your team can always turn pages back on.</p>
						</div>
						<button type="button" class="key key-row switch" aria-pressed="true" disabled><span class="switch-dot" aria-hidden="true"></span>Always on</button>
					</li>
				</ul>
			</div>

			<SettingsPreview label="pages" who="Whole team sees">
				<div class="pv-paper">
					<p class="label quiet"><strong>Organizer menu at the top</strong></p>
					<div class="mini-bar">
						<span class="mini-tab">Schedule</span>
						{#each PAGES as p (p.key)}
							<span class="mini-tab" class:off={!shown(p.key, hidden)}
								>{p.label}{#if p.key === 'messages' && waiting && shown('messages', hidden)} <span class="tag new">{waiting}</span>{/if}</span
							>
						{/each}
						<span class="mini-tab"><strong>Settings</strong></span>
					</div>
					<p class="label quiet"><strong>Viewer menu at the top</strong> (viewers only ever see Schedule and Petition)</p>
					<div class="mini-bar">
						<span class="mini-tab">Schedule</span>
						<span class="mini-tab" class:off={!petitionOn}>Petition</span>
					</div>
				</div>
				<div class="pv-paper">
					<p class="label quiet"><strong>What goes away or changes on other screens</strong></p>
					<ul class="impacts">
						{#each hiddenRows as p (p.key)}
							<li class="gone">{p.impact}</li>
						{:else}
							<li>All 8 pages are shown. Every menu link and link between pages is on.</li>
						{/each}
						{#if hiddenRows.length}<li>Opening a hidden page's address sends your teammates to <strong>Schedule</strong>.</li>{/if}
					</ul>
				</div>
			</SettingsPreview>
		</div>
	</section>

	<!-- 2. Who can sign in? -->
	<section class="paper question" id="q-signin" aria-labelledby="h-signin">
		<div class="plate">
			<h2 id="h-signin">2. Who can sign in?</h2>
			<span class="label">{teamWords}</span>
		</div>
		<div class="q-cols">
			<div class="q-controls">
				<p>Only the people listed here can open Volunteer HQ with their Google account. Volunteers do not sign in here; they use their own link.</p>
				<ul class="paper lines">
					{#each data.members as m (m.id)}
						<li>
							<div class="member-top">
								<strong>{m.name?.trim() || m.email}</strong>{#if m.name?.trim()}<span class="quiet"> · {m.email}</span>{/if}
								<span class="pill" class:gap={m.role === 'viewer'}>{m.role === 'organizer' ? 'Organizer' : 'Viewer'}{m.isYou ? ' (you)' : ''}</span>
								{#if !m.canRemove}<p class="note">The only organizer. Add another before you can remove this one.</p>{/if}
							</div>
							<div class="member-actions">
								<form method="POST" action="?/rename" class="rename">
									<input type="hidden" name="id" value={m.id} />
									<label for={`name-${m.id}`} class="sr">{m.isYou ? 'Your name' : 'Their name'}</label>
									<input id={`name-${m.id}`} type="text" name="name" value={m.name ?? ''} placeholder="Name to show" autocomplete={m.isYou ? 'name' : 'off'} />
									<Button variant="row">Save name</Button>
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
							</div>
						</li>
					{/each}
				</ul>

				<form method="POST" action="?/add" class="sub-box">
					<h3>Add someone to your team</h3>
					<div class="field">
						<label for="email">Their email: the Google account they will sign in with</label>
						<input id="email" type="email" name="email" />
						<p class="note">What this changes: lets that Google account sign in right away.</p>
					</div>
					<div class="field">
						<label for="name">Their name</label>
						<input id="name" type="text" name="name" />
						<p class="note">What this changes: shown on call history and the call script. Leave blank to show the email.</p>
					</div>
					<fieldset>
						<legend>What they can do</legend>
						<label class="choice"><input type="radio" name="role" value="organizer" checked /><span><strong>Organizer</strong>: everything you can do.</span></label>
						<label class="choice"><input type="radio" name="role" value="viewer" /><span><strong>Viewer</strong>: sees the schedule and the petition count, short names only. No phones, no addresses, no changes.</span></label>
					</fieldset>
					<p><Button variant="action">Let them sign in</Button></p>
				</form>
			</div>

			<SettingsPreview label="sign in">
				{#snippet tabs()}
					<div class="bank" role="group" aria-label="What to preview">
						<button type="button" aria-pressed={signinTab === 'viewer'} onclick={() => (signinTab = 'viewer')}>Viewer sees</button>
						<button type="button" aria-pressed={signinTab === 'script'} onclick={() => (signinTab = 'script')}>Call script says</button>
					</div>
				{/snippet}
				{#if signinTab === 'viewer'}
					<div class="pv-paper">
						<p class="label quiet">
							{#if viewer}Previewing as <strong>{viewer.name?.trim() || viewer.email}</strong> (Viewer){:else}Nobody is a viewer yet. This is what one would see.{/if}
						</p>
						<div class="pv-surface">
							{#if pv.shift}
								<p><strong>{pv.shift.day} · {pv.shift.where}</strong></p>
								<p class="label">
									{pv.shift.time}: {pv.shift.names.length ? pv.shift.names.join(', ') : 'nobody yet'}{#if pv.shift.open}, {pv.shift.open} open {pv.shift.open === 1 ? 'spot' : 'spots'}{/if}
								</p>
							{:else}
								<p class="label quiet">No shifts in the next four weeks to show.</p>
							{/if}
							<p class="label quiet">No phone numbers, no street addresses, no edit buttons.{petitionOn ? ' Petition shows the count.' : ''}</p>
							<div class="pv-rule">
								{#if pv.privateShift && viewer?.sees_private}
									<p><span class="pill gap">Private</span> <strong>{pv.privateShift.day} · {pv.privateShift.where}</strong></p>
									<p class="label quiet">Shown because "Let them see private events" is on.</p>
								{:else if pv.privateShift}
									<p class="label quiet">Private events, like {pv.privateShift.where} on {pv.privateShift.day}, are hidden from {viewer ? 'this viewer' : 'viewers'}.</p>
								{:else}
									<p class="label quiet">No private events in the next four weeks. Viewers see one only when you let them.</p>
								{/if}
							</div>
						</div>
					</div>
				{:else}
					<div class="pv-paper">
						<p class="label quiet">The call script when <strong>{yourName}</strong> is signed in</p>
						<div class="pv-surface">
							<p>"Hi {pv.callee ?? 'there'}, this is <strong>{yourName}</strong> with {g.name}. ..."</p>
							<p class="label quiet">Call history says: <strong>{yourName}</strong> called.</p>
						</div>
					</div>
				{/if}
			</SettingsPreview>
		</div>
	</section>

	<!-- 3. Where does your team make changes? -->
	<section class="paper question" id="q-workbook" aria-labelledby="h-workbook">
		<div class="plate">
			<h2 id="h-workbook">3. Where does your team make changes?</h2>
			<span class="label">{WAYS.find((w) => w.key === way)?.badge}</span>
		</div>
		<div class="q-cols">
			<div class="q-controls">
				{#if g.mode === 'moved'}
					<p><strong>You moved over.</strong> You work in the app now, and the workbook is no longer read.</p>
					<p class="note">What this changes: you book people, edit places and undo any change right here.</p>
					{#if g.canMoveBack}
						<p>Nothing has been changed in the app yet, so you can still go back to the workbook.</p>
						<form method="POST" action="?/moveback"><Button variant="action">Move back to the workbook</Button></form>
					{:else}
						<p class="quiet">To leave, take a copy of everything. It opens in Excel or Google Sheets.</p>
					{/if}
					<p><Button variant="action" href="/export">Take a copy of everything</Button></p>
					<p class="note">Take a copy downloads the schedule, the people and the sheets as one spreadsheet.</p>
				{:else if !g.connected}
					<p>No Google workbook is connected yet. Connect the sheet you use now, or start in the app and bring in a list of people.</p>
					<div class="row">
						<Button variant="action" href="/home/connect">Connect your workbook</Button>
						<Button variant="action" href="/settings/move">Start working in the app</Button>
					</div>
					<p class="note">What this changes: starting in the app sets up an empty schedule, so you can bring in people and add places here.</p>
				{:else}
					<p><strong>{g.lastMatched}</strong></p>
					{#if g.mode === 'synced'}
						<p>Changes made here also go into the workbook. The workbook is still read.</p>
						<div class="row">
							{#if data.isOperator}
								<form method="POST" action="?/syncoff"><Button variant="action">Stop writing to the workbook</Button></form>
							{/if}
							<Button variant="action" href="/home/connect">Workbook settings and counts</Button>
						</div>
						<form method="POST" action="?/setupform" class="sub-box">
							<h3>Volunteers without their link</h3>
							<p class="label">Anyone can find themself by phone or email and book one shift, which shows up on your list to check. Someone not on People goes to the Onboarding form.</p>
							<label for="setup">The Onboarding form's address</label>
							<input id="setup" type="url" name="url" value={setupUrl} oninput={(e) => (setupUrl = e.currentTarget.value)} placeholder="https://" />
							<p class="note">What this changes: sends someone the sign-up link cannot find to this form, instead of a dead end.</p>
							<p><Button variant="action">Save</Button></p>
						</form>
					{:else}
						<p>Your Google Sheet is the place where changes are made. Volunteer HQ reads it every 15 minutes through the day.</p>
						{#if data.isOperator}
							<div class="sub-box">
								<h3>Write changes to the workbook</h3>
								<p class="label">Volunteers get their own links to book shifts, and those bookings also go into the workbook. The workbook is still read.</p>
								<form method="POST" action="?/sync"><Button variant="action">Write changes to the workbook too</Button></form>
							</div>
						{/if}
						<p><Button variant="action" href="/home/connect">Workbook settings and counts</Button></p>
						<div class="sub-box">
							<h3>Move over</h3>
							<p class="label">When you are ready, the app becomes the place where you make changes. Volunteers get their own links. You can go back until you make the first change.</p>
							<p><Button variant="primary" href="/settings/move">Get ready to move over</Button></p>
						</div>
					{/if}
				{/if}
			</div>

			<SettingsPreview label="where you edit">
				{#snippet tabs()}
					<div class="bank" role="group" aria-label="Look at each way of working">
						{#each WAYS as w (w.key)}
							<button type="button" aria-pressed={seen === w.key} onclick={() => (lookAt = w.key)}>{w.label}{w.key === way ? ' (now)' : ''}</button>
						{/each}
					</div>
				{/snippet}
				<div class="pv-paper">
					{#if seen === 'mirror'}
						<p><strong>Schedule shows:</strong> what the workbook says</p>
						<div class="pv-surface">
							<p class="label quiet">To change who goes where, change the workbook. The app shows it within 15 minutes.</p>
							<p class="label"><strong>No "Put someone somewhere" key</strong> in the app yet.</p>
							<p class="label"><strong>Volunteer links:</strong> off until you write to the workbook or move over.</p>
						</div>
					{:else if seen === 'synced'}
						<p><strong>Schedule and the sign-up link show:</strong></p>
						<div class="pv-surface">
							<p class="label"><span class="pill ready">Writing too</span> A booking fills an open Shifts row in your Google Sheet.</p>
							<p class="label"><strong>When a volunteer types a phone or email nobody has:</strong></p>
							<p class="label">
								{#if /^https:\/\/\S+$/.test(setupUrl.trim())}They go to <a href={setupUrl.trim()} target="_blank" rel="noopener">{setupUrl.trim()}</a>{:else if setupUrl.trim()}<span class="quiet">The address needs to start with https:// before they can be sent there.</span>{:else}<span class="quiet">No Onboarding form yet: they see a note to ask you instead.</span>{/if}
							</p>
						</div>
					{:else if seen === 'moved'}
						<p><strong>Schedule and Places show:</strong> changes made in the app</p>
						<div class="pv-surface">
							<p class="label"><span class="pill ready">The app is home</span> <strong>Put someone somewhere</strong>, <strong>Add a place</strong> and <strong>Undo</strong> are all on.</p>
							<p class="label"><strong>All 3 volunteer links</strong> in question 4 are on.</p>
						</div>
					{:else}
						<p><strong>Right now:</strong> waiting for a starting list</p>
						<div class="pv-surface">
							<p class="label quiet">Connect a Google Sheet for the app to read, or start in the app without one.</p>
						</div>
					{/if}
					{#if seen !== way}<p class="label quiet">This is a look only. Your group works the way marked "now".</p>{/if}
				</div>
			</SettingsPreview>
		</div>
	</section>

	<!-- 4. Which links can you share with volunteers? -->
	<section class="paper question" id="q-links" aria-labelledby="h-links">
		<div class="plate">
			<h2 id="h-links">4. Which links can you share with volunteers?</h2>
			<span class="label">{linkCount ? `${linkCount} ${linkCount === 1 ? 'link' : 'links'} on` : 'Off until you write to the workbook or move over'}</span>
		</div>
		<div class="q-cols">
			<div class="q-controls">
				{#if !joinOn}
					<p class="attention">These links turn on when you write changes to the workbook, or move over to the app, in question 3.</p>
					<p class="note">What this changes: right now nobody can open a sign-up link. Volunteers ask you instead.</p>
				{:else}
					<div class="sub-box">
						<p>For volunteers already on People. They type their phone number or email and go to their own page to book. Someone not found is sent to the Onboarding form.</p>
						<CopyBlock label="Sign-up link" text={`${data.origin}/join/${g.slug}`} />
					</div>
					{#if publicOn}
						<div class="sub-box">
							<p>For new volunteers. It signs them up and lets them pick spots. Each new sign-up waits for you to mark them reviewed before the sign-up link opens their page.</p>
							<CopyBlock label="Sign-up form link" text={`${data.origin}/join/${g.slug}/new`} />
						</div>
						<div class="sub-box">
							<p>For volunteers who have no spot that works. They say which days they are free, and you match them to spots.</p>
							<CopyBlock label="When are you free link" text={`${data.origin}/free/${g.slug}`} />
						</div>
					{:else}
						<div class="sub-box dim">
							<div class="row"><strong class="grow">Sign-up form link</strong><span class="tag">After you move over</span></div>
							<p class="note">For new volunteers. It opens once you move over to the app. Until then, new volunteers use your Onboarding form.</p>
						</div>
						<div class="sub-box dim">
							<div class="row"><strong class="grow">When are you free link</strong><span class="tag">After you move over</span></div>
							<p class="note">For volunteers with no spot that works. It opens once you move over to the app.</p>
						</div>
					{/if}
				{/if}
			</div>

			<SettingsPreview label="volunteer links" who={joinOn ? undefined : 'Volunteers see'}>
				{#snippet tabs()}
					{#if joinOn}
						<div class="bank" role="group" aria-label="Which link to preview">
							<button type="button" aria-pressed={linkSeen === 'join'} onclick={() => (linkTab = 'join')}>Sign-up link</button>
							{#if publicOn}
								<button type="button" aria-pressed={linkSeen === 'new'} onclick={() => (linkTab = 'new')}>Sign-up form</button>
								<button type="button" aria-pressed={linkSeen === 'free'} onclick={() => (linkTab = 'free')}>When are you free</button>
							{/if}
						</div>
					{:else}
						<span class="pill">Volunteers see</span>
					{/if}
				{/snippet}
				<div class="pv-paper">
					{#if !joinOn}
						<p><strong>If someone opens a sign-up link today:</strong></p>
						<div class="pv-surface"><p class="label quiet">The links are not open yet, while your group only reads the workbook.</p></div>
					{:else if linkSeen === 'join'}
						<div class="pv-surface">
							<p class="label quiet">{g.name}</p>
							<p><strong>Book a shift</strong></p>
							<p class="label"><strong>Your phone number or email</strong></p>
							<p class="window label quiet">&nbsp;</p>
							<p><span class="fake-key fill">Continue</span></p>
						</div>
					{:else if linkSeen === 'new'}
						<div class="pv-surface">
							<p class="label quiet">{g.name}</p>
							<p><strong>Sign up to volunteer</strong></p>
							<p class="label">Their name, email and phone, then open spots to pick.</p>
							<p class="label quiet">Each new sign-up waits on your list for you to mark them reviewed.</p>
						</div>
					{:else}
						<div class="pv-surface">
							<p class="label quiet">{g.name}</p>
							<p><strong>When are you free?</strong></p>
							<p class="label">They pick the days and times that work, and you match them to a spot.</p>
						</div>
					{/if}
				</div>
			</SettingsPreview>
		</div>
	</section>

	<!-- 5. How do volunteers reach you if their link is off? -->
	<section class="paper question" id="q-reach" aria-labelledby="h-reach">
		<div class="plate">
			<h2 id="h-reach">5. How do volunteers reach you if their link is off?</h2>
			<span class="label">How volunteers reach you</span>
		</div>
		<div class="q-cols">
			<form method="POST" action="?/reach" class="q-controls">
				<p>Shown on a volunteer's page when their link is turned off, so they know who to ask for a new one. Leave a box empty to hide it.</p>
				<div class="field">
					<label for="cname">Your name, as volunteers know you</label>
					<input id="cname" type="text" name="name" autocomplete="off" value={cname} oninput={(e) => (cname = e.currentTarget.value)} />
					<p class="note">What this changes: sets the name in "Ask {reachWho} for a new link".</p>
				</div>
				<div class="field">
					<label for="cphone">Phone for calls and texts</label>
					<input id="cphone" type="tel" name="phone" autocomplete="off" value={cphone} oninput={(e) => (cphone = e.currentTarget.value)} />
					<p class="note">What this changes: shows Call and Message keys on the turned-off page. Clear it to hide them.</p>
				</div>
				<div class="field">
					<label for="cemail">Email</label>
					<input id="cemail" type="email" name="email" autocomplete="off" value={cemail} oninput={(e) => (cemail = e.currentTarget.value)} />
					<p class="note">What this changes: shows an Email key and your address. Clear it to hide email.</p>
				</div>
				<p><Button variant="action">Save</Button></p>
			</form>

			<SettingsPreview label="how volunteers reach you" who="Volunteers see">
				<div class="pv-paper">
					<p class="label quiet"><strong>This link is turned off</strong></p>
					<div class="pv-surface">
						<h3>Ask {reachWho} for a new link</h3>
						{#if !cphone.trim() && !cemail.trim()}
							<p class="label quiet">Ask your organizer for a new link. Add a phone or email so volunteers get keys here.</p>
						{:else}
							{#if cphone.trim()}<p class="big">{cphone.trim()}</p>{/if}
							<div class="row">
								{#if cphone.trim()}
									<span class="fake-key fill">Call {reachWho}</span>
									<span class="fake-key">Message {reachWho}</span>
								{/if}
								{#if cemail.trim()}<span class="fake-key" class:fill={!cphone.trim()}>Email {reachWho}</span>{/if}
							</div>
							{#if cemail.trim()}<p class="label quiet">Email: {cemail.trim()}</p>{/if}
						{/if}
					</div>
				</div>
			</SettingsPreview>
		</div>
	</section>

	<!-- 6. What time zone are your shifts in? -->
	<section class="paper question" id="q-zone" aria-labelledby="h-zone">
		<div class="plate">
			<h2 id="h-zone">6. What time zone are your shifts in?</h2>
			<span class="label">{ZONE_NAMES[g.zone] ?? g.zone.replace('_', ' ')}</span>
		</div>
		<div class="q-cols">
			<form method="POST" action="?/zone" class="q-controls">
				<div class="field">
					<label for="zone">Your time zone</label>
					<select id="zone" name="zone" onchange={(e) => (zone = e.currentTarget.value)}>
						{#each data.zones as z (z)}<option value={z} selected={z === g.zone}>{z.replace('_', ' ')}{ZONE_NAMES[z] ? ` (${ZONE_NAMES[z]})` : ''}</option>{/each}
					</select>
					<p class="note">What this changes: what "today" is, when shift check-ins are due, and the clock shown on times.</p>
				</div>
				<p><Button variant="action">Save</Button></p>
			</form>

			<SettingsPreview label="time zone" who="Schedule and the status line show">
				<div class="pv-paper">
					<div class="pv-surface">
						<p class="label quiet"><strong>In {zoneName} time</strong></p>
						<p>Today is <strong>{dateWords(todayIn(zone, nowAt))}</strong>.</p>
						<p class="label">The time when this page opened: <strong>{clockAt(nowAt, zone)}</strong></p>
						{#if pv.shift}
							<p class="label quiet">Your next shift, {pv.shift.day} at {pv.shift.where}, keeps its times as typed: {pv.shift.time}.</p>
						{/if}
					</div>
				</div>
			</SettingsPreview>
		</div>
	</section>

	<!-- 7. What is your signature goal? -->
	<section class="paper question" id="q-goal" aria-labelledby="h-goal">
		<div class="plate">
			<h2 id="h-goal">7. What is your signature goal?</h2>
			<span class="label">{petitionOn ? 'On, on Petition' : 'Paused: Petition is off'}</span>
		</div>
		<div class="q-cols">
			<div class="q-controls">
				{#if !petitionOn}
					<div class="attention stack">
						<p><strong>Petition is turned off in question 1.</strong> The saved goal is kept, and it is paused until you turn Petition back on.</p>
						<form method="POST" action="?/petition">
							<input type="hidden" name="on" value="1" />
							<Button variant="row">Turn Petition back on</Button>
						</form>
					</div>
				{/if}
				{#if data.settings.from === 'workbook'}
					<p class="attention" class:dim={!petitionOn}>
						While the workbook is read, the Settings at the bottom of its Home tab set these:
						a goal of <strong>{data.settings.goal?.toLocaleString('en-US') ?? 'none'}</strong>{#if data.settings.deadline} by <strong>{data.settings.deadline}</strong>{/if},
						a weekly goal of <strong>{data.settings.weeklyGoal?.toLocaleString('en-US') ?? 'none'}</strong>,
						and a pickup overdue after <strong>{data.settings.overdueDays} days</strong>. Change them there. What you save here is used after the move.
					</p>
				{/if}
				<form method="POST" action="?/goal" class="stack" class:dim={!petitionOn}>
					<div class="field">
						<label for="sig">Signatures needed</label>
						<input id="sig" type="number" name="signatures" min="1" value={sigGoal} oninput={(e) => (sigGoal = e.currentTarget.value)} />
						<p class="note">What this changes: the target bar and the count still needed on Petition.</p>
					</div>
					<div class="field">
						<label for="by">By this date (you can leave this empty)</label>
						<input id="by" type="date" name="by" value={sigBy} oninput={(e) => (sigBy = e.currentTarget.value)} />
						<p class="note">What this changes: how many signatures a day you need to finish on time.</p>
					</div>
					<div class="field">
						<label for="weekly">Signatures a week (you can leave this empty)</label>
						<input id="weekly" type="number" name="weekly" min="1" value={sigWeekly} oninput={(e) => (sigWeekly = e.currentTarget.value)} />
						<p class="note">What this changes: the weekly target line on the Petition week-by-week chart.</p>
					</div>
					<div class="field">
						<label for="overdue">Days sheets can be out before a pickup is overdue (empty means 10)</label>
						<input id="overdue" type="number" name="overdue" min="1" value={sigOverdue} oninput={(e) => (sigOverdue = e.currentTarget.value)} />
						<p class="note">What this changes: flags holders on Petition and Pipeline when sheets have been out longer than this.</p>
					</div>
					<p><Button variant="action">Save the goal</Button></p>
				</form>
			</div>

			<SettingsPreview label="signature goal" who="Petition and Pipeline show" dim={!petitionOn}>
				<div class="pv-paper">
					<div class="pv-surface">
						<p class="big">{n(pv.signatures)} <span class="label quiet">{goalN ? `of ${n(goalN)} signatures (${pct}%)` : 'signatures so far. Write a goal to see the bar.'}</span></p>
						{#if goalN}
							<span class="goal-track" aria-hidden="true"><span class="goal-fill" style={`width:${pct}%`}></span></span>
						{/if}
						<p class="label">
							{#if goalN && daysLeft !== null && daysLeft > 0}
								Need <strong>{n(Math.ceil(left / daysLeft))} a day</strong> over {daysLeft} {daysLeft === 1 ? 'day' : 'days'} to reach {n(goalN)} by {dateWords(sigBy)}.
							{:else if goalN && daysLeft !== null}
								The date has passed. {n(left)} still needed.
							{:else}
								Write a date to see the pace needed each day.
							{/if}
						</p>
						{#if weeklyN}<p class="label quiet">Weekly target line: <strong>{n(weeklyN)} signatures a week</strong></p>{/if}
						<p class="label"><span class="pill gap">Overdue</span> Sheets out more than <strong>{overdueN} {overdueN === 1 ? 'day' : 'days'}</strong> are flagged for a pickup.</p>
					</div>
				</div>
			</SettingsPreview>
		</div>
	</section>

	<!-- 8. How do petition sheets move and come back? -->
	<section class="paper question" id="q-sheets" aria-labelledby="h-sheets">
		<div class="plate">
			<h2 id="h-sheets">8. How do petition sheets move and come back?</h2>
			<span class="label">{petitionOn ? 'On, on Petition and Updates' : 'Paused: Petition is off'}</span>
		</div>
		<div class="q-cols">
			<div class="q-controls">
				{#if !petitionOn}
					<div class="attention stack">
						<p><strong>Petition is turned off in question 1.</strong> The saved drop spots and runners are kept, and they are paused until you turn Petition back on.</p>
						<form method="POST" action="?/petition">
							<input type="hidden" name="on" value="1" />
							<Button variant="row">Turn Petition back on</Button>
						</form>
					</div>
				{/if}
				<form method="POST" action="?/sheets" class="stack" class:dim={!petitionOn}>
					<!-- Two roles move sheets (Dom, 2026-12-06): keepers take them at a place and need an app login;
					     runners carry them between people and use their own link. Side by side so the difference shows. -->
					<div class="roles">
						<section class="role" aria-labelledby="role-keepers">
							<h3 id="role-keepers">Petition Keepers</h3>
							<p class="label">Take signed sheets at a drop spot and confirm them on Updates.</p>
							<strong class="role-tag">Needs an app login</strong>
							<h4>Where volunteers can drop signed sheets</h4>
							<p class="hint">For example: Office front desk, weekdays 9 to 5</p>
							{#each g.spotRows as row, i (i)}
								<div class="spot">
									<label for={`spot-name-${i}`} class="label">Place {i + 1}, and a short note</label>
									<input id={`spot-name-${i}`} type="text" name="spot_name" maxlength="120" autocomplete="off" value={row.name} oninput={(e) => (spots = spots.map((s, j) => (j === i ? { ...s, name: e.currentTarget.value } : s)))} />
									<label for={`spot-taker-${i}`} class="label">Who takes sheets here</label>
									<select id={`spot-taker-${i}`} name="spot_taker" onchange={(e) => (spots = spots.map((s, j) => (j === i ? { ...s, taker: e.currentTarget.value } : s)))}>
										<option value="" selected={!row.taker || row.orphaned}>Nobody set</option>
										{#each data.members as m (m.id)}
											<option value={m.email} selected={m.email === row.taker}>{m.name?.trim() || m.email}</option>
										{/each}
									</select>
									{#if row.orphaned}<span class="tag">Nobody takes sheets here: {row.taker} is no longer on the team. Pick a new keeper.</span>{/if}
								</div>
							{/each}
							<p class="note">What this changes: listed on every volunteer's own page, and tells Updates whose list gets each drop-off. Only your team is listed: add someone in question 2 to make them a keeper.</p>
						</section>
						<section class="role" aria-labelledby="role-runners">
							<h3 id="role-runners">Runners</h3>
							<p class="label">Carry sheets between volunteers and to the keepers.</p>
							<strong class="role-tag nologin">No login: they use their own link</strong>
							{#if data.runners.length}
								<ul class="runners">
									{#each data.runners as r (r.key)}
										<li>
											<span class="disc" aria-hidden="true">{r.initials}</span>
											{#if peopleShown}<a href={`/people/${encodeURIComponent(r.key)}`}>{r.name}</a>{:else}<strong>{r.name}</strong>{/if}
											{#if r.part}<span class="quiet label">{r.part}</span>{/if}
										</li>
									{/each}
								</ul>
							{:else}
								<p class="quiet">Nobody is a runner yet.</p>
							{/if}
							<p class="note">What this changes: runners show in the runner picker on Pipeline and get a Sheet Runs link.</p>
							<p class="hint">To add a runner, open them on People and turn on <strong>Can deliver and pick up petition sheets</strong>.</p>
							{#if peopleShown}<p><a href="/people?show=all">Go to People</a></p>{/if}
						</section>
					</div>
					<div class="field">
						<label class="choice"><input type="checkbox" name="print_own" value="1" checked={g.printOwn} onchange={(e) => (printOwn = e.currentTarget.checked)} /><span><strong>Volunteers may print their own sheets</strong></span></label>
						<p class="note">What this changes: volunteers can choose "I can print my own sheets" when they book a shift.</p>
					</div>
					<p><Button variant="action">Save</Button></p>
				</form>
			</div>

			<SettingsPreview label="petition sheets" who="Volunteers and keepers see" dim={!petitionOn}>
				<div class="pv-paper">
					<div class="pv-surface">
						<p><strong>A volunteer's own page shows:</strong></p>
						<p class="label">Where to drop signed sheets:</p>
						{#if spots.some((s) => s.name.trim())}
							<ul class="drops">
								{#each spots.filter((s) => s.name.trim()) as s, i (i)}
									<li class="label"><strong>{s.name.trim()}</strong><br /><span class="quiet">Keeper on Updates: {s.taker ? keeperName(s.taker) : 'Nobody set yet'}</span></li>
								{/each}
							</ul>
						{:else}
							<p class="label quiet">No drop spots listed yet.</p>
						{/if}
						<p class="label pv-rule">
							<strong>Printing sheets when booking:</strong>
							{#if printOwn}<span class="pill ready">Allowed</span> Volunteers see "I can print my own sheets".{:else}<span class="pill">Not offered</span> The choice to print their own is not shown.{/if}
						</p>
					</div>
				</div>
			</SettingsPreview>
		</div>
	</section>
</main>

<style>
	.settings {
		display: flex;
		flex-direction: column;
		gap: var(--gap-row);
	}
	.settings p,
	.settings h3,
	.settings h4,
	.page-list,
	.impacts,
	.runners,
	.drops {
		margin: 0;
	}
	/* The jump bar: one key per question. */
	.jump {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.jump a {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		padding: 0 var(--space-3);
		border-radius: var(--radius);
		background: var(--paper);
		border: 1px solid var(--paper-edge);
		font-size: var(--fs-label);
		font-weight: 700;
		text-decoration: none;
	}
	.jump a:hover {
		border-color: var(--link);
		text-decoration: underline;
	}
	.jump a.muted {
		color: var(--text-muted);
		background: var(--section-050);
	}
	.question {
		scroll-margin-top: calc(var(--control-h) * 2);
	}
	/* Controls on the left, the preview on the right; stacked on a phone. */
	.q-cols {
		display: grid;
		grid-template-columns: minmax(0, 1.18fr) minmax(0, 0.92fr);
		gap: var(--space-4);
		align-items: start;
		padding: var(--space-4);
	}
	@media (max-width: 54rem) {
		.q-cols {
			grid-template-columns: minmax(0, 1fr);
			padding: var(--pad-card);
		}
	}
	.q-controls {
		display: flex;
		flex-direction: column;
		gap: var(--gap-item);
		min-width: 0;
	}
	.note {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.sub-box {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--pad-card);
		background: var(--section-050);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
	}
	.dim {
		opacity: 0.55;
	}
	input[type='text'],
	input[type='email'],
	input[type='tel'],
	input[type='url'],
	input[type='date'],
	select {
		width: 100%;
		max-width: 100%;
		min-width: 0;
	}

	/* 1. The page switches. */
	.page-list {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		background: var(--paper);
	}
	.page-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--space-3);
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
	}
	.page-row:first-child {
		border-top: 0;
	}
	.page-row.is-off {
		background: var(--section-050);
	}
	.page-row.is-off .page-name strong {
		color: var(--text-muted);
		text-decoration: line-through;
	}
	.page-info {
		flex: 1 1 13rem;
		min-width: 0;
	}
	.page-name {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.switch {
		font-size: var(--fs-label);
		font-weight: 700;
		flex: none;
	}
	.switch[aria-pressed='true'] {
		background: var(--success-wash);
		background-image: none;
		border-color: var(--success-fill);
		color: var(--success);
		box-shadow: var(--bevel-hi), var(--drop);
	}
	.switch[aria-pressed='false'] {
		background: var(--sunk);
		background-image: none;
		border-color: var(--section-400);
		box-shadow: var(--inset-key);
	}
	.switch:disabled {
		cursor: not-allowed;
		text-decoration: none;
	}
	.switch-dot {
		width: var(--dot-sm);
		height: var(--dot-sm);
		border-radius: 50%;
		flex: none;
		background: var(--section-600);
	}
	.switch[aria-pressed='true'] .switch-dot {
		background: var(--success-fill);
	}
	.mini-bar {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
		padding: var(--space-2);
		background-color: var(--metal-lo);
		background-image: var(--metal);
		border: 1px solid var(--metal-edge);
		border-radius: var(--radius);
	}
	.mini-tab {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		padding: 0 var(--space-2);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		background: var(--surface-raised);
		border: 1px solid var(--paper-edge);
		color: var(--text-strong);
	}
	.mini-tab.off {
		background: var(--section-100);
		border-style: dashed;
		color: var(--text-muted);
		text-decoration: line-through;
	}
	.impacts {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		font-size: var(--fs-label);
	}
	.impacts li {
		padding-left: var(--space-3);
		border-left: 3px solid var(--section-300);
	}
	.impacts li.gone {
		border-left-color: var(--limonite-fill);
		color: var(--limonite-ink);
		font-weight: 700;
	}

	/* The preview's papers. */
	.pv-paper,
	.pv-surface {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--pad-card);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		background: var(--surface-raised);
	}
	.pv-surface {
		background: var(--surface);
	}
	.pv-rule {
		padding-top: var(--space-2);
		border-top: 1px solid var(--rule);
	}
	/* A key drawn in a preview: it looks like the real one and does nothing. */
	.fake-key {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		padding: 0 var(--space-3);
		border-radius: var(--radius);
		font-weight: 700;
		background-color: var(--metal-lo);
		background-image: var(--metal);
		border: 1px solid var(--control-edge);
		color: var(--text-strong);
	}
	.fake-key.fill {
		background: var(--accent-fill);
		border-color: var(--accent-fill);
		color: var(--accent-on-fill);
	}

	/* 2. Team rows. */
	.member-top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
	}
	.member-top .note {
		flex-basis: 100%;
	}
	.member-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
	}
	.rename {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		flex: 1 1 14rem;
	}
	.rename input {
		flex: 1 1 9rem;
		width: auto;
	}

	/* 7. The goal bar. */
	.goal-track {
		display: block;
		height: var(--space-4);
		background: var(--well);
		border: 1px solid var(--well-edge);
		border-radius: var(--space-4);
		overflow: hidden;
		box-shadow: var(--inset);
	}
	.goal-fill {
		display: block;
		height: 100%;
		background: var(--accent-fill);
	}

	/* 8. The two roles that move sheets, side by side; stacked on a phone. */
	.roles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
		gap: var(--space-3);
	}
	.role {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--pad-card);
		border: 1px solid var(--rule);
		border-top: 4px solid var(--section-800);
		border-radius: var(--radius);
		background: var(--surface-raised);
	}
	/* Each role's login need as a tag: graphite for keepers (an app account), malachite for runners (none). */
	.role-tag {
		display: block;
		width: fit-content;
		padding: 0 var(--space-2);
		border-left: 4px solid var(--section-800);
		border-radius: var(--radius-key);
		background: var(--section-150);
		color: var(--section-800);
		font-size: var(--fs-label);
	}
	.role-tag.nologin {
		border-left-color: var(--success-fill);
		background: var(--success-wash);
		color: var(--success);
	}
	.spot {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-2);
		background: var(--surface);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
	}
	.spot .tag {
		white-space: normal;
	}
	.runners,
	.drops {
		list-style: none;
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
</style>
