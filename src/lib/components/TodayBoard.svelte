<script lang="ts">
	import type { Tile } from '../server/app/today';

	/** The Today board: one count per job, in the order the work goes. Red needs action today; zero is quiet. */
	let { tiles }: { tiles: Tile[] } = $props();
	const WORDS: Record<Tile['state'], string> = { act: 'Needs action today', ask: 'Worth a call', ready: 'Ready', done: 'Nothing waiting' };
</script>

<section aria-labelledby="today-h" class="today">
	<h2 id="today-h" class="sr">Today, at a glance</h2>
	<ul class="tiles">
		{#each tiles as t (t.key)}
			<li>
				<a class={`tile state-${t.state}`} href={t.href} aria-label={`${t.n} ${t.words}. ${t.sub ?? ''} ${WORDS[t.state]}.`}>
					<span class="n">{t.n.toLocaleString('en-US')}</span>
					<span class="tile-words">{t.words}</span>
					{#if t.sub}<span class="tile-sub">{t.sub}</span>{/if}
				</a>
			</li>
		{/each}
	</ul>
</section>

<style>
	.tiles li {
		display: flex;
	}
	.tiles .tile {
		flex: 1 1 auto;
	}
</style>
