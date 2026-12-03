<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import NeedsCard from '../../../lib/components/NeedsCard.svelte';
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>What changed | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<h1>What changed</h1>
	<p class="lead">{data.all ? 'Everything, newest first.' : 'The last two days, newest first.'}</p>
	<NeedsCard items={data.needs} />
	{#if data.needs.length === 0}<p>Nothing needs you right now.</p>{/if}

	<h2>What happened</h2>
	{#if !data.moved}
		<p class="quiet">Before the move, changes happen in the workbook, so this list stays short.</p>
	{/if}
	<ul class="paper lines">
		{#each data.lines as l (l.id)}
			<li>
				<span class="grow">
					<span class="quiet">{l.when} · {l.by}</span><br />
					<span class:undone={l.undone}>{l.words}</span>{l.undone ? ' (undone)' : ''}
				</span>
				{#if l.canUndo}
					<form method="POST" action="?/undo">
						<input type="hidden" name="change" value={l.id} />
						<Button variant="row">Undo</Button>
					</form>
				{/if}
			</li>
		{:else}
			<li class="quiet">No changes yet.</li>
		{/each}
	</ul>
	{#if !data.all}<p><a href="/changes?all=1">See everything</a></p>{/if}
</main>

<style>
	.undone {
		text-decoration: line-through;
	}
</style>
