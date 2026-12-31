<script lang="ts">
	/**
	 * Runners section (`#sigs-runners`): everyone who can carry blank sheets
	 * and completed sheets (volunteers marked as runners, the campaign team,
	 * and anyone currently assigned a sheet run), what each has now, what each
	 * is due to do, and the same actionable tasks with forms and Undo.
	 */
	import type { RunnerSummary } from './types';
	import { watchNewRows } from '../motion';
	import MoreRows from '../today/MoreRows.svelte';
	import TaskRow from '../today/TaskRow.svelte';

	const RUN_FIRST = 5;

	let { runners }: { runners: readonly RunnerSummary[] } = $props();

	const num = (n: number) => Math.round(n).toLocaleString('en-US');

	function roleLabel(role: RunnerSummary['role']): string {
		if (role === 'team') return 'Team';
		if (role === 'runner') return 'Runner';
		return 'Not marked as a runner';
	}

	function loadSummary(r: RunnerSummary): string {
		const parts: string[] = [];
		if (r.holding.length > 0) {
			parts.push(`holding ${r.holding.length} ${r.holding.length === 1 ? 'set of completed sheets' : 'sets of completed sheets'}`);
		}
		if (r.deliveries.length > 0) {
			parts.push(`${r.deliveries.length} blank sheet ${r.deliveries.length === 1 ? 'delivery' : 'deliveries'}`);
		}
		if (r.pickups.length > 0) {
			parts.push(`${r.pickups.length} completed sheet ${r.pickups.length === 1 ? 'pickup' : 'pickups'}`);
		}
		if (parts.length === 0) return 'No sheet deliveries or pickups right now.';
		const line = parts.join(', ');
		return `${line.charAt(0).toUpperCase()}${line.slice(1)}.`;
	}
</script>

<section id="sigs-runners" class="sigs-runners" aria-labelledby="sigs-runners-head">
	<div class="sec-head-line">
		<h2 id="sigs-runners-head">Runners</h2>
		<p>Volunteers marked as runners and the campaign team who carry blank sheets and completed sheets.</p>
	</div>

	{#if runners.length === 0}
		<p class="empty-note">No runners or team organizers are listed yet.</p>
	{:else}
		<ul class="runner-list">
			{#each runners as r (r.id)}
				{@const hasWork = r.holding.length > 0 || r.deliveries.length > 0 || r.pickups.length > 0}
				<li class="runner-item" class:is-active={hasWork}>
					<div class="runner-top">
						<div class="runner-id">
							{#if r.who}
								<a class="runner-name" href={r.who.href}>{r.name}</a>
							{:else}
								<b class="runner-name">{r.name}</b>
							{/if}
							<span class="runner-tag">{roleLabel(r.role)}</span>
						</div>
						<p class="runner-summary">{loadSummary(r)}</p>
						{#if r.who?.phone || r.email}
							<p class="runner-contact">
								{#if r.who?.phone}
									<a href={`tel:${r.who.phone.replace(/[^+\d]/g, '')}`}>{r.who.phone}</a>
								{/if}
								{#if r.email}
									<a href={`mailto:${r.email}`}>{r.email}</a>
								{/if}
							</p>
						{/if}
					</div>

					{#if r.holding.length > 0}
						<div class="runner-block">
							<h3>Completed Sheets in Hand Now</h3>
							<ul class="run-items">
								{#each r.holding as h (h.bookingKey)}
									<li>
										<a class="who-link" href={h.who.href}>{h.who.name}</a>
										<span>
											{h.shiftWhen}, {h.placeName}.
											{#if h.reported !== null}
												{' '}{num(h.reported)} {h.reported === 1 ? 'signature' : 'signatures'} reported.
											{/if}
											{#if h.sinceWords}
												{' '}Held since {h.sinceWords}.
											{/if}
										</span>
									</li>
								{/each}
							</ul>
						</div>
					{/if}

					{#if r.deliveries.length > 0}
						{@const delLong = r.deliveries.length > RUN_FIRST + 1}
						{@const delFirst = delLong ? r.deliveries.slice(0, RUN_FIRST) : r.deliveries}
						{@const delMore = delLong ? r.deliveries.slice(RUN_FIRST) : []}
						<div class="runner-block">
							<h3>Blank Sheets Due to Deliver</h3>
							<ul class="run-items">
								{#each delFirst as d (d.bookingKey)}
									<li>
										<a class="who-link" href={d.who.href}>{d.who.name}</a>
										<span>
											{d.blankCount} {d.blankCount === 1 ? 'blank sheet' : 'blank sheets'} by {d.dueWords} for {d.shiftWhen}, {d.placeName}.
											{#if d.address}
												{' '}Address: {d.address}.
											{/if}
										</span>
									</li>
								{/each}
							</ul>
							{#if delMore.length > 0}
								<MoreRows count={delMore.length} noun="Deliveries">
									<ul class="run-items more-runs">
										{#each delMore as d (d.bookingKey)}
											<li>
												<a class="who-link" href={d.who.href}>{d.who.name}</a>
												<span>
													{d.blankCount} {d.blankCount === 1 ? 'blank sheet' : 'blank sheets'} by {d.dueWords} for {d.shiftWhen}, {d.placeName}.
													{#if d.address}
														{' '}Address: {d.address}.
													{/if}
												</span>
											</li>
										{/each}
									</ul>
								</MoreRows>
							{/if}
						</div>
					{/if}

					{#if r.pickups.length > 0}
						<div class="runner-block">
							<h3>Completed Sheets Due to Pick Up</h3>
							<ul class="run-items">
								{#each r.pickups as p (p.bookingKey)}
									<li>
										<a class="who-link" href={p.who.href}>{p.who.name}</a>
										<span>
											{p.shiftWhen}, {p.placeName}.
											{#if p.reported !== null}
												{' '}{num(p.reported)} {p.reported === 1 ? 'signature' : 'signatures'} reported.
											{/if}
											{#if p.dueWords}
												{' '}Due by {p.dueWords}.
											{/if}
											{#if p.where}
												{' '}Location: {p.where}.
											{:else if p.address}
												{' '}Address: {p.address}.
											{/if}
										</span>
									</li>
								{/each}
							</ul>
						</div>
					{/if}

					{#if r.tasks.length > 0}
						<div class="runner-tasks">
							<h3>Open Tasks</h3>
							<ul class="task-list" use:watchNewRows>
								{#each r.tasks as task (task.id)}
									<li data-row-id={task.id}><TaskRow {task} /></li>
								{/each}
							</ul>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.sigs-runners {
		margin-top: var(--space-6);
		font-variant-numeric: tabular-nums;
	}
	.sec-head-line {
		padding-bottom: var(--space-2);
		border-bottom: 1px solid var(--border);
	}
	.sec-head-line h2 {
		margin: 0;
		font-size: var(--fs-h2);
		color: var(--text-strong);
	}
	.sec-head-line p {
		margin-top: var(--space-1);
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.empty-note {
		margin-top: var(--space-3);
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.runner-list {
		display: grid;
		gap: var(--space-4);
		margin-top: var(--space-4);
	}
	.runner-item {
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
		min-width: 0;
		container: tasks / inline-size;
	}
	.runner-item.is-active {
		border-color: var(--border);
	}
	.runner-top {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.runner-id {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2);
	}
	.runner-name {
		font-size: var(--fs-h2);
		font-weight: 600;
		color: var(--text-strong);
	}
	.runner-tag {
		display: inline-block;
		padding: 0 var(--space-2);
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
		border: 1px solid var(--next-row);
		border-radius: var(--radius-key);
	}
	.runner-summary {
		font-size: var(--fs-body);
		color: var(--text);
	}
	.runner-contact {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		font-size: var(--fs-label);
	}
	.runner-block,
	.runner-tasks {
		margin-top: var(--space-3);
		padding-top: var(--space-3);
		border-top: 1px solid var(--next-row);
	}
	.runner-block h3,
	.runner-tasks h3 {
		margin: 0 0 var(--space-2);
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.run-items {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.run-items.more-runs {
		margin-top: var(--space-2);
	}
	.run-items li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-3);
	}
	.who-link {
		font-weight: 600;
		white-space: nowrap;
	}
	.task-list {
		border-top: 1px solid var(--next-row);
	}
	.task-list > li {
		border-bottom: 1px solid var(--next-row);
	}
	.task-list > li:last-child {
		border-bottom: 0;
	}
</style>
