<script lang="ts">
	import { hrefShown } from '../pages';
	import type { SignatureLine, Tile } from '../server/app/today';

	/**
	 * The Today panel: a title plate, then one band per urgency, most urgent first.
	 * A band's numbers sit in a well, each a metal key. Jobs at zero fold into one
	 * quiet line at the bottom.
	 */
	let { tiles, late = null, signatures = null, hidden }: { tiles: Tile[]; late?: number | null; signatures?: SignatureLine | null; hidden?: readonly string[] | null } = $props();
	const BANDS = [
		{ state: 'act', name: 'Needs you today' },
		{ state: 'ready', name: 'Ready to fill' },
		{ state: 'ask', name: 'Worth a call' }
	] as const;
	const shownTiles = $derived(tiles.filter((t) => hrefShown(t.href, hidden)));
	const bands = $derived(BANDS.map((b) => ({ ...b, tiles: shownTiles.filter((t) => t.state === b.state) })).filter((b) => b.tiles.length));
	const idle = $derived(shownTiles.filter((t) => t.state === 'done'));
	const count = (n: number) => n.toLocaleString('en-US');
</script>

<section aria-labelledby="today-h" class="today">
	<header class="plate">
		<h2 id="today-h">Today</h2>
		<span class="quiet">Most urgent first. Each number opens its list.</span>
	</header>
	{#each bands as band (band.state)}
		<div class={`band band-${band.state}`}>
			<h3>{band.name}</h3>
			<ul class="well keys">
				{#each band.tiles as t (t.key)}
					<li>
						<a class="stat" href={t.href} aria-label={`${count(t.n)} ${t.words}. ${t.sub ?? ''} ${band.name}.`}>
							<span class="n">{count(t.n)}</span>
							<span class="stat-words">{t.words}</span>
							{#if t.sub}<span class="stat-sub">{t.sub}</span>{/if}
						</a>
					</li>
				{/each}
			</ul>
		</div>
	{/each}
	{#if idle.length}
		<p class="idle">
			<span class="quiet">Nothing waiting:</span>
			{#each idle as t, i (t.key)}{i ? ' · ' : ' '}<a href={t.href}>{count(t.n)} {t.words}</a>{/each}
		</p>
	{/if}
	{#if signatures && hrefShown(signatures.href, hidden)}
		<!-- The total against the goal, the Petition page's count (decision 5.1). Plain words: never behind, late or short. -->
		<p class="idle foot">
			{#if signatures.goal}<strong>{count(signatures.total)}</strong> of {count(signatures.goal.signatures)} signatures so far.{:else}<strong
					>{count(signatures.total)}</strong
				>
				{signatures.total === 1 ? 'signature' : 'signatures'} so far. No goal is set yet.{/if}
			<a href={signatures.href}>Open the petition</a>
		</p>
	{/if}
	{#if late !== null && hrefShown('/pipeline', hidden)}
		<p class="idle foot pipeline-foot">
			{#if late > 0}{late === 1 ? '1 person has' : `${late} people have`} waited too long somewhere on the line.{:else}Everyone on the line is on time.{/if}
			<a href="/pipeline">Open the pipeline</a>
		</p>
	{/if}
</section>

<style>
	.today {
		background: var(--paper);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
	}
	.band {
		display: grid;
		grid-template-columns: 11rem minmax(0, 1fr);
		border-bottom: 1px solid var(--rule);
		border-left: 6px solid var(--band);
	}
	.band-act {
		--band: var(--danger-fill);
		--band-ink: var(--danger);
	}
	.band-ready {
		--band: var(--success-fill);
		--band-ink: var(--success);
	}
	.band-ask {
		--band: var(--limonite-fill);
		--band-ink: var(--limonite-ink);
	}
	h3 {
		padding: var(--space-3) var(--space-4);
		font-size: var(--fs-body);
		color: var(--band-ink);
	}
	.keys {
		list-style: none;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
		gap: var(--space-2);
		margin: var(--space-2) var(--space-2) var(--space-2) 0;
		padding: var(--space-2);
	}
	.keys > li {
		display: flex;
	}
	.stat {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		flex: 1 1 auto;
		padding: var(--space-2) var(--space-3);
		color: var(--text);
		text-decoration: none;
		background-color: var(--metal-lo);
		background-image: var(--metal);
		border: 1px solid var(--control-edge);
		border-radius: var(--radius);
		box-shadow: var(--bevel-hi-control), var(--bevel-lo), var(--drop-control);
	}
	.stat:hover {
		background-image: var(--metal-hover);
		color: var(--text);
	}
	.stat:hover .stat-words {
		text-decoration: underline;
		text-decoration-color: var(--link);
	}
	.stat:active {
		background: var(--sunk);
		box-shadow: var(--inset-key);
	}
	.n {
		font-size: var(--fs-title);
		font-weight: 700;
		line-height: var(--lh-tight);
		color: var(--band-ink);
	}
	.stat-words {
		line-height: var(--lh-tight);
	}
	.stat-sub {
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.idle {
		margin: 0;
		padding: var(--space-3) var(--space-4);
	}
	.foot {
		border-top: 1px solid var(--rule);
	}
	@media (max-width: 40rem) {
		.band {
			grid-template-columns: minmax(0, 1fr);
		}
		h3 {
			padding-bottom: 0;
		}
		.keys {
			display: grid;
			grid-template-columns: 1fr 1fr;
			margin: var(--space-2);
		}
	}
</style>
