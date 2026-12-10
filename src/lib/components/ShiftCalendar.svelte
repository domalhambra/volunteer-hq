<script lang="ts">
	// One month of the volunteer's own calendar (spec 4.2): open days are
	// tinted circles with a bold number, other days plain grey. Server-rendered;
	// an open day is a link, so it works without JavaScript.
	import type { CalDay } from '../schedule/calendarMonth';
	import { addDays } from '../schedule/dates';

	let {
		days,
		month,
		today,
		href,
		monthHref,
		selected = null,
		none = false,
		kind = 'shifts'
	}: {
		days: CalDay[];
		/** YYYY-MM */
		month: string;
		/** Today, YYYY-MM-DD: the month switch offers this month and the next. */
		today: string;
		/** The link for an open day (built with picksQuery). */
		href: (date: string) => string;
		/** The link that shows a month. */
		monthHref: (month: string) => string;
		selected?: string | null;
		/** No open shift in either month. */
		none?: boolean;
		/** A runner's Sheet runs calendar (spec 7): amber circles, the days' runs in the labels. */
		kind?: 'shifts' | 'runs';
	} = $props();

	const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
	const thisMonth = $derived(today.slice(0, 7));
	const nextMonth = $derived(addDays(`${thisMonth}-01`, 32).slice(0, 7));
	const title = $derived(
		new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${month}-01T00:00:00Z`))
	);
	const monthName = (m: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long' }).format(new Date(`${m}-01T00:00:00Z`));
	/** Blank cells before the 1st: Sunday is the first column, as in the mockup. */
	const pad = $derived(days.length ? new Date(`${days[0].date}T00:00:00Z`).getUTCDay() : 0);
	/** "Thu 10 December", as the mockup says it. */
	const words = (iso: string) => {
		const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...o }).format(new Date(`${iso}T00:00:00Z`));
		return `${f({ weekday: 'short' })} ${Number(iso.slice(8, 10))} ${f({ month: 'long' })}`;
	};
	const shiftLabel = (d: CalDay) =>
		`${words(d.date)}${d.state === 'open' ? `, ${d.open} ${d.open === 1 ? 'shift' : 'shifts'} open${d.priority ? ', Priority' : ''}` : ', no open shifts'}${d.booked ? ', you are booked' : ''}${d.picked ? ', picked, not booked yet' : ''}`;
	/** The mockup's run labels: "Mon 14 December, 2 runs for you, 1 asked of the runners". */
	const runLabel = (d: CalDay) =>
		`${words(d.date)}${d.open ? `, ${d.open} ${d.open === 1 ? 'run' : 'runs'} for you` : ''}${d.asked ? `, ${d.asked} asked of the runners` : ''}${d.state === 'open' ? '' : ', no runs for you'}`;
	const label = (d: CalDay) => (kind === 'runs' ? runLabel(d) : shiftLabel(d));
</script>

<section class="cal" class:runs={kind === 'runs'} aria-label={kind === 'runs' ? `Sheet runs, ${title}` : title}>
	<div class="top">
		<h2>{title}</h2>
		<nav class="months" aria-label="Month">
			{#each [thisMonth, nextMonth] as m (m)}
				<a class="key" href={monthHref(m)} aria-current={m === month ? 'true' : undefined}>{monthName(m)}</a>
			{/each}
		</nav>
	</div>
	{#if none}
		<p class="empty">{kind === 'runs' ? 'No runs for you right now.' : 'No shifts are open yet. Check back soon, or call Lea.'}</p>
	{/if}
	<div class="days">
		{#each WEEK as w (w)}<div class="wd" aria-hidden="true">{w}</div>{/each}
		{#each { length: pad } as _, i (i)}<div></div>{/each}
		{#each days as d (d.date)}
			{@const num = Number(d.date.slice(8, 10))}
			{@const open = d.state === 'open'}
			{@const mark = d.booked ? 'booked' : d.picked ? 'picked' : null}
			{#if open}
				<a
					class="d open"
					class:sel={selected === d.date}
					class:today={d.today}
					class:pk={d.picked}
					class:asked={!!d.asked && !d.open}
					href={href(d.date)}
					aria-label={label(d)}
					aria-current={selected === d.date ? 'date' : undefined}
				>
					<span class="n">{num}</span>
					{#if d.priority}<span class="pri" aria-hidden="true">★</span>{/if}
					{#if mark === 'booked'}<span class="b">✓<span class="w"> Booked</span></span>
					{:else if mark === 'picked'}<span class="b p">●<span class="w"> Picked</span></span>
					{:else if d.asked}<span class="b p">●<span class="w"> Asked</span></span>{/if}
				</a>
			{:else}
				<div class="d" class:past={d.state === 'past'} class:today={d.today} aria-label={label(d)}>
					<span class="n">{num}</span>
				</div>
			{/if}
		{/each}
	</div>
</section>

<style>
	.cal {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}
	h2 {
		margin: 0;
	}
	.months {
		display: flex;
		gap: var(--space-2);
	}
	.months a {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		padding: 0 var(--space-3);
		color: var(--link);
		font-weight: 700;
		text-decoration: none;
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius-key);
	}
	.months a[aria-current='true'] {
		color: var(--on-fill);
		background: var(--accent-fill);
		border-color: var(--accent-fill);
	}
	.empty {
		margin: 0;
		color: var(--text-strong);
		font-weight: 700;
	}
	.days {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: var(--space-1);
	}
	.wd {
		text-align: center;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.d {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-1);
		min-height: 3.25rem;
		padding: var(--space-1) 0;
		color: var(--text-muted);
		text-decoration: none;
	}
	.n {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 2.6rem;
		height: 2.6rem;
		border-radius: 50%;
		font-size: var(--fs-body);
		line-height: 1;
	}
	.d.open {
		color: var(--link-hover);
	}
	.d.open .n {
		background: var(--azurite-wash);
		font-weight: 700;
	}
	.d.open:hover .n {
		box-shadow: 0 0 0 2px var(--accent-fill);
	}
	.d.sel .n {
		background: var(--accent-fill);
		color: var(--on-fill);
	}
	.d.pk .n {
		box-shadow: 0 0 0 3px var(--accent-fill);
	}
	.d.past {
		opacity: 0.45;
	}
	.d.today .n {
		text-decoration: underline;
		text-decoration-thickness: 2px;
		text-underline-offset: 3px;
	}
	/* A runner's calendar (spec 7, the mockup's run days): amber circles. */
	.runs .d.open {
		color: var(--limonite-ink);
	}
	.runs .d.open .n {
		background: var(--limonite-wash);
	}
	.runs .d.open:hover .n {
		box-shadow: 0 0 0 2px var(--limonite-fill);
	}
	.runs .d.sel .n {
		background: var(--limonite-fill);
		color: var(--on-fill);
	}
	.runs .d.asked .n {
		background: var(--surface-raised);
		border: 2px dashed var(--limonite-fill);
	}
	.pri {
		font-size: var(--fs-label);
		line-height: 1;
		color: var(--limonite-ink);
	}
	.b {
		font-size: var(--fs-label);
		font-weight: 700;
		line-height: 1;
		color: var(--success);
	}
	.b.p {
		color: var(--link-hover);
	}
	.w {
		display: none;
	}
	@media (min-width: 1024px) {
		.d {
			min-height: 4.9rem;
		}
		.n {
			width: 3.6rem;
			height: 3.6rem;
			font-size: calc(var(--fs-body) + 4px);
		}
		.w {
			display: inline;
		}
	}
</style>
