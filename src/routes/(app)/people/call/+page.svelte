<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import SwitchBank from '../../../../lib/components/SwitchBank.svelte';
	import Reach from '../../../../lib/components/Reach.svelte';
	import { shortDateWords } from '../../../../lib/schedule/dates';
	import { TIERS, type Tier } from '../../../../lib/schedule/fit';
	import { priorityPrefix, type PriorityKind } from '../../../../lib/schedule/priorities';
	import { spotWords, TIER_WORDS } from '../../../../lib/schedule/callWords';
	import NextStop from '../../../../lib/components/NextStop.svelte';
	import { shown } from '../../../../lib/pages';

	let { data }: PageProps = $props();
	const views = $derived([
		{ href: '/people/call', label: 'Who to call', count: data.fitting, current: true },
		{ href: '/people?show=contact', label: 'To contact today' },
		{ href: '/people?show=new', label: 'New' },
		{ href: '/people?show=free', label: 'Free, not placed' },
		{ href: '/people?show=all', label: 'Everyone' }
	]);
	const groups = $derived(TIERS.map((t) => ({ tier: t, rows: data.rows.filter((r) => r.tier === t) })).filter((g) => g.rows.length));
	const total = $derived(data.rows.length || 1);
	const spotLink = (key: string) => `/refill?shift=${encodeURIComponent(key)}`;
	const mark = (s: { ticked: boolean; star: boolean; priority?: PriorityKind }) =>
		`${s.ticked ? '✓ ' : ''}${priorityPrefix(s.priority !== undefined ? s.priority : s.star ? 'star' : null)}`;
	const stateOf = (t: Tier) => `state-${TIER_WORDS[t].state}`;
</script>

<svelte:head>
	<title>Who to call | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	<div class="head">
		<div class="head-title">
			<h1>Who to call</h1>
			<p class="lead">
				{data.fitting} {data.fitting === 1 ? 'person fits' : 'people fit'} an open spot in the next 14 days. Best calls first: start at the top.
				{#if data.missing}<strong class="danger">{data.missing} {data.missing === 1 ? 'has' : 'have'} no good phone number.</strong>{/if}
			</p>
		</div>
	</div>

	<SwitchBank label="Which people to show" items={views} />

	<nav class="strip" aria-label="The groups, by size">
		{#each groups as g (g.tier)}
			<a href={`#${g.tier}`} class={stateOf(g.tier)} style:flex-grow={g.rows.length / total} title={TIER_WORDS[g.tier].heading}
				>{TIER_WORDS[g.tier].short} {g.rows.length}</a
			>
		{/each}
	</nav>
	<p class="quiet label">
		✓ ticked free that day on Availability. ★ priority on that day · ◆ priority place. Matched by day, not time of day; anyone already booked at that time is left out.
	</p>

	{#each groups as g (g.tier)}
		<section class="group" id={g.tier} aria-labelledby={`h-${g.tier}`}>
			<h2 id={`h-${g.tier}`}>{TIER_WORDS[g.tier].heading} <span class="quiet label">{g.rows.length}</span></h2>
			<ul class="paper list">
				{#each g.rows as r (r.key)}
					<li class="r">
						<div class="who">
							<a href={`/people/${encodeURIComponent(r.key)}`}><strong>{r.name}</strong></a>
							{#if r.isNew}<span class="pill gap">New</span>{/if}
							<p class="quiet">
								{r.status ?? 'No status'}{#if r.lastContact}. Last contact {shortDateWords(r.lastContact)}{/if}{#if r.usualDays}. Usually {r.usualDays}{/if}
							</p>
							{#if r.nextStep}<p>Next step: {r.nextStep}</p>{/if}
						</div>
						<div class="spot">
							{#if r.best}
								<a class={`tag ${stateOf(g.tier === 'unreachable' ? (r.best.ticked ? 'ticked' : 'usual') : g.tier)}`} href={spotLink(r.best.shiftKey)}
									>{mark(r.best)}{spotWords(r.best)}</a
								>
								{#if r.more.length}
									<details>
										<summary>{r.more.length} more {r.more.length === 1 ? 'spot fits' : 'spots fit'}</summary>
										<ul>
											{#each r.more as s (s.shiftKey)}
												<li><a href={spotLink(s.shiftKey)}>{mark(s)}{spotWords(s)}</a></li>
											{/each}
										</ul>
									</details>
								{/if}
							{:else if r.tier === 'booked' && r.nextShift}
								<span class="tag state-done">Booked: {shortDateWords(r.nextShift.date)}, {r.nextShift.where}</span>
							{:else if r.tier === 'ask'}
								<span class="tag state-ask">Ask their usual days on the call, or they set them on their Volunteer Scheduling Page</span>
							{:else if r.tier === 'other-days'}
								<span class="tag state-ask">None of the open spots are on their days. Ask about others</span>
							{:else}
								<span class="tag state-done">Said no</span>
							{/if}
						</div>
						<Reach phone={r.phone} email={r.email} name={r.name} />
						{#if data.canAnswer}
							<div class="log">
								{#each [['talked', 'We talked'], ['left-message', 'Left a message']] as [kind, label] (kind)}
									<form method="POST" action="?/contact">
										<input type="hidden" name="person" value={r.key} />
										<input type="hidden" name="kind" value={kind} />
										<Button variant="row">{label}</Button>
									</form>
								{/each}
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/each}

	{#if data.canAnswer && !data.moved}
		<p class="quiet">The calls you log stay in the app. Status, Last contact and Next step are still typed on the People tab in the workbook.</p>
	{:else if !data.moved}
		<p class="quiet">After a call, type the Status, Last contact and Next step on the People tab in the workbook.</p>
	{/if}
	{#if data.nextStop && shown('pipeline', data.frame?.hidden)}<NextStop {...data.nextStop} />{/if}
</main>

<style>
	.r {
		display: grid;
		grid-template-columns: 15rem minmax(0, 1fr) auto;
		gap: var(--space-2) var(--gap-row);
		align-items: start;
	}
	.who,
	.spot {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-1);
		min-width: 0;
	}
	.tag {
		display: inline-block;
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-key);
		font-weight: 700;
		text-decoration: none;
		white-space: normal;
	}
	a.tag:hover {
		text-decoration: underline;
	}
	.log {
		grid-column: 1 / -1;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.danger {
		color: var(--danger);
	}
	details ul {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding-top: var(--space-1);
	}
	summary {
		cursor: pointer;
		color: var(--link);
		min-height: var(--control-min);
		display: flex;
		align-items: center;
	}
	@media (max-width: 999px) {
		.r {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
