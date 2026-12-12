<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import SwitchBank from '../../../../lib/components/SwitchBank.svelte';
	import Reach from '../../../../lib/components/Reach.svelte';
	import { shortDateWords, whenWords } from '../../../../lib/schedule/dates';
	import type { Stage, StackCard } from '../../../../lib/server/app/stages';
	import { withFrom } from '../../../../lib/components/jobLink';
	import { shown } from '../../../../lib/pages';

	let { data }: PageProps = $props();
	const tabs = [
		{ href: '/petition', label: 'Signatures so far' },
		{ href: '/petition/sheets', label: 'Who has sheets' },
		{ href: '/petition/runners', label: 'Runners' },
		{ href: '/petition/stages', label: 'Every stack, by stage', current: true },
		{ href: '/schedule/open', label: 'See where spots are open' }
	];
	/** The color each stage carries; the stage's own words always say it too. */
	const STATE: Record<Stage, string> = {
		Cancelled: 'state-done',
		'Need sheets': 'state-ask',
		'Drop-off/pickup scheduled': 'state-ready',
		'Shift cancelled, sheets out': 'state-act',
		'In use': 'state-ready',
		'Due for pickup': 'state-act',
		'Collection scheduled': 'state-ready',
		Collected: 'state-done',
		Counted: 'state-done',
		Verified: 'state-sure'
	};
	const id = (s: Stage) => s.toLowerCase().replace(/[^a-z]+/g, '-');
	const total = $derived(data.columns.reduce((n, c) => n + c.cards.length, 0) || 1);
	// As DELIVER_STAGES and COLLECT_STAGES in stages.ts (a server module, so not imported here).
	const deliver = (s: Stage) => s === 'Need sheets' || s === 'Drop-off/pickup scheduled';
	const pickup = (s: Stage) => s === 'In use' || s === 'Due for pickup' || s === 'Collection scheduled' || s === 'Shift cancelled, sheets out';
	const next = (c: StackCard) =>
		deliver(c.stage)
			? { label: 'Plan a delivery', href: `/petition/plan?kind=delivery&person=${encodeURIComponent(c.personKey)}` }
			: pickup(c.stage)
				? { label: 'Plan a pickup', href: `/petition/plan?kind=pickup&person=${encodeURIComponent(c.personKey)}` }
				: { label: 'Log a handoff', href: `/petition/handoff?person=${encodeURIComponent(c.personKey)}` };
	const sheets = (n: number | null) => (n === null ? 'Count not set' : `${n} ${n === 1 ? 'sheet' : 'sheets'}`);
</script>

<svelte:head>
	<title>Every stack, by stage | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	<div class="head">
		<div class="head-title">
			<h1>Every stack, by stage</h1>
		</div>
		<SwitchBank label="Petition pages" items={tabs} />
	</div>

	<p class="lead">
		One card per stack of sheets, from the request to verified. A stack is due for pickup the day after its last shift, or {data.overdueDays} days after delivery, unless Collection scheduled says otherwise.
		{#if data.notAssigned}<strong class="danger">{data.notAssigned} {data.notAssigned === 1 ? 'next step has' : 'next steps have'} nobody set to go.</strong>{/if}
	</p>
	{#if !data.moved}<p class="quiet">To change a stack, use the Sheet log tab in the workbook. This page shows it; it changes nothing.</p>{/if}

	<nav class="strip" aria-label="Stacks by stage">
		{#each data.columns.filter((c) => c.cards.length) as c (c.stage)}
			<a href={`#${id(c.stage)}`} class={STATE[c.stage]} style:flex-grow={c.cards.length / total}>{c.stage} {c.cards.length}</a>
		{/each}
	</nav>

	<section class="group" aria-labelledby="ahead-h">
		<h2 id="ahead-h">Deliveries and pickups, the next 7 days</h2>
		{#if data.runs.length}
			<ul class="paper list">
				{#each data.runs as c (c.key)}
					<li class="run">
						<p class="when" class:danger={c.overdue}>
							{c.overdue ? `Overdue, was due ${shortDateWords(c.due!)}` : deliver(c.stage) ? 'To deliver' : `Pick up ${whenWords(c.due!, data.today)}`}
						</p>
						<div>
							{#if shown('people', data.frame?.hidden)}<a href={`/people/${encodeURIComponent(c.personKey)}`}><strong>{c.name}</strong></a>{:else}<strong>{c.name}</strong>{/if}
							<p class="quiet">{sheets(c.sheets)}{c.address ? `, ${c.address}` : ', no address on People'}</p>
						</div>
						{#if c.notAssigned}<span class="pill act">Not assigned</span>{:else}<span>{c.runner}</span>{/if}
						<Reach phone={c.phone} email={c.email} name={c.name} />
					</li>
				{/each}
			</ul>
		{:else}
			<p class="quiet">Nothing to deliver or pick up in the next 7 days.</p>
		{/if}
	</section>

	<div class="board" aria-label="The stages">
		{#each data.columns as col (col.stage)}
			<section class="col paper" id={id(col.stage)} aria-labelledby={`h-${id(col.stage)}`}>
				<h2 class={`colhead ${STATE[col.stage]}`} id={`h-${id(col.stage)}`}>{col.stage} <span class="label">{col.cards.length}</span></h2>
				<ul>
					{#each col.cards as c (c.key)}
						<li class="card-s">
							{#if shown('people', data.frame?.hidden)}<a href={`/people/${encodeURIComponent(c.personKey)}`}><strong>{c.name}</strong></a>{:else}<strong>{c.name}</strong>{/if}
							<p class="label">{sheets(c.sheets)}{c.signatures !== null ? `, ${c.signatures} signatures` : ''}</p>
							{#if pickup(col.stage) && c.due}<p class="label" class:danger={c.overdue}>Due for pickup {shortDateWords(c.due)}</p>{/if}
							{#if c.notAssigned}<span class="pill act">Not assigned</span>{:else if c.runner}<p class="label">{deliver(col.stage) ? 'Delivers' : 'Picks up'}: {c.runner}</p>{/if}
							{#if c.flags.phoneMissing}<span class="pill act">Phone missing</span>{/if}
							{#if data.moved}<Button variant="row" href={withFrom(next(c).href, '/petition/stages')} job>{next(c).label}</Button>{/if}
						</li>
					{:else}
						<li class="quiet label">None</li>
					{/each}
				</ul>
			</section>
		{/each}
	</div>
</main>

<style>
	.danger {
		color: var(--danger);
	}
	.run {
		display: grid;
		grid-template-columns: 12rem minmax(0, 1fr) 10rem auto;
		gap: var(--space-2) var(--gap-row);
		align-items: center;
	}
	.when {
		font-weight: 700;
	}
	.board {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
		gap: var(--gap-item);
		align-items: start;
	}
	.col ul {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--pad-card);
	}
	.colhead {
		font-size: var(--fs-body);
		padding: var(--space-2) var(--pad-card);
		border-radius: var(--radius) var(--radius) 0 0;
	}
	.card-s {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding-bottom: var(--space-2);
		border-bottom: 1px solid var(--rule);
	}
	.card-s:last-child {
		border-bottom: 0;
	}
	@media (max-width: 999px) {
		.run {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
