<script lang="ts">
	/**
	 * Two sheet-direction lanes matching the mockup:
	 * - Left: Completed Sheets Coming In (solid deep-teal header, Volunteers -> You)
	 *   with Do Next task groups (TaskRow) and Sheets to Pick Up.
	 * - Right: Blank Sheets Going Out (dashed border, You -> Volunteers)
	 *   with Do Next task group (TaskRow) and Volunteers Collecting Next.
	 */
	import type { Choices } from '../saves';
	import type { Task } from '../types';
	import type {
		CollectingNextRow,
		PickUpRow,
		SignaturesDoNextGroup
	} from './types';
	import { settle } from '../settle';
	import { watchNewRows } from '../motion';
	import Figure from '../motion/Figure.svelte';
	import TaskRow from '../today/TaskRow.svelte';
	import MoreRows from '../today/MoreRows.svelte';
	import PlanCompletedForm from '../forms/PlanCompletedForm.svelte';
	import PlanBlankForm from '../forms/PlanBlankForm.svelte';

	const LANE_FIRST = 3;
	const SHOW_FIRST = 8;

	let {
		doNext,
		pickUp,
		pickUpNoReportCount,
		collectingNext,
		canChange,
		choices
	}: {
		doNext: readonly SignaturesDoNextGroup[];
		pickUp: readonly PickUpRow[];
		pickUpNoReportCount: number;
		collectingNext: readonly CollectingNextRow[];
		canChange: boolean;
		choices: Choices;
	} = $props();

	const inGroups = $derived(doNext.filter((g) => g.lane === 'in' && g.tasks.length > 0));
	const outGroups = $derived(doNext.filter((g) => g.lane === 'out' && g.tasks.length > 0));

	const pickUpLong = $derived(pickUp.length > SHOW_FIRST);
	const pickUpFirst = $derived(pickUpLong ? pickUp.slice(0, SHOW_FIRST) : pickUp);
	const pickUpMore = $derived(pickUpLong ? pickUp.slice(SHOW_FIRST) : []);

	const nextLong = $derived(collectingNext.length > SHOW_FIRST);
	const nextFirst = $derived(nextLong ? collectingNext.slice(0, SHOW_FIRST) : collectingNext);
	const nextMore = $derived(nextLong ? collectingNext.slice(SHOW_FIRST) : []);

	const num = (n: number) => Math.round(n).toLocaleString('en-US');

	function inlineTaskForPickUp(row: PickUpRow): Task {
		return (
			row.task ?? {
				id: `inline_pickup_${row.bookingKey}`,
				who: row.who,
				title: `Edit pickup plan for ${row.who.name}`,
				sub: row.where,
				step: 'sheets_coming',
				action: row.wayBack === 'dropoff' ? 'Edit Hand-Off Plan' : 'Edit Pickup Plan',
				finishes: false,
				facts: [],
				note: null,
				handOff: null,
				form: row.planForm
			}
		);
	}

	function inlineTaskForBlank(row: CollectingNextRow): Task {
		return (
			row.task ?? {
				id: `inline_blank_${row.bookingKey}`,
				who: row.who,
				title: `Get blank sheets to ${row.who.name}`,
				sub: row.when,
				step: 'needs_sheets',
				action: 'Choose Pickup or Delivery',
				finishes: false,
				facts: [],
				note: null,
				handOff: null,
				form: row.planForm
			}
		);
	}
	const keepTime = (s: string) => s.replace(/(\d+)\s+(am|pm)\b/gi, '$1\u00a0$2');
</script>

<div class="sigs-cols">
	<!-- Left lane: Completed sheets coming in -->
	<section class="sigs-lane is-in" aria-labelledby="lane-in-head">
		<div class="lane-head">
			<h2 id="lane-in-head">Completed Sheets Coming In</h2>
			<p class="lane-way">
				<b>Volunteers</b>
				<span class="lane-arrow" aria-hidden="true">→</span>
				<b>You</b>
			</p>
		</div>

		<div class="lane-body">
			{#if inGroups.length === 0}
				<p class="sigs-empty">No completed sheets need action right now.</p>
			{:else}
				{#each inGroups as group (group.id)}
					{@const long = group.tasks.length > LANE_FIRST + 1}
					{@const firstTasks = long ? group.tasks.slice(0, LANE_FIRST) : group.tasks}
					{@const moreTasks = long ? group.tasks.slice(LANE_FIRST) : []}
					<div class="sigs-group">
						<h3>
							{group.title}
							<span class="sec-count"><Figure value={group.tasks.length} prefix="(" suffix=")" /></span>
						</h3>
						<ul class="task-list" use:watchNewRows>
							{#each firstTasks as task (task.id)}
								<li data-row-id={task.id}><TaskRow {task} /></li>
							{/each}
						</ul>
						{#if moreTasks.length > 0}
							<MoreRows count={moreTasks.length}>
								<ul class="task-list more-list" use:watchNewRows>
									{#each moreTasks as task (task.id)}
										<li data-row-id={task.id}><TaskRow {task} /></li>
									{/each}
								</ul>
							</MoreRows>
						{/if}
					</div>
				{/each}
			{/if}

			<section class="sigs-sec" aria-labelledby="pickup-head">
				<div class="sigs-head">
					<h2 id="pickup-head">Sheets to Pick Up</h2>
					{#if pickUp.length > 0}
						<p>
							From {pickUp.length} {pickUp.length === 1 ? 'shift' : 'shifts'}.{#if pickUpNoReportCount > 0}
								{' '}{pickUpNoReportCount} {pickUpNoReportCount === 1 ? 'shift has' : 'shifts have'} no Signature Report yet and {pickUpNoReportCount === 1 ? 'is' : 'are'} left out of the reported total.
							{/if}
						</p>
					{/if}
				</div>

				{#if pickUp.length === 0}
					<p class="sigs-empty">No completed sheets to pick up.</p>
				{:else}
					<table class="sigs-table">
						<thead>
							<tr>
								<th scope="col">Volunteer</th>
								<th scope="col">Where Completed Sheets Are</th>
								<th scope="col" class="r">Signatures</th>
							</tr>
						</thead>
						<tbody>
							{#each pickUpFirst as row (row.bookingKey)}
								<tr>
									<th scope="row">
										<a class="who-link" href={row.who.href}>{row.who.name}</a>
									</th>
									<td>
										<span class="where-text">{row.where}</span>
										{#if canChange && row.canChange && row.planForm}
											<details class="inline-plan" use:settle>
												<summary class="plan-link">
													{row.wayBack === 'dropoff' ? 'Edit Hand-Off Plan' : 'Edit Pickup Plan'}
												</summary>
												<div class="plan-box">
													<PlanCompletedForm
														task={inlineTaskForPickUp(row)}
														form={row.planForm}
														{choices}
													/>
												</div>
											</details>
										{/if}
									</td>
									<td class="r" data-label="Signatures">
										{#if row.reported !== null}
											{num(row.reported)}
										{:else}
											<span class="quiet">Not reported</span>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>

					{#if pickUpMore.length > 0}
						<MoreRows count={pickUpMore.length}>
							<table class="sigs-table more-table">
								<tbody>
									{#each pickUpMore as row (row.bookingKey)}
										<tr>
											<th scope="row">
												<a class="who-link" href={row.who.href}>{row.who.name}</a>
											</th>
											<td>
												<span class="where-text">{row.where}</span>
												{#if canChange && row.canChange && row.planForm}
													<details class="inline-plan" use:settle>
														<summary class="plan-link">
															{row.wayBack === 'dropoff' ? 'Edit Hand-Off Plan' : 'Edit Pickup Plan'}
														</summary>
														<div class="plan-box">
															<PlanCompletedForm
																task={inlineTaskForPickUp(row)}
																form={row.planForm}
																{choices}
															/>
														</div>
													</details>
												{/if}
											</td>
											<td class="r" data-label="Signatures">
												{#if row.reported !== null}
													{num(row.reported)}
												{:else}
													<span class="quiet">Not reported</span>
												{/if}
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</MoreRows>
					{/if}
				{/if}
			</section>
		</div>
	</section>

	<!-- Right lane: Blank sheets going out -->
	<section class="sigs-lane is-out" aria-labelledby="lane-out-head">
		<div class="lane-head">
			<h2 id="lane-out-head">Blank Sheets Going Out</h2>
			<p class="lane-way">
				<b>You</b>
				<span class="lane-arrow" aria-hidden="true">→</span>
				<b>Volunteers</b>
			</p>
		</div>

		<div class="lane-body">
			{#if outGroups.length === 0}
				<p class="sigs-empty">Every booked volunteer has blank sheets, or a plan to receive blank sheets.</p>
			{:else}
				{#each outGroups as group (group.id)}
					{@const long = group.tasks.length > LANE_FIRST + 1}
					{@const firstTasks = long ? group.tasks.slice(0, LANE_FIRST) : group.tasks}
					{@const moreTasks = long ? group.tasks.slice(LANE_FIRST) : []}
					<div class="sigs-group">
						<h3>
							{group.title}
							<span class="sec-count"><Figure value={group.tasks.length} prefix="(" suffix=")" /></span>
						</h3>
						<ul class="task-list" use:watchNewRows>
							{#each firstTasks as task (task.id)}
								<li data-row-id={task.id}><TaskRow {task} /></li>
							{/each}
						</ul>
						{#if moreTasks.length > 0}
							<MoreRows count={moreTasks.length}>
								<ul class="task-list more-list" use:watchNewRows>
									{#each moreTasks as task (task.id)}
										<li data-row-id={task.id}><TaskRow {task} /></li>
									{/each}
								</ul>
							</MoreRows>
						{/if}
					</div>
				{/each}
			{/if}

			<section class="sigs-sec" aria-labelledby="collecting-head">
				<div class="sigs-head">
					<h2 id="collecting-head">Volunteers Collecting Next</h2>
				</div>

				{#if collectingNext.length === 0}
					<p class="sigs-empty">Nobody is booked for an upcoming shift yet.</p>
				{:else}
					<table class="sigs-table sigs-table-next">
						<thead>
							<tr>
								<th scope="col">Shift</th>
								<th scope="col">Volunteer and Location</th>
								<th scope="col" class="r">Blank Sheets</th>
							</tr>
						</thead>
						<tbody>
							{#each nextFirst as row (row.bookingKey)}
								<tr>
									<td>{keepTime(row.when)}</td>
									<td>
										<a class="who-link" href={row.who.href}>{row.who.name}</a>
										<span class="place-sub">{row.placeName}</span>
									</td>
									<td class="r" data-label="Blank Sheets">
										{#if row.needs}
											<b class="need-word">{row.sheets}</b>
											{#if canChange && row.planForm}
												<details class="inline-plan is-end" use:settle>
													<summary class="plan-link">Choose Pickup or Delivery</summary>
													<div class="plan-box">
														<PlanBlankForm
															task={inlineTaskForBlank(row)}
															form={row.planForm}
															{choices}
														/>
													</div>
												</details>
											{/if}
										{:else}
											{row.sheets}
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>

					{#if nextMore.length > 0}
						<MoreRows count={nextMore.length}>
							<table class="sigs-table sigs-table-next more-table">
								<tbody>
									{#each nextMore as row (row.bookingKey)}
										<tr>
											<td>{keepTime(row.when)}</td>
											<td>
												<a class="who-link" href={row.who.href}>{row.who.name}</a>
												<span class="place-sub">{row.placeName}</span>
											</td>
											<td class="r" data-label="Blank Sheets">
												{#if row.needs}
													<b class="need-word">{row.sheets}</b>
													{#if canChange && row.planForm}
														<details class="inline-plan is-end" use:settle>
															<summary class="plan-link">Choose Pickup or Delivery</summary>
															<div class="plan-box">
																<PlanBlankForm
																	task={inlineTaskForBlank(row)}
																	form={row.planForm}
																	{choices}
																/>
															</div>
														</details>
													{/if}
												{:else}
													{row.sheets}
												{/if}
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</MoreRows>
					{/if}

					<a class="schedule-link" href="/next/schedule">See All Upcoming Shifts on the Schedule Page</a>
				{/if}
			</section>
		</div>
	</section>
</div>

<style>
	.sigs-cols {
		margin-top: var(--space-6);
		display: grid;
		gap: var(--space-6);
		align-items: start;
	}
	@media (min-width: 1240px) {
		.sigs-cols {
			grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
		}
	}
	.sigs-lane {
		border: 1px solid var(--border);
		border-radius: var(--radius);
		overflow: clip;
		background: var(--section-100);
		min-width: 0;
	}
	.sigs-lane.is-in {
		border: 2px solid var(--next-action-deep);
	}
	.sigs-lane.is-out {
		border: 2px dashed var(--border);
	}
	.lane-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-1) var(--space-4);
		padding: var(--space-3) var(--space-4);
	}
	.lane-head h2 {
		margin: 0;
		font-size: var(--fs-h2);
		line-height: 1.2;
	}
	.is-in > .lane-head {
		background: var(--next-action-deep);
		color: var(--next-on-action);
	}
	.is-in > .lane-head h2 {
		color: var(--next-on-action);
	}
	.is-out > .lane-head {
		border-bottom: 1px solid var(--next-row);
	}
	.lane-way {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--fs-label);
	}
	.lane-body {
		padding: var(--space-1) var(--space-4) var(--space-4);
		container: tasks / inline-size;
	}
	.sigs-group {
		padding-top: var(--space-3);
	}
	.sigs-group h3 {
		margin: 0 0 var(--space-1);
		font-size: var(--fs-body);
		line-height: 1.3;
		color: var(--text-strong);
	}
	.sec-count {
		margin-inline-start: var(--space-1);
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	.task-list {
		border-top: 1px solid var(--next-row);
	}
	.task-list.more-list {
		border-top: 0;
	}
	.task-list > li {
		border-bottom: 1px solid var(--next-row);
	}
	.task-list > li:last-child {
		border-bottom: 0;
	}
	.sigs-sec {
		margin-top: var(--space-6);
	}
	.sigs-head {
		padding-bottom: var(--space-2);
		border-bottom: 1px solid var(--border);
	}
	.sigs-head h2 {
		margin: 0;
		font-size: var(--fs-h2);
		line-height: 1.2;
		color: var(--text-strong);
	}
	.sigs-head p {
		margin-top: var(--space-1);
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.sigs-empty {
		padding: var(--space-3) 0 var(--space-2);
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.sigs-table {
		width: 100%;
		border-collapse: collapse;
		font-variant-numeric: tabular-nums;
	}
	.more-table {
		margin-top: 0;
	}
	.sigs-table th,
	.sigs-table td {
		text-align: start;
		vertical-align: baseline;
		padding: var(--space-2) var(--space-3) var(--space-2) 0;
		border-bottom: 1px solid var(--next-row);
	}
	.sigs-table thead th {
		font-size: var(--fs-label);
		font-weight: 400;
		color: var(--text-muted);
	}
	.sigs-table tbody th {
		font-weight: 600;
	}
	.sigs-table .r {
		text-align: end;
		padding-inline-end: 0;
		white-space: nowrap;
	}
	.sigs-table-next {
		table-layout: auto;
	}
	.sigs-table-next thead th:nth-child(2) {
		white-space: nowrap;
	}
	.sigs-table-next .r {
		white-space: normal;
		padding-inline-end: var(--space-1);
	}
	.who-link {
		font-weight: 600;
		white-space: nowrap;
	}
	.place-sub {
		display: block;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.where-text {
		display: block;
	}
	.need-word {
		display: block;
		color: var(--text-strong);
	}
	.inline-plan {
		margin-top: var(--space-1);
	}
	.inline-plan.is-end {
		text-align: end;
	}
	details.inline-plan > summary.plan-link {
		display: inline-block;
		width: fit-content;
		min-height: 0;
		padding: 0;
		list-style: none;
		background: transparent;
		background-image: none;
		border: 0;
		border-radius: 0;
		box-shadow: none;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text);
		text-decoration: underline 1px;
		text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
		text-underline-offset: 0.22em;
	}
	details.inline-plan > summary.plan-link:hover,
	details.inline-plan > summary.plan-link:active,
	details.inline-plan[open] > summary.plan-link {
		background: transparent;
		background-image: none;
		box-shadow: none;
		text-decoration-color: currentColor;
	}
	details.inline-plan > summary.plan-link::-webkit-details-marker,
	details.inline-plan > summary.plan-link::after {
		display: none;
		content: none;
	}
	@media (min-width: 700px) {
		.sigs-table-next td:first-child {
			white-space: normal;
		}
	}
	.plan-box {
		margin-top: var(--space-2);
		padding: var(--space-3);
		background: var(--surface);
		border: 2px solid var(--text-strong);
		border-radius: var(--radius);
		text-align: start;
		white-space: normal;
	}
	.schedule-link {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		margin-top: var(--space-2);
		font-size: var(--fs-label);
		font-weight: 600;
	}

	@media (max-width: 699px) {
		.lane-head,
		.lane-body {
			padding-inline: var(--space-3);
		}
		.sigs-table-next .r {
			white-space: normal;
		}
	}
</style>
