<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../lib/components/Button.svelte';
	import NeedMenu from '../../../lib/components/NeedMenu.svelte';
	import StopDisc from '../../../lib/components/StopDisc.svelte';
	import { jobAction } from '../../../lib/components/jobLink';
	import { hrefShown, shown } from '../../../lib/pages';
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Updates | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<h1>Updates</h1>
	<p class="lead">
		What happened since your last visit, and anything that needs you.{data.moved ? ' You can undo any change.' : ''}
	</p>

	<h2 id="needs-heading">Needs you · {data.total}</h2>
	<section aria-labelledby="needs-heading">
		{#each data.groups as group (group.kind)}
			<h3>{group.heading}</h3>
			<ul class="lines">
				{#each group.rows as item (item.id)}
					<li>
						{#if data.stops[item.id]}<StopDisc n={data.stops[item.id].n} name={data.stops[item.id].name} sm />{/if}
						<p class="grow" class:late={item.late}>{item.words}</p>
						<div class="row">
							{#each item.actions as action (action.label)}
								{#if 'href' in action}
									{#if hrefShown(action.href, data.frame?.hidden)}
										{@const j = jobAction(action.href, '/updates')}
										<Button variant="row" href={j.href} job={j.job}>{action.label}</Button>
									{/if}
								{:else}
									<form method="POST" action={action.post}>
										{#each Object.entries(action.fields) as [name, value] (name)}
											<input type="hidden" {name} {value} />
										{/each}
										<input type="hidden" name="back" value="/updates" />
										<Button variant="row">{action.label}</Button>
									</form>
								{/if}
							{/each}
							<NeedMenu {item} back="/updates" hidden={data.frame?.hidden} />
						</div>
					</li>
				{/each}
			</ul>
			{#if group.more > 0}
				<p><a href="/updates?all={group.kind}">Show {group.more} more</a></p>
			{/if}
		{:else}
			<p class="quiet">Nothing needs you right now.</p>
		{/each}
	</section>

	{#if data.setAside.length > 0}
		<details class="fold">
			<summary>Set aside for today · {data.setAside.length}</summary>
			<p class="quiet">These come back on their own tomorrow.</p>
			<ul class="lines">
				{#each data.setAside as item (item.id)}
					<li>
						<p class="grow">{item.words}</p>
						<form method="POST" action="/schedule?/bringback">
							<input type="hidden" name="item" value={item.id} />
							<input type="hidden" name="back" value="/updates" />
							<Button variant="row">Bring back</Button>
						</form>
					</li>
				{/each}
			</ul>
		</details>
	{/if}

	<h2>What happened</h2>
	{#if !data.moved}
		<p class="quiet">Before the move, changes happen in the workbook, so this list stays short.</p>
	{/if}
	{#each data.days as day (day.date)}
		<h3>{day.heading}</h3>
		<ul class="lines">
			{#each day.lines as l (l.key)}
				<li>
					<span class="grow">
						<span class="quiet">{l.meta}</span><br />
						{#if l.href && shown('people', data.frame?.hidden)}
							<a href={l.href}>{l.words}</a>
						{:else}
							<span class:undone={l.undone}>{l.words}</span>{l.undone ? ' (undone)' : ''}
						{/if}
					</span>
					{#if l.canUndo && l.changeId}
						<form method="POST" action="/changes?/undo">
							<input type="hidden" name="change" value={l.changeId} />
							<Button variant="row">Undo</Button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="quiet">Nothing has happened since your last visit.</p>
	{/each}
</main>

<style>
	.undone {
		text-decoration: line-through;
	}
	.late {
		color: var(--danger);
		font-weight: 700;
	}
</style>
