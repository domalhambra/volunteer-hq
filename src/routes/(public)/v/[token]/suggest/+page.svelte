<script lang="ts">
	import type { PageProps } from './$types';
	import TurnedOff from '../../../../../lib/components/TurnedOff.svelte';
	import Button from '../../../../../lib/components/Button.svelte';

	let { data, form }: PageProps = $props();

	const typed = $derived(
		form?.typed ?? {
			name: '',
			kind: '',
			address: '',
			ward: 'Not sure',
			days: [] as string[],
			eventDate: data.off ? '' : data.datePrefill,
			goDate: data.off ? '' : data.datePrefill,
			from: '',
			to: '',
			note: ''
		}
	);
	/** All days ticks or unticks every day box; without JavaScript the server reads it as every day. */
	function tickAllDays(e: Event) {
		const box = e.currentTarget as HTMLInputElement;
		for (const el of box.closest('fieldset')?.querySelectorAll<HTMLInputElement>('input[name="days"]') ?? []) el.checked = box.checked;
	}
	/** Unticking one day unticks All days; ticking the last one ticks it. */
	function tickOneDay(e: Event) {
		const set = (e.currentTarget as HTMLInputElement).closest('fieldset');
		const [all, ...days] = [...(set?.querySelectorAll<HTMLInputElement>('input[name="days"]') ?? [])];
		if (all) all.checked = days.every((d) => d.checked);
	}
	const own = $derived(data.off ? '' : ('basePath' in data && typeof data.basePath === 'string' ? data.basePath : `/v/${data.token}`));
	const formAction = $derived('formAction' in data && typeof data.formAction === 'string' ? data.formAction : undefined);
	const errors = $derived(form && 'errors' in form && form.errors ? form.errors : {});
	const noWorkbookMessage = $derived(
		form && 'noWorkbookNotice' in form && form.noWorkbookNotice
			? form.noWorkbookNotice
			: !data.off && data.noWorkbook
				? data.noWorkbookNotice
				: ''
	);
</script>

<svelte:head>
	<title>{data.off ? 'This link is turned off' : 'Suggest a place and time'} | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if data.off}
	<TurnedOff off={data} />
{:else if data.thanks}
	<main class="wrap">
		<h1>Suggest a place and time</h1>
		<section class="paper panel">
			<div class="card stack">
				<p>Thanks. Dennis will look at it and get back to you.</p>
				<div class="row">
					<Button variant="action" href={own}>Back to your shifts</Button>
					<a class="back" href={`${own}/suggest`}>Suggest another place</a>
				</div>
			</div>
		</section>
	</main>
{:else}
	<main class="wrap">
		<p><a class="back" href={own}>Back to your shifts</a></p>
		<h1>Suggest a place and time</h1>
		{#if noWorkbookMessage}
			<p class="well notice" role="status">{noWorkbookMessage}</p>
		{/if}
		<form method="POST" action={formAction} class="paper panel" novalidate>
			<div class="rq field">
				<label for="name">Place name <span class="quiet">(required)</span></label>
				<input
					id="name"
					name="name"
					type="text"
					maxlength="200"
					required
					value={typed.name}
					aria-invalid={errors.name ? 'true' : undefined}
				/>
				{#if errors.name}<p class="err" role="alert">{errors.name}</p>{/if}
			</div>

			<fieldset class="rq kind">
				<legend class="l">Is it a regular spot or a one-time event? <span class="quiet">(required)</span></legend>
				<div class="radios">
					<label class="pick">
						<input type="radio" name="kind" value="location" required checked={typed.kind === 'location'} />
						A regular spot
					</label>
					<label class="pick">
						<input type="radio" name="kind" value="event" checked={typed.kind === 'event'} />
						A one-time event
					</label>
				</div>
				{#if errors.kind}<p class="err" role="alert">{errors.kind}</p>{/if}
			</fieldset>

			<div class="rq field">
				<label for="address">Address</label>
				<input id="address" name="address" type="text" maxlength="300" value={typed.address} />
			</div>

			<div class="rq field">
				<label for="ward">Ward</label>
				<select id="ward" name="ward" aria-invalid={errors.ward ? 'true' : undefined}>
					<option value="Not sure" selected={!typed.ward || typed.ward === 'Not sure'}>Not sure</option>
					{#each data.wards as ward (ward)}
						<option value={ward} selected={typed.ward === ward}>{ward}</option>
					{/each}
				</select>
				{#if errors.ward}<p class="err" role="alert">{errors.ward}</p>{/if}
			</div>

			<fieldset class="rq field for-location">
				<legend class="l">Which days is it on?</legend>
				<p class="if">If it is a regular spot</p>
				<div class="days">
					<label class="day-pick">
						<input
							type="checkbox"
							name="days"
							value={data.allDays}
							checked={data.days.every((d) => typed.days.includes(d))}
							onchange={tickAllDays}
						/>
						<span>{data.allDays}</span>
					</label>
					{#each data.days as day (day)}
						<label class="day-pick">
							<input type="checkbox" name="days" value={day} checked={typed.days.includes(day)} onchange={tickOneDay} />
							<span>{day}</span>
						</label>
					{/each}
				</div>
			</fieldset>

			<div class="rq field for-event">
				<p class="if">If it is a one-time event</p>
				<label for="eventDate">Date</label>
				<input
					id="eventDate"
					name="eventDate"
					type="date"
					value={typed.eventDate}
					aria-invalid={errors.eventDate ? 'true' : undefined}
				/>
				{#if errors.eventDate}<p class="err" role="alert">{errors.eventDate}</p>{/if}
			</div>

			<div class="rq field">
				<label for="goDate">The day you'd go <span class="quiet">(required)</span></label>
				<input
					id="goDate"
					name="goDate"
					type="date"
					required
					value={typed.goDate}
					aria-invalid={errors.goDate ? 'true' : undefined}
				/>
				{#if errors.goDate}<p class="err" role="alert">{errors.goDate}</p>{/if}
				<div class="times">
					<div class="field">
						<label for="from">From</label>
						<select id="from" name="from">
							<option value="" selected={!typed.from}>Start time</option>
							{#each data.times as t (t)}
								<option value={t} selected={typed.from === t}>{t}</option>
							{/each}
						</select>
					</div>
					<div class="field">
						<label for="to">To</label>
						<select id="to" name="to">
							<option value="" selected={!typed.to}>End time</option>
							{#each data.times as t (t)}
								<option value={t} selected={typed.to === t}>{t}</option>
							{/each}
						</select>
					</div>
				</div>
				{#if errors.times}<p class="err" role="alert">{errors.times}</p>{/if}
			</div>

			<div class="rq field">
				<label for="note">Anything Dennis should know?</label>
				<textarea id="note" name="note" rows="3" maxlength="1000">{typed.note}</textarea>
			</div>

			<div class="rq end">
				<Button variant="primary">Send</Button>
				<a class="back" href={own}>Back</a>
			</div>
		</form>
	</main>
{/if}

<style>
	main {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	h1,
	p {
		margin: 0;
	}
	.notice {
		padding: var(--pad-card);
	}
	.panel .rq {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
		margin: 0;
		padding: var(--pad-card);
		border: 0;
		border-top: 1px solid var(--rule);
		border-radius: 0;
	}
	.panel > .rq:first-child {
		border-top: 0;
	}
	.panel .rq > legend {
		float: left;
		width: 100%;
		padding: 0;
		margin-bottom: var(--space-2);
	}
	.l {
		font-weight: 700;
		color: var(--text-strong);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.field label {
		font-weight: 700;
		color: var(--text-strong);
	}
	.field input[type='text'],
	.field input[type='date'],
	.field select,
	.field textarea {
		min-height: var(--control-h);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--control-edge);
		border-radius: var(--radius);
		background: var(--surface-raised);
		color: var(--text-strong);
		font: inherit;
	}
	.field textarea {
		min-height: calc(var(--control-h) * 2);
	}
	.radios {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.pick {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: var(--control-h);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--control-edge);
		border-radius: var(--radius);
		background: var(--surface-raised);
		color: var(--text-strong);
		cursor: pointer;
	}
	.pick input {
		flex: none;
		width: 1.375rem;
		height: 1.375rem;
		margin: 0;
		accent-color: var(--accent-fill);
	}
	.pick:has(input:checked) {
		background: var(--azurite-wash);
		border-color: var(--accent-fill);
		box-shadow: inset 0 0 0 1px var(--accent-fill);
		font-weight: 700;
	}
	.days {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.day-pick {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		border: 1px solid var(--control-edge);
		border-radius: var(--radius);
		background: var(--surface-raised);
		color: var(--text-strong);
		cursor: pointer;
	}
	.day-pick input {
		width: 1.25rem;
		height: 1.25rem;
		margin: 0;
		accent-color: var(--accent-fill);
	}
	.day-pick:has(input:checked) {
		background: var(--azurite-wash);
		border-color: var(--accent-fill);
		font-weight: 700;
	}
	.times {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
		gap: var(--space-3);
		margin-top: var(--space-2);
	}
	.if {
		font-weight: 700;
		color: var(--text-muted);
	}
	.row,
	.end {
		display: flex;
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3) var(--space-4);
	}
	.back {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-min);
		color: var(--link);
	}
	.err {
		color: var(--danger);
		font-weight: 700;
	}
	/* Where :has() works, show day checkboxes only for a regular spot and Event date only for an event.
	   Without :has(), both stay visible under the "If it is ..." line so the form works cleanly without JS. */
	@supports selector(:has(*)) {
		.panel:not(:has(input[name='kind'][value='location']:checked)) .for-location,
		.panel:not(:has(input[name='kind'][value='event']:checked)) .for-event,
		.if {
			display: none;
		}
	}
</style>
