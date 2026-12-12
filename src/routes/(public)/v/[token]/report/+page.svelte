<script lang="ts">
	// The after-shift follow-up (spec 6; mockup "Own link, after a shift",
	// fu1HTML to fuThanksHTML): three questions, then Check and send, then Thanks.
	// Each step is a GET form back to this page with every answer in the
	// address, so nothing is saved before Send and Back walks back a step.
	import type { PageProps } from './$types';
	import Button from '../../../../../lib/components/Button.svelte';
	import TurnedOff from '../../../../../lib/components/TurnedOff.svelte';
	import SheetsQuestions from '../../../../../lib/components/SheetsQuestions.svelte';
	import { OTHER_PLACE } from '../../../../../lib/schedule/followUp';
	let { data, form }: PageProps = $props();
	const titles: Record<string, string> = {
		went: 'Did you go',
		sheets: 'Signed sheets',
		place: 'The place',
		check: 'Check and send',
		thanks: 'Thanks',
		locked: 'Shift report'
	};
	const self = $derived(data.off ? '' : `/v/${data.token}/report`);
	const thanksAction = (name: string) => (data.off ? '' : `?/${name}&booking=${encodeURIComponent(data.bookingKey)}`);
	const WENT = [
		['yes', 'Yes, as planned'],
		['time', 'Yes, at a different time'],
		['place', 'Yes, at a different place'],
		['no', "No, I couldn't go"]
	] as const;
	const PLACE = [
		['good', 'Busy. Worth going back.'],
		['time', 'Worth going back, at a different time'],
		['no', 'Not worth going back']
	] as const;
	const BLANK = [
		['enough', 'Yes, I have enough'],
		['more', 'No, I need more']
	] as const;
</script>

<svelte:head>
	<title>{data.off ? 'This link is turned off' : titles[data.step]} | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#snippet stepBar()}
	{#if data.step !== 'thanks' && data.step !== 'locked' && data.steps}
		{@const idx = data.steps.findIndex((s) => s.key === data.step)}
		<ol class="steps" aria-label="Steps">
			{#each data.steps as s, k (s.key)}
				<li class:was={k < idx} class:now={k === idx} aria-current={k === idx ? 'step' : undefined}><span>{k + 1}</span>{s.words}</li>
			{/each}
		</ol>
	{/if}
{/snippet}

{#snippet carried()}
	<input type="hidden" name="booking" value={data.bookingKey} />
	<input type="hidden" name="step" value={data.step} />
	{#if data.step !== 'thanks' && data.step !== 'locked'}
		{#each data.hidden as h (h.name)}<input type="hidden" name={h.name} value={h.value} />{/each}
	{/if}
	<!-- Enter in a field means Next, not the first choice key. -->
	<button class="enter" name="go" value="next" tabindex="-1" aria-hidden="true">Next</button>
{/snippet}

{#snippet choices(key: string, list: readonly (readonly [string, string])[], now: string | null, labelledBy: string)}
	<div class="choose" role="group" aria-labelledby={labelledBy}>
		{#each list as [value, words] (value)}
			<button class="key key-action big" name="set" value={`${key}:${value}`} formnovalidate aria-pressed={now === value}>{words}</button>
		{/each}
	</div>
{/snippet}

{#snippet foot()}
	{#if data.step !== 'thanks' && data.step !== 'locked' && data.problem}<p class="err" role="alert">{data.problem}</p>{/if}
	<div class="row">
		<Button variant="primary" name="go" value="next">Next</Button>
		{#if data.step !== 'thanks' && data.step !== 'locked'}<a class="back" href={data.backHref}>Back</a>{/if}
	</div>
{/snippet}

{#if data.off}
	<TurnedOff off={data} />
{:else}
	<main class="wrap">
		{#if data.step === 'locked'}
			<h1>{data.locked}</h1>
			<p>{data.when}</p>
			<p><a class="back" href={`/v/${data.token}`}>Back to your page</a></p>
		{:else if data.step === 'thanks'}
			<h1>Thanks, {data.first}</h1>
			{#each data.lines as line (line)}<p>{line}</p>{/each}
			<section class="card next-steps">
				<h2>Next steps</h2>
				<ul>
					{#if data.hasSignedSheets}
						<li>Schedule your signed sheets back: you'll hear from the team soon to set up pickup or drop-off.</li>
					{/if}
					<li>Book your next shift when you are ready.</li>
					{#if data.moreHref}
						<li>Need more blank sheets? Ask for more sheets below or from an upcoming shift on your Volunteer Scheduling Page.</li>
					{/if}
				</ul>
			</section>
			<div class="row">
				<Button variant="primary" href={`/v/${data.token}`}>Book your next shift</Button>
				{#if data.moreHref && data.moreLabel}<Button variant="row" href={data.moreHref}>{data.moreLabel}</Button>{/if}
			</div>
			<form method="POST" action={thanksAction('places')} class="field more-place">
				<label for="places">Know a good place to petition? <span class="quiet">(you can skip this)</span></label>
				<textarea id="places" name="places" rows="2">{data.places}</textarea>
				{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}
				{#if data.saved}<p role="status">Saved. Thank you.</p>{/if}
				<div><Button variant="row">Send this place</Button></div>
			</form>
		{:else if data.step === 'check'}
			{@render stepBar()}
			<h1>Check and send</h1>
			<p class="quiet">Nothing is sent until you press the blue button.</p>
			{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}
			<section class="paper panel">
				<ul class="answers">
					{#each data.rows as r (r.label)}
						<li>
							<p class="l">{r.label}</p>
							<p>{r.words}</p>
							<p><a class="back" href={r.href}>Change</a></p>
						</li>
					{/each}
				</ul>
				<form method="POST" action={data.sendAction} class="row foot">
					<Button variant="primary">Send</Button>
					<a class="back" href={data.backHref}>Back</a>
				</form>
			</section>
		{:else}
			<form method="GET" action={self} class="flow">
				{@render carried()}
				{@render stepBar()}
				{#if data.step === 'went'}
					<h1 id="q-went">Did you go to your shift?</h1>
					<p class="quiet">{data.when}</p>
					{#if data.petitionOn}
						<p>Answer a few quick questions so we can schedule pickup of your signed sheets and log your shift.</p>
					{/if}
					{@render choices('went', WENT, data.draft.went, 'q-went')}
					{#if data.draft.went === 'time'}
						<div class="field">
							<label for="what">What time did you go? <span class="quiet">(you can skip this)</span></label>
							<input id="what" name="what" type="text" maxlength="500" placeholder="For example: 2 pm to 4 pm" value={data.draft.what ?? ''} />
						</div>
					{:else if data.draft.went === 'place'}
						<div class="field">
							<label for="instead">Where did you go?</label>
							<select id="instead" name="instead">
								<option value="" selected={!data.draft.instead}>Pick a place</option>
								{#each data.placeChoices as placeName (placeName)}
									<option value={placeName} selected={data.draft.instead === placeName}>{placeName}</option>
								{/each}
								<option value={OTHER_PLACE} selected={data.draft.instead === OTHER_PLACE}>Somewhere not on the list</option>
							</select>
						</div>
						<div class="field">
							<label for="insteadOther">Type the place you went</label>
							<input
								id="insteadOther"
								name="insteadOther"
								type="text"
								maxlength="500"
								placeholder="Name of the place, Metro stop, or intersection"
								value={data.draft.insteadOther ?? ''}
							/>
						</div>
					{/if}
				{:else if data.step === 'sheets'}
					<h1>Signed sheets and pickup</h1>
					<div class="field">
						<label for="sig"><strong>How many signatures did you get?</strong> <span class="quiet">A guess is fine. (Each sheet holds up to 10 signatures.)</span></label>
						<input id="sig" name="sig" type="number" inputmode="numeric" min="0" max="10000" value={data.draft.sig ?? ''} />
					</div>
					<fieldset class="field">
						<legend><strong>Signed sheets are precious. How should they get back to us?</strong></legend>
						<label class="choice"><input type="radio" name="back" value="pickup" checked={data.draft.back === 'pickup'} />Please pick them up from me</label>
						<label class="choice"><input type="radio" name="back" value="bring" checked={data.draft.back === 'bring'} />I'll bring them to you</label>
						<p class="quiet">You'll hear from us soon to schedule pickup or drop-off. Only an organizer collects signed sheets.</p>
					</fieldset>
					{#if data.nextDay}
						<div class="field">
							<p id="q-blank"><strong>Do you have blank sheets left for your next shift, {data.nextDay}?</strong></p>
							{@render choices('blank', BLANK, data.draft.blank, 'q-blank')}
						</div>
						{#if data.draft.blank === 'more'}
							<div class="asks">
								<SheetsQuestions typed={{ n: data.draft.n === null ? '' : String(data.draft.n), how: data.draft.how ?? '' }} />
							</div>
						{/if}
					{/if}
				{:else}
					<h1 id="q-place">What was the place like?</h1>
					<p class="quiet">This tells us whether to schedule it again, and when.</p>
					{@render choices('place', PLACE, data.draft.place, 'q-place')}
					{#if data.draft.place === 'time'}
						<div class="field">
							<label for="time">What time would be better? <span class="quiet">(you can skip this)</span></label>
							<input id="time" name="time" type="text" maxlength="500" value={data.draft.time ?? ''} />
						</div>
					{/if}
					<div class="field">
						<label for="note">Anything else about the place? <span class="quiet">(you can skip this)</span></label>
						<textarea id="note" name="note" rows="2" maxlength="500">{data.draft.note ?? ''}</textarea>
					</div>
				{/if}
				{@render foot()}
			</form>
		{/if}
	</main>
{/if}

<style>
	main,
	.flow {
		display: flex;
		flex-direction: column;
		gap: var(--gap-row);
	}
	p,
	h1 {
		margin: 0;
	}
	h1 + .quiet {
		margin-top: calc(-1 * var(--space-2));
	}
	.steps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		color: var(--text-muted);
	}
	.steps li {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.steps li span {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.75rem;
		height: 1.75rem;
		border-radius: 50%;
		border: 2px solid var(--section-400);
		font-weight: 700;
		font-size: var(--fs-label);
	}
	.steps li.now {
		color: var(--text-strong);
		font-weight: 700;
	}
	.steps li.now span {
		background: var(--accent-fill);
		border-color: var(--accent-fill);
		color: var(--on-fill);
	}
	.steps li.was span {
		border-color: var(--accent-fill);
		color: var(--link-hover);
	}
	.choose {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.big {
		min-height: 56px;
		font-size: var(--fs-h2);
		justify-content: flex-start;
		text-align: left;
		color: var(--text-strong);
	}
	.big[aria-pressed='true'] {
		background: var(--azurite-wash);
		border: 2px solid var(--accent-fill);
		box-shadow: none;
		color: var(--link-hover);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin: 0;
		min-width: 0;
		padding: 0;
		border: 0;
		color: var(--text);
	}
	.field legend {
		padding: 0;
		margin-bottom: var(--space-2);
	}
	.field input[type='text'],
	.field select,
	.field textarea {
		width: 100%;
		max-width: 28rem;
		box-sizing: border-box;
	}
	.next-steps h2 {
		margin: 0;
		font-size: var(--fs-h2);
	}
	.next-steps ul {
		margin: 0;
		padding-left: var(--space-4);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.field input[type='number'] {
		width: 7rem;
		font-size: var(--fs-h2);
	}
	.choice {
		color: var(--text);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3) var(--space-4);
	}
	.answers {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.answers li {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
	}
	.answers li:first-child {
		border-top: 0;
	}
	.answers .l {
		font-weight: 700;
		color: var(--text-strong);
	}
	.foot {
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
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
	/* The count and how questions open under "No, I need more", in the flow as the mockup has them. */
	.asks {
		display: flex;
		flex-direction: column;
		margin-inline: calc(-1 * var(--pad-card));
	}
	.more-place {
		padding-top: var(--space-4);
		border-top: 1px solid var(--rule);
	}
	/* The form's default key for Enter: off screen, out of the tab order. */
	.enter {
		position: absolute;
		left: -100vw;
		width: 1px;
		height: 1px;
		overflow: hidden;
	}
</style>
