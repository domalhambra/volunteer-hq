<script lang="ts" module>
	/** An open spot as the picker shows it. Never who else is on the shift. */
	export type PickerSpot = {
		key: string;
		date: string;
		start: string;
		end: string;
		where: string;
		address: string | null;
		part: string | null;
		open: number;
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { dateWords, timeWords } from '../schedule/dates';

	// The volunteer's open-spot picker, two ways to look at the same spots:
	// a list under day headings, with a part-of-town filter, and a strip of the
	// days that have open spots, where a day shows its spots by place. Both work
	// without JavaScript: the switches are radio buttons, and CSS shows the
	// chosen view, day and part of town. `take` renders the control for one spot.
	let { spots, name = 'spots', take }: { spots: PickerSpot[]; name?: string; take: Snippet<[PickerSpot]> } = $props();

	const PART_ORDER = ['Northwest', 'Northeast', 'Southeast', 'Southwest'];
	// The CSS below has rules for this many days and parts of town.
	const MAX_DAYS = 16;
	const MAX_PARTS = 6;

	const byTime = (a: PickerSpot, b: PickerSpot) => a.start.localeCompare(b.start) || a.where.localeCompare(b.where);
	const days = $derived(
		[...new Set(spots.map((s) => s.date))]
			.sort()
			.slice(0, MAX_DAYS)
			.map((date) => {
				const list = spots.filter((s) => s.date === date).sort(byTime);
				const places = [...new Set(list.map((s) => s.where))].map((where) => ({
					where,
					address: list.find((s) => s.where === where)?.address ?? null,
					slots: list.filter((s) => s.where === where)
				}));
				return { date, list, places, open: list.reduce((n, s) => n + s.open, 0) };
			})
	);
	const parts = $derived(
		[...new Set(spots.map((s) => s.part).filter((p): p is string => !!p))]
			.sort((a, b) => PART_ORDER.indexOf(a) - PART_ORDER.indexOf(b))
			.slice(0, MAX_PARTS)
	);
	const partClass = (s: PickerSpot) => (s.part && parts.includes(s.part) ? `part-${parts.indexOf(s.part)}` : 'part-none');
	const daysOf = (d: { list: PickerSpot[] }) => [...new Set(d.list.map(partClass))].join(' ');

	const asUtc = (date: string) => new Date(`${date}T12:00:00Z`);
	const weekday = (date: string) => asUtc(date).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
	const dayOfMonth = (date: string) => asUtc(date).getUTCDate();
	const spotWords = (n: number) => `${n} ${n === 1 ? 'spot' : 'spots'} open`;
</script>

{#if days.length === 0}
	<p class="quiet">No open spots in the next two weeks.</p>
{:else}
	<div class="picker">
		<div class="bank" role="radiogroup" aria-label="Show open spots">
			<label><input type="radio" class="view-list" name={`${name}-view`} value="list" checked />List</label>
			<label><input type="radio" class="view-days" name={`${name}-view`} value="days" />By day</label>
		</div>

		<div class="list-view">
			{#if parts.length > 1}
				<div class="bank parts" role="radiogroup" aria-label="Part of town">
					<label><input type="radio" class="part-all" name={`${name}-part`} value="" checked />All</label>
					{#each parts as p, i (p)}
						<label><input type="radio" class={`pick-part-${i}`} name={`${name}-part`} value={p} />{p}</label>
					{/each}
				</div>
			{/if}
			{#each days as d (d.date)}
				<section class={`day ${daysOf(d)}`}>
					<h3>{dateWords(d.date)}</h3>
					<ul class="slots">
						{#each d.list as s (s.key)}
							<li class={`slot paper ${partClass(s)}`}>
								<div class="what">
									<strong>{s.where}</strong>
									<span>{timeWords(s.start, s.end)} <span class="quiet">· {spotWords(s.open)}{s.part ? ` · ${s.part}` : ''}</span></span>
									{#if s.address}<span class="quiet">{s.address}</span>{/if}
								</div>
								<div class="take">{@render take(s)}</div>
							</li>
						{/each}
					</ul>
				</section>
			{/each}
		</div>

		<div class="day-view">
			<div class="strip" role="radiogroup" aria-label="Pick a day">
				{#each days as d, i (d.date)}
					<label class="chip">
						<input type="radio" class={`pick-day-${i}`} name={`${name}-day`} value={d.date} checked={i === 0} />
						<span class="label">{weekday(d.date)}</span>
						<strong class="num">{dayOfMonth(d.date)}</strong>
						<span class="label">{d.open} open</span>
					</label>
				{/each}
			</div>
			{#each days as d, i (d.date)}
				<section class={`day-panel day-${i}`}>
					<h3>{dateWords(d.date)}</h3>
					{#each d.places as pl (pl.where)}
						<div class="place paper">
							<h4>{pl.where}</h4>
							{#if pl.address}<p class="quiet">{pl.address}</p>{/if}
							<ul class="times">
								{#each pl.slots as s (s.key)}
									<li>
										<span class="when"><strong>{timeWords(s.start, s.end)}</strong> <span class="quiet label">{spotWords(s.open)}</span></span>
										<span class="take">{@render take(s)}</span>
									</li>
								{/each}
							</ul>
						</div>
					{/each}
				</section>
			{/each}
		</div>
	</div>
{/if}

<style>
	.picker {
		display: flex;
		flex-direction: column;
		gap: var(--gap-row);
	}
	h3 {
		font-size: var(--fs-h2);
		margin: 0;
	}
	h4 {
		font-size: var(--fs-body);
		margin: 0;
	}
	.list-view,
	.day-view,
	.day,
	.day-panel {
		display: flex;
		flex-direction: column;
		gap: var(--gap-item);
	}
	.slots,
	.times {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.slot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--gap-item);
		padding: var(--pad-card);
	}
	.what {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.place {
		padding: var(--pad-card);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.place p {
		margin: 0;
	}
	.times li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--gap-item);
		border-top: 1px solid var(--section-150);
		padding-top: var(--space-2);
	}

	/* The day strip: a scrolling row of the days that have open spots. */
	.strip {
		display: flex;
		gap: var(--space-2);
		overflow-x: auto;
		padding: var(--space-1) var(--space-1) var(--space-2);
		scroll-snap-type: x proximity;
	}
	.chip {
		flex: 0 0 auto;
		scroll-snap-align: start;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-width: 72px;
		min-height: var(--control-min);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface-raised);
		color: var(--text);
		cursor: pointer;
		line-height: var(--lh-tight);
	}
	.chip .num {
		font-size: var(--fs-h2);
	}
	.chip input {
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
	}
	.chip:hover {
		background: var(--section-050);
	}
	.chip:has(input:checked) {
		background: var(--accent-fill);
		border-color: var(--accent-fill);
		color: var(--accent-on-fill);
	}
	.chip:has(input:focus-visible) {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}

	/* Which view, which day and which part of town: chosen by the radios, no script needed. */
	.picker:has(.view-list:checked) .day-view,
	.picker:has(.view-days:checked) .list-view {
		display: none;
	}
	.day-panel {
		display: none;
	}
	.picker:has(.pick-day-0:checked) .day-0,
	.picker:has(.pick-day-1:checked) .day-1,
	.picker:has(.pick-day-2:checked) .day-2,
	.picker:has(.pick-day-3:checked) .day-3,
	.picker:has(.pick-day-4:checked) .day-4,
	.picker:has(.pick-day-5:checked) .day-5,
	.picker:has(.pick-day-6:checked) .day-6,
	.picker:has(.pick-day-7:checked) .day-7,
	.picker:has(.pick-day-8:checked) .day-8,
	.picker:has(.pick-day-9:checked) .day-9,
	.picker:has(.pick-day-10:checked) .day-10,
	.picker:has(.pick-day-11:checked) .day-11,
	.picker:has(.pick-day-12:checked) .day-12,
	.picker:has(.pick-day-13:checked) .day-13,
	.picker:has(.pick-day-14:checked) .day-14,
	.picker:has(.pick-day-15:checked) .day-15 {
		display: flex;
	}
	.picker:has(.pick-part-0:checked) :is(.slot, .day):not(.part-0),
	.picker:has(.pick-part-1:checked) :is(.slot, .day):not(.part-1),
	.picker:has(.pick-part-2:checked) :is(.slot, .day):not(.part-2),
	.picker:has(.pick-part-3:checked) :is(.slot, .day):not(.part-3),
	.picker:has(.pick-part-4:checked) :is(.slot, .day):not(.part-4),
	.picker:has(.pick-part-5:checked) :is(.slot, .day):not(.part-5) {
		display: none;
	}
</style>
