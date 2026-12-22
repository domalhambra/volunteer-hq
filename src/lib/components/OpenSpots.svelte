<script lang="ts">
	import type { OpenSpot } from '../server/app/volunteer';
	import { emptyWardLine, overlapsHeld, TIME_WORDS, wardParam, widerWhen, type SpotQuery } from '../schedule/spotFilter';
	import type { Ward } from '../schedule/wards';
	import { compareVolunteerSpots, isVolunteerPriority, volunteerPriorityRank } from '../schedule/priorities';
	import { dayGroups } from '../schedule/dayGroups';
	import { dateWords, timeWords } from '../schedule/dates';
	import Button from './Button.svelte';
	import PriorityStar from './PriorityStar.svelte';
	import SwitchBank from './SwitchBank.svelte';

	// The open spots as a volunteer sees them: filters as links, a count, and one
	// plain POST form of checkboxes. `spots` are the ones that pass the filters,
	// `total` is how many there were before them, `held` are the times the person
	// already has, and `action` is where the form posts. A `swap` on the query is
	// sent along as a hidden field and kept in the filter links. Task 12 reuses this.
	let {
		spots,
		total,
		held,
		query,
		wards = [],
		action,
		formId,
		picked = [],
		title = 'Open shifts',
		hint = 'Check every shift you can do',
		primary = true
	}: {
		spots: OpenSpot[];
		total: number;
		held: { start: Date; end: Date }[];
		query: SpotQuery & { swap?: string | null };
		/** The wards offered as Ward filter keys: those with an open spot, in Ward 1 to 8 order. */
		wards?: Ward[];
		action: string;
		/** Gives the form an id, so fields elsewhere on the page can join it with their `form` attribute (the sign-up page). */
		formId?: string;
		/** With `formId`: the filters are submit keys of that form (so typed fields stay), and these spots start checked. */
		picked?: string[];
		title?: string;
		hint?: string;
		/** False when another key on the page is the one filled key (G21): this one is outlined. */
		primary?: boolean;
	} = $props();

	const SHOWN_DAYS = 4;
	const WHENS = [
		['3d', 'Next 3 days'],
		['week', 'This week'],
		['2w', 'Next 2 weeks']
	] as const;
	const TIMES = TIME_WORDS;

	const link = (over: Partial<SpotQuery>) => {
		const q = { ...query, ...over };
		const p = new URLSearchParams({ when: q.when, tod: q.tod });
		if (q.ward) p.set('ward', wardParam(q.ward));
		if (query.swap) p.set('swap', query.swap);
		return `?${p}#open-spots`;
	};

	// A filter as the value its submit key posts: the one setting it changes.
	const setting = (over: Partial<SpotQuery>) => Object.entries(over).map(([k, v]) => `${k}:${k === 'ward' && v ? wardParam(v as Ward) : (v ?? '')}`)[0];
	const bank = (items: { label: string; over: Partial<SpotQuery>; current: boolean }[]) =>
		items.map((i) => ({ href: link(i.over), value: setting(i.over), label: i.label, current: i.current }));

	const days = $derived(
		[...new Set(spots.map((s) => s.date))].sort().map((date) => ({
			date,
			list: spots.filter((s) => s.date === date).sort((a, b) => compareVolunteerSpots({ rank: volunteerPriorityRank(a), start: a.start, place: a.where }, { rank: volunteerPriorityRank(b), start: b.start, place: b.where }))
		})).map((d) => ({ ...d, groups: dayGroups(d.list, isVolunteerPriority) }))
	);
	const first = $derived(days.slice(0, SHOWN_DAYS));
	const later = $derived(days.slice(SHOWN_DAYS));
	const laterCount = $derived(later.reduce((n, d) => n + d.list.length, 0));
	const wider = $derived(widerWhen(query.when));
	const spotWords = (open: number, spots?: number) =>
		spots !== undefined ? `${open} of ${spots} shifts open` : `${open} ${open === 1 ? 'shift' : 'shifts'} open`;
	const clashes = (s: OpenSpot) => overlapsHeld(s, held);
	const anyClash = $derived(spots.some(clashes));
	const emptyWardNote = $derived(emptyWardLine(query.ward, spots));
	const index = (s: OpenSpot) => spots.indexOf(s);
</script>

{#snippet row(s: OpenSpot)}
	{@const clash = clashes(s)}
	<li class:clash class:is-priority={isVolunteerPriority(s)}>
		<label for={`spot-${index(s)}`} class="what">
			{#if isVolunteerPriority(s)}<PriorityStar />{/if}
			<strong>{s.where}</strong>
			<span class="quiet">{timeWords(s.start, s.end)} · {spotWords(s.open, s.spots)}{s.ward ? ` · ${s.ward}` : ''}{s.part ? ` · ${s.part}` : ''}</span>
			{#if s.address}<span class="quiet">{s.address}</span>{/if}
			{#if clash}<span class="why">A shift at the same time as one of yours can't be checked.</span>{/if}
		</label>
		<label class="key key-row take" aria-disabled={clash ? 'true' : undefined}>
			{#if clash}
				<input type="checkbox" id={`spot-${index(s)}`} disabled aria-label={`Can't take this shift: ${s.where}, ${dateWords(s.date)}, ${timeWords(s.start, s.end)}`} />
			{:else}
				<input type="checkbox" id={`spot-${index(s)}`} name="shift" value={s.key} checked={picked.includes(s.key)} aria-label={`Take this shift: ${s.where}, ${dateWords(s.date)}, ${timeWords(s.start, s.end)}`} />
			{/if}
			Take this shift
		</label>
	</li>
{/snippet}

{#snippet day(d: (typeof days)[number])}
	<li class="dayhead">{dateWords(d.date)}</li>
	<!-- A day with priority shifts splits in two groups, as on the Volunteer Scheduling Page (2026-12-13); a day without keeps its date alone. -->
	{#each d.groups as g (g.kind)}
		{#if d.groups[0].kind === 'priority'}<li class="grouphead" class:pri={g.kind === 'priority'}><span>{g.head}</span>{' '}<span class="count">{g.count}</span></li>{/if}
		{#each g.rows as s (s.key)}{@render row(s)}{/each}
	{/each}
{/snippet}

<section class="paper panel" id="open-spots">
	<div class="plate"><h2>{title}</h2><span class="label">{hint}</span></div>
	<div class="pad">
		<div class="filters">
			<div class="filter">
				<span class="label">When</span>
				<SwitchBank label="When" form={formId} items={bank(WHENS.map(([v, label]) => ({ label, over: { when: v }, current: query.when === v })))} />
			</div>
			<div class="filter">
				<span class="label">Time of day</span>
				<SwitchBank label="Time of day" form={formId} items={bank(TIMES.map(([v, label]) => ({ label, over: { tod: v }, current: query.tod === v })))} />
			</div>
			{#if wards.length}
				<div class="filter">
					<span class="label">Ward</span>
					<SwitchBank
						label="Ward"
						form={formId}
						items={bank([{ label: 'Any', over: { ward: null }, current: !query.ward }, ...wards.map((w) => ({ label: w, over: { ward: w }, current: query.ward === w }))])}
					/>
				</div>
			{/if}
		</div>
		{#if emptyWardNote}<p class="quiet" role="status">{emptyWardNote}</p>{/if}
		<p class="quiet count">
			Showing {spots.length} of {total} open shifts.
			{#if wider}
				{#if formId}
					<Button variant="row" form={formId} formnovalidate name="filter" value={`when:${wider}`}>Show more days</Button>
				{:else}
					<a href={link({ when: wider })}>Show more days</a>
				{/if}
			{/if}
		</p>

		<form method="POST" {action} id={formId}>
			{#if formId}
				<input type="hidden" name="when" value={query.when} />
				<input type="hidden" name="tod" value={query.tod} />
				<input type="hidden" name="ward" value={query.ward ? wardParam(query.ward) : ''} />
			{/if}
			{#each picked.filter((k) => !spots.some((s) => s.key === k)) as k (k)}<input type="hidden" name="shift" value={k} />{/each}
			{#if query.swap}<input type="hidden" name="swap" value={query.swap} />{/if}
			{#if spots.length === 0}
				<p class="quiet">No open shifts match. Try another filter{wider ? ' or show more days' : ''}.</p>
			{:else}
				<ul class="spots">
					{#each first as d (d.date)}{@render day(d)}{/each}
				</ul>
				{#if later.length}
					<details class="later">
						<summary>Later days · {laterCount} more {laterCount === 1 ? 'shift' : 'shifts'}</summary>
						<ul class="spots">
							{#each later as d (d.date)}{@render day(d)}{/each}
						</ul>
					</details>
				{/if}
				{#if anyClash}<p class="quiet">A shift at the same time as one of yours can't be checked. Check two at the same time and the second is skipped, and the page says so.</p>{/if}
				<div class="signup">
					<Button variant={primary ? 'primary' : 'action'}>Sign me up for the shifts I checked</Button>
					<span class="quiet">Take as many as you like.</span>
				</div>
			{/if}
		</form>
	</div>
</section>

<style>
	.pad,
	form {
		display: flex;
		flex-direction: column;
		gap: var(--gap-item);
	}
	.pad {
		padding: var(--pad-card);
	}
	.filters {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.filter {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--gap-item);
	}
	.filter > .label {
		flex: 0 0 6rem;
	}
	.count,
	p {
		margin: 0;
	}
	.spots {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
	}
	.dayhead {
		font-weight: 700;
		padding: var(--space-3) 0 var(--space-1);
		border-bottom: 1px solid var(--rule);
	}
	.grouphead {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-1) var(--space-3);
		padding: var(--space-2);
		font-weight: 700;
		line-height: var(--lh-tight);
		background: var(--bg);
		border-bottom: 1px solid var(--rule);
	}
	.grouphead.pri {
		background: var(--limonite-wash);
		color: var(--limonite-ink);
		border-bottom-color: var(--limonite-fill);
	}
	.grouphead .count {
		font-weight: 400;
		color: var(--text-muted);
	}
	.grouphead.pri .count {
		color: var(--limonite-ink);
	}
	@media (prefers-contrast: more), (forced-colors: active), print {
		.grouphead.pri {
			background: var(--surface-raised);
			color: var(--text-strong);
		}
	}
	.spots > li:not(.dayhead):not(.grouphead) {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--gap-item);
		padding: var(--space-2) var(--space-2);
		border-bottom: 1px solid var(--rule);
	}
	.spots > li.is-priority:not(.clash) {
		background: var(--limonite-wash);
		border-left: 6px solid var(--limonite-fill);
		border-bottom-color: var(--limonite-fill);
		padding-left: var(--pad-card);
	}
	.spots > li:has(input:checked) {
		background: var(--azurite-wash);
	}
	.spots > li.is-priority:has(input:checked) {
		background: var(--azurite-wash);
		border-left-color: var(--accent-fill);
		border-bottom-color: var(--accent-fill);
	}
	.what {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
		flex: 1 1 12rem;
		font-weight: 400;
	}
	.what strong {
		overflow-wrap: anywhere;
	}
	.take {
		flex: 0 0 11rem;
		justify-content: flex-start;
		font-weight: 600;
	}
	.take input {
		width: 20px;
		height: 20px;
		margin: 0;
		flex: none;
	}
	.clash .what strong {
		color: var(--text-muted);
	}
	.clash .take {
		cursor: not-allowed;
		background: var(--section-100);
		opacity: 0.75;
	}
	.why {
		color: var(--limonite-ink);
	}
	/* The button stays in view while the list scrolls. */
	.signup {
		position: sticky;
		bottom: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--gap-item);
		padding: var(--space-3) 0;
		background: var(--paper);
		border-top: 1px solid var(--rule);
	}
</style>
