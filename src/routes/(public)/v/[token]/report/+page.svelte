<script lang="ts">
	// The after-shift follow-up (spec 6; mockup "Own link, after a shift",
	// fu1HTML to fuThanksHTML; first page from Dennis round 2, mockup 6B): Your
	// shift (Did you go, with the signed-sheets questions), The place, then Check
	// and send, then Thanks. Each step is a GET form back to this page with every
	// answer in the address, so nothing is saved before Send and Back walks back a step.
	import type { PageProps } from './$types';
	import Button from '../../../../../lib/components/Button.svelte';
	import TurnedOff from '../../../../../lib/components/TurnedOff.svelte';
	import SheetsQuestions from '../../../../../lib/components/SheetsQuestions.svelte';
	import { CONTACT } from '../../../../../lib/schedule/contact';
	let { data, form }: PageProps = $props();
	const contact = $derived(data.contact ?? CONTACT);
	const titles: Record<string, string> = {
		shift: 'Your shift report',
		sheets: 'Your sheets',
		place: 'The place',
		check: 'Check and send',
		thanks: 'Thanks',
		locked: 'Shift report'
	};
	const self = $derived(data.off ? '' : `/v/${data.token}/report`);
	const thanksAction = (name: string) => (data.off ? '' : `?/${name}&booking=${encodeURIComponent(data.bookingKey)}`);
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
			{#if data.flagged}
				<p>
					You flagged something on your sheets. Please let {contact.name} know{#if contact.email && contact.phone && contact.dial}: email <a href={`mailto:${contact.email}`}>{contact.email}</a> or call or text <a href={`tel:${contact.dial}`}>{contact.phone}</a>.{:else if contact.email}: email <a href={`mailto:${contact.email}`}>{contact.email}</a>.{:else if contact.phone && contact.dial}: call or text <a href={`tel:${contact.dial}`}>{contact.phone}</a>.{:else}.{/if}
				</p>
			{/if}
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
				{#if data.step === 'shift'}
					<h1>Your shift report</h1>
					<p class="quiet">{data.when}</p>
					{#if data.petitionOn}
						<p>Answer a few quick questions so we can schedule pickup of your signed sheets and log your shift.</p>
					{/if}
					<!-- B17, mockup 6B: one question, three answers, sent with Next. The place fields and the
					     signed-sheets questions are always in the page; CSS :has() shows each only when it applies,
					     and without :has() they stay in view, each labelled, so it works with no JavaScript. -->
					<section class="paper panel">
						<fieldset class="rq went">
							<legend class="l">Did you go to your shift?</legend>
							<div class="radios">
								<label class="pick"><input type="radio" name="went" value="yes" checked={data.draft.went === 'yes'} />Yes, I went</label>
								<label class="pick"><input type="radio" name="went" value="place" checked={data.draft.went === 'place'} />I petitioned somewhere else</label>
								<div class="follow" role="group" aria-labelledby="follow-l">
									<p class="if" id="follow-l">If you petitioned somewhere else</p>
									<div class="field">
										<label for="instead">Where did you go?</label>
										<select id="instead" name="instead">
											<option value="" selected={!data.draft.instead}>Pick a place</option>
											{#each data.placeChoices as placeName (placeName)}
												<option value={placeName} selected={data.draft.instead === placeName}>{placeName}</option>
											{/each}
										</select>
									</div>
									<div class="field">
										<label for="insteadOther">Not on the list? Type the place</label>
										<input
											id="insteadOther"
											name="insteadOther"
											type="text"
											maxlength="500"
											placeholder="Name of the place, Metro stop, or intersection"
											value={data.draft.insteadOther ?? ''}
										/>
									</div>
								</div>
								<label class="pick"><input type="radio" name="went" value="no" checked={data.draft.went === 'no'} />No, I couldn't make it</label>
							</div>
						</fieldset>
						{#if data.petitionOn}
							<div class="signed">
								<div class="rq field">
									<p class="if">If you petitioned</p>
									<label for="sig"><strong>How many signatures did you get?</strong> <span class="quiet">A guess is fine. (Each sheet holds up to 10 signatures.)</span></label>
									<input id="sig" name="sig" type="number" inputmode="numeric" min="0" max="10000" value={data.draft.sig ?? ''} />
								</div>
								<fieldset class="rq field">
									<legend><strong>Signed sheets are precious. How should they get back to us?</strong></legend>
									<label class="choice"><input type="radio" name="back" value="pickup" checked={data.draft.back === 'pickup'} />Please pick them up from me</label>
									<label class="choice"><input type="radio" name="back" value="bring" checked={data.draft.back === 'bring'} />I'll bring them to you</label>
									<p class="quiet">You'll hear from us soon to schedule pickup or drop-off. Only an organizer collects signed sheets.</p>
								</fieldset>
								{#if data.nextDay}
									<div class="rq field">
										<p id="q-blank"><strong>Do you have blank sheets left for your next shift, {data.nextDay}?</strong></p>
										{@render choices('blank', BLANK, data.draft.blank, 'q-blank')}
									</div>
									{#if data.draft.blank === 'more'}
										<div class="asks">
											<SheetsQuestions typed={{ n: data.draft.n === null ? '' : String(data.draft.n), how: data.draft.how ?? '' }} />
										</div>
									{/if}
								{/if}
							</div>
						{/if}
						<div class="end">{@render foot()}</div>
					</section>
				{:else if data.step === 'sheets'}
					<h1>Your sheets</h1>
					<!-- Circulator checklist (2026-12-14): shown when petition is on, went is yes or place, and sig > 0.
					     What couldn't you fix? is always in the page; CSS :has() reveals it when the second radio is checked. -->
					<section class="paper panel">
						<div class="rq">
							<p>Before you hand in your signed sheets, check each one:</p>
							<ul class="checklist">
								<li>
									Your name and full address, with unit number and zip code, are clearly printed in the circulator affidavit.
									<span class="quiet">Best done before anyone signs. If they're missing and the sheet leaves your hands, no one else can fill them in.</span>
								</li>
								<li>Every signer's row has a month and day. If one is missing or wrong, flag it below.</li>
								<li>You signed the affidavit clearly.</li>
								<li>You dated it with 26 or 2026, on or after the latest date a signer wrote on that sheet. You may correct your own date if you initial it.</li>
							</ul>
						</div>
						<fieldset class="rq checked">
							<legend class="l">Did you check every sheet?</legend>
							<div class="radios">
								<label class="pick"><input type="radio" name="checked" value="ok" checked={data.draft.checked === 'ok'} />Yes, all good</label>
								<label class="pick"><input type="radio" name="checked" value="flag" checked={data.draft.checked === 'flag'} />Yes, and there's something I couldn't fix</label>
								<div class="follow" role="group" aria-labelledby="flag-follow-l">
									<p class="if" id="flag-follow-l">If there's something you couldn't fix</p>
									<div class="field">
										<label for="flag">What couldn't you fix?</label>
										<textarea id="flag" name="flag" rows="2" maxlength="500">{data.draft.flag ?? ''}</textarea>
									</div>
								</div>
							</div>
						</fieldset>
						<div class="end">{@render foot()}</div>
					</section>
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
					{@render foot()}
				{/if}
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
	.checklist {
		list-style: disc;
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
	/* Your shift (B17, mockup 6B): the questions on one paper panel, a rule between them. */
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
	.radios {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	/* A radio card: the whole row is the target, at least 56px tall. */
	.pick {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 56px;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--control-edge);
		border-radius: var(--radius);
		background: var(--surface-raised);
		color: var(--text-strong);
		cursor: pointer;
	}
	.pick input {
		flex: none;
		width: 22px;
		height: 22px;
		margin: 0;
		accent-color: var(--accent-fill);
	}
	.pick:has(input:checked) {
		background: var(--azurite-wash);
		border-color: var(--accent-fill);
		box-shadow: inset 0 0 0 1px var(--accent-fill);
		font-weight: 700;
	}
	.pick:has(input:focus-visible) {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	/* The place fields under "I petitioned somewhere else". */
	.follow {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		margin-left: var(--space-3);
		padding-left: var(--space-3);
		border-left: 3px solid var(--accent-fill);
	}
	.if {
		font-weight: 700;
		color: var(--text-muted);
	}
	.panel .asks {
		margin-inline: 0;
	}
	.end {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
	}
	/* Where :has() works, each follow-up shows only when it applies and needs no "If you ..." line.
	   Where it does not, everything stays in view under those lines, and Send keeps only what applies. */
	@supports selector(:has(*)) {
		.went:not(:has(input[value='place']:checked)) .follow,
		.checked:not(:has(input[value='flag']:checked)) .follow,
		.panel:has(.went input[value='no']:checked) .signed,
		.if {
			display: none;
		}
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
