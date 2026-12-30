<script lang="ts">
	import type { OpenSpot } from '../server/app/volunteer';
	import { emptyWardLine, overlapsHeld, TIME_WORDS, wardParam, widerWhen, type SpotQuery } from '../schedule/spotFilter';
	import type { Ward } from '../schedule/wards';
	import { isVolunteerPriority, volunteerDayOrder, volunteerPriorityRank } from '../schedule/priorities';
	import { dayGroups } from '../schedule/dayGroups';
	import { dateWords, timeRange, timeWords } from '../schedule/dates';
	import Button from './Button.svelte';
	import SwitchBank from './SwitchBank.svelte';

	// The open spots as a volunteer sees them: filters as links, a count, and one
	// plain POST form of checkboxes grouped by place. `spots` are the ones that
	// pass the filters, `total` is how many there were before them, `held` are
	// the times the person already has, and `action` is where the form posts. A
	// `swap` on the query is sent along as a hidden field and kept in the filter links.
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

	const placeMeta = (s: OpenSpot) => [s.ward, s.part].filter(Boolean).join(' · ');

	const days = $derived(
		[...new Set(spots.map((s) => s.date))].sort().map((date) => {
			const list = volunteerDayOrder(
				spots.filter((s) => s.date === date),
				(s) => ({ rank: volunteerPriorityRank(s), start: s.start, place: s.where, note: placeMeta(s), address: s.address })
			);
			return {
				date,
				list,
				groups: dayGroups(list, (s) => ({
					place: s.where,
					note: placeMeta(s),
					address: s.address,
					priority: isVolunteerPriority(s),
					pinned: !!s.shiftPriority,
					start: s.start
				}))
			};
		})
	);
	const first = $derived(days.slice(0, SHOWN_DAYS));
	const later = $derived(days.slice(SHOWN_DAYS));
	const laterCount = $derived(later.reduce((n, d) => n + d.list.length, 0));
	const wider = $derived(widerWhen(query.when));
	const clashes = (s: OpenSpot) => overlapsHeld(s, held);
	const anyClash = $derived(spots.some(clashes));
	const emptyWardNote = $derived(emptyWardLine(query.ward, spots));
	const index = (s: OpenSpot) => spots.indexOf(s);
</script>

{#snippet placeBlock(p: (typeof days)[number]['groups'][number]['places'][number], isPriorityGroup: boolean)}
	{@const head = p.rows[0]}
	{@const meta = placeMeta(head)}
	{@const hasClash = p.rows.some(clashes)}
	<li class="place-block" class:is-priority={isPriorityGroup}>
		<div class="place-head">
			<strong>{head.where}</strong>
			{#if meta}<span class="quiet">{meta}</span>{/if}
		</div>
		{#if head.address}<p class="quiet place-addr">{head.address}</p>{/if}
		<div class="time-grid">
			{#each p.rows as s (s.key)}
				{@const clash = clashes(s)}
				{@const pri = isVolunteerPriority(s)}
				<label class="key key-action time-key" class:clash aria-disabled={clash ? 'true' : undefined}>
					{#if clash}
						<input type="checkbox" id={`spot-${index(s)}`} disabled aria-label={`Can't take this shift: ${s.where}, ${dateWords(s.date)}, ${timeWords(s.start, s.end)}`} />
					{:else}
						<input type="checkbox" id={`spot-${index(s)}`} name="shift" value={s.key} checked={picked.includes(s.key)} aria-label={`Take this shift: ${s.where}, ${dateWords(s.date)}, ${timeWords(s.start, s.end)}`} />
					{/if}
					<span class="time-body">
						<span class="time-main">{#if pri}<span class="time-star" aria-hidden="true">★</span>{' '}{/if}{timeRange(s.start, s.end)}{#if pri}<span class="sr">{', priority shift'}</span>{/if}</span>
						<span class="time-sub">{#if clash}Not free{:else}{s.open} open{#if s.spots !== undefined}<span class="sr">{` of ${s.spots} shifts`}</span>{/if}{/if}</span>
					</span>
				</label>
			{/each}
		</div>
		{#if hasClash}<p class="why">A shift at the same time as one of yours can't be checked.</p>{/if}
	</li>
{/snippet}

{#snippet day(d: (typeof days)[number])}
	<li class="dayhead">{dateWords(d.date)}</li>
	<!-- A day with priority shifts splits in two groups, as on the Volunteer Scheduling Page; a day without keeps its date alone. -->
	{#each d.groups as g (g.kind)}
		{#if d.groups[0].kind !== 'other'}<li class="grouphead" class:pri={g.kind === 'priority'}><span>{g.head}</span>{' '}<span class="count">{g.count}</span></li>{/if}
		{#each g.places as p (p.id)}{@render placeBlock(p, g.kind === 'priority')}{/each}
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
	.place-block {
		padding: var(--pad-card);
		border-bottom: 1px solid var(--rule);
	}
	.place-block.is-priority {
		background: var(--limonite-wash);
		border-bottom-color: var(--limonite-fill);
	}
	.place-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0 var(--space-3);
		margin-bottom: var(--space-2);
		line-height: var(--lh-body);
	}
	.place-head strong {
		color: var(--text-strong);
		overflow-wrap: anywhere;
	}
	.place-addr {
		margin-top: calc(-1 * var(--space-1));
		margin-bottom: var(--space-2);
	}
	.time-grid {
		display: grid;
		/* Wider than the scheduling page's keys: each holds a checkbox. Two across, on a phone and beside the form. */
		grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
		gap: var(--space-2);
	}
	@media (min-width: 768px) {
		.time-grid {
			grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
		}
	}
	.time-key {
		width: 100%;
		justify-content: flex-start;
		min-height: 50px;
		padding: var(--space-1) var(--space-2);
		font-size: var(--fs-body);
		font-weight: 700;
		line-height: var(--lh-tight);
		text-align: left;
		overflow-wrap: break-word;
	}
	.time-key input {
		width: 20px;
		height: 20px;
		margin: 0;
		flex: none;
	}
	.time-body {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.time-main {
		display: block;
	}
	.time-star {
		color: var(--limonite-ink);
	}
	.time-sub {
		display: block;
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
	}
	.time-key:has(input:checked) {
		background: var(--azurite-wash);
		background-image: none;
		border-color: var(--accent-fill);
		color: var(--text-strong);
		box-shadow: none;
	}
	.time-key:has(input:focus-visible) {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.time-key.clash {
		cursor: not-allowed;
		background: var(--section-100);
		background-image: none;
		border-color: var(--section-300);
		box-shadow: none;
		color: var(--text-muted);
	}
	.why {
		margin-top: var(--space-2);
		color: var(--limonite-ink);
	}
	@media (prefers-contrast: more), (forced-colors: active), print {
		.grouphead.pri,
		.place-block.is-priority {
			background: var(--surface-raised);
			color: var(--text-strong);
		}
		.time-key {
			background-image: none !important;
			box-shadow: none !important;
		}
		.time-key:not(.clash) {
			background-color: var(--surface-raised) !important;
		}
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
