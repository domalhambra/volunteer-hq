<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../lib/components/Button.svelte';
	import SheetBadge from '../../../../lib/components/SheetBadge.svelte';
	import SwitchBank from '../../../../lib/components/SwitchBank.svelte';
	import { shortDateWords } from '../../../../lib/schedule/dates';
	import { hrefShown, shown } from '../../../../lib/pages';

	let { data }: PageProps = $props();
	const tabs = [
		{ href: '/petition', label: 'Signatures so far' },
		{ href: '/petition/sheets', label: 'Who has sheets' },
		{ href: '/petition/runners', label: 'Runners', current: true },
		{ href: '/petition/stages', label: 'Every stack, by stage' },
		{ href: '/schedule/open', label: 'See where spots are open' }
	];
	const q = encodeURIComponent;
	const moving = $derived(data.runners.filter((r) => r.open || r.done || r.signed.length || r.signedCounted).length);
	const week = (r: (typeof data.runners)[number]) => (r.open || r.done ? `This week: ${r.open} open, ${r.done} done` : 'This week: nothing planned');
	const blankBadge = (n: number) => ({ n, unit: n === 1 ? 'blank sheet' : 'blank sheets', what: 'on hand', tone: 'own' as const });
	const signedBadge = (s: (typeof data.runners)[number]['signed'][number]) => ({ n: s.sheets, unit: 'signed', what: `from ${s.from}, since ${shortDateWords(s.since)}`, tone: 'signed' as const });
</script>

<svelte:head>
	<title>Runners | Volunteer HQ</title>
</svelte:head>

<main class="wrap">
	<div class="head">
		<div class="head-title">
			<h1>Runners</h1>
		</div>
		<SwitchBank label="Petition pages" items={tabs} />
	</div>

	{#if !data.on}
		<p class="lead">Petition sheets are off for this group. Turn them on in Settings to see runners here.</p>
	{:else if !data.runners.length}
		<p class="lead">Nobody is a runner yet. To add one, open their page on People and check Can deliver and pick up petition sheets.</p>
		{#if shown('people', data.frame?.hidden)}<p><Button variant="action" href="/people?show=all">Go to People</Button></p>{/if}
	{:else}
		<p class="lead">
			{data.runners.length}
			{data.runners.length === 1 ? 'runner' : 'runners'}, {moving} moving sheets this week. Late work is at the top. Red means a run or a hand-in is past its date.
		</p>
		<ul class="paper list" aria-label="Runners">
			{#each data.runners as r (r.key)}
				<li class="runner">
					<div class="who">
						<span class="disc" aria-hidden="true">{r.initials}</span>
						<div>
							{#if shown('people', data.frame?.hidden)}<a href={`/people/${q(r.key)}`}><strong>{r.name}</strong></a>{:else}<strong>{r.name}</strong>{/if}
							<p class="quiet">Runner{r.part ? `, ${r.part}` : ''}</p>
						</div>
					</div>
					<div class="carry">
						{#if r.blank}<SheetBadge badge={blankBadge(r.blank)} />{:else if r.stocked}<span class="short">Out of blank sheets</span>{:else}<span class="quiet label">No blank sheets on record</span>{/if}
						{#if r.signedCounted !== null}
							<!-- Spec 7: the runner corrected their signed count on Sheet runs; their count stands for the stacks. -->
							{#if r.signedCounted > 0}<SheetBadge badge={{ n: r.signedCounted, unit: 'signed', what: `as ${r.first} counted them`, tone: 'signed' }} />{:else}<span class="quiet label">No signed sheets held, as {r.first} counted them</span>{/if}
						{:else}
							{#each r.signed as s (s.since + s.from)}<SheetBadge badge={signedBadge(s)} />{:else}<span class="quiet label">No signed sheets held</span>{/each}
						{/if}
					</div>
					<div class="runs">
						<p class="label quiet">{week(r)}</p>
						{#each r.late as line (line)}<p class="label late">{line}</p>{/each}
						{#each r.notes as line (line)}<p class="label quiet">{line}</p>{/each}
					</div>
					<div class="act">
						{#if r.action && hrefShown(r.action.href, data.frame?.hidden)}<Button variant="action" href={r.action.href}>{r.action.label}</Button>{/if}
					</div>
				</li>
			{/each}
		</ul>
		<p class="quiet">Blank and signed counts come from the same records as Who has sheets.</p>
	{/if}
</main>

<style>
	/* The mockup's four columns where they fit; narrower, the key drops under the row, then everything stacks. */
	.runner {
		display: grid;
		grid-template-columns: minmax(0, 13em) minmax(0, 17em) minmax(12em, 1fr) auto;
		gap: var(--space-2) var(--gap-row);
		align-items: center;
	}
	@media (max-width: 80rem) {
		.runner {
			grid-template-columns: minmax(0, 13em) minmax(0, 17em) minmax(0, 1fr);
		}
		.act {
			grid-column: 1 / -1;
			justify-content: flex-start;
		}
	}
	@media (max-width: 48rem) {
		.runner {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.who {
		display: flex;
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
	.carry {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-1);
	}
	.short {
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--limonite-ink);
		background: var(--limonite-wash);
		border-radius: var(--radius);
		padding: 0 0.4em;
	}
	.late {
		color: var(--danger);
		font-weight: 700;
	}
	.act {
		display: flex;
		justify-content: flex-end;
	}
</style>
