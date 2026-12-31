<script lang="ts">
	import type { PageProps } from './$types';
	import Button from '../../../../../lib/components/Button.svelte';
	import CirculatorChecklist from '../../../../../lib/components/CirculatorChecklist.svelte';
	import ReturnQuestion from '../../../../../lib/components/ReturnQuestion.svelte';
	import SheetsQuestions from '../../../../../lib/components/SheetsQuestions.svelte';
	import TurnedOff from '../../../../../lib/components/TurnedOff.svelte';
	import { OWN_TIME_BUTTON, SHEETS_INTRO } from '../../../../../lib/schedule/moreWords';

	let { data, form }: PageProps = $props();

	const typed = $derived(
		form && 'typed' in form && form.typed
			? form.typed
			: {
					n: '',
					how: '',
					instructions: '',
					planText: '',
					back: '',
					returnPlace: 'address',
					returnOther: '',
					backBy: '',
					anythingElse: ''
				}
	);
	const errors = $derived(form && 'errors' in form && form.errors ? form.errors : {});
	const backHref = $derived('basePath' in data && typeof data.basePath === 'string' ? data.basePath : `/v/${data.token}`);
	const formAction = $derived('formAction' in data && typeof data.formAction === 'string' ? data.formAction : undefined);
</script>

<svelte:head>
	<title>{data.off ? 'This link is turned off' : OWN_TIME_BUTTON} | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if data.off}
	<TurnedOff off={data} />
{:else}
	<main class="wrap">
		<p><a class="back" href={backHref}>Back to your shifts</a></p>
		<h1>{OWN_TIME_BUTTON}</h1>
		<p>{SHEETS_INTRO}</p>
		{#if errors.form}<p class="err" role="alert">{errors.form}</p>{/if}

		<form method="POST" action={formAction} class="paper panel" novalidate>
			<SheetsQuestions
				{typed}
				addressOnFile={data.addressOnFile}
				countError={errors.count ?? null}
				howError={errors.how ?? null}
			/>

			<div class="q">
				<label class="l" for="plan-text">Where you plan to collect <span class="quiet">(optional)</span></label>
				<textarea id="plan-text" name="planText" rows="2" maxlength="500">{typed.planText}</textarea>
			</div>

			<ReturnQuestion
				showPickupWhere
				addressOnFile={data.addressOnFile}
				back={typed.back}
				returnPlace={typed.returnPlace}
				returnOther={typed.returnOther}
				backError={errors.back ?? null}
				pickupWhereError={errors.pickupWhere ?? null}
			/>

			<div class="q">
				<label class="l" for="back-by">Pick a date to have the signed sheets back to us: <span class="quiet">(optional)</span></label>
				<input
					id="back-by"
					name="backBy"
					type="date"
					min={data.today}
					value={typed.backBy}
					aria-invalid={errors.backBy ? 'true' : undefined}
				/>
				{#if errors.backBy}<p class="err" role="alert">{errors.backBy}</p>{/if}
			</div>

			<div class="q">
				<label class="l" for="anything-else">Anything else? <span class="quiet">(optional)</span></label>
				<textarea id="anything-else" name="anythingElse" rows="2" maxlength="500">{typed.anythingElse}</textarea>
			</div>

			<CirculatorChecklist />

			<div class="q end">
				<Button variant="primary">Send request</Button>
				<a class="back" href={backHref}>Back</a>
			</div>
		</form>
	</main>
{/if}

<style>
	main {
		display: flex;
		flex-direction: column;
		gap: var(--gap-row);
	}
	h1,
	p {
		margin: 0;
	}
	.q {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
		margin: 0;
		padding: var(--pad-card);
		border-top: 1px solid var(--rule);
	}
	.l {
		font-weight: 700;
		color: var(--text-strong);
	}
	.q textarea,
	.q input[type='date'] {
		width: 100%;
		max-width: 28rem;
		box-sizing: border-box;
	}
	/* iOS Safari gives a date field its own minimum width and centred text, which pushed it past the card. */
	.q input[type='date'] {
		-webkit-appearance: none;
		appearance: none;
		display: block;
	}
	.q input[type='date']::-webkit-date-and-time-value {
		text-align: left;
	}
	.end {
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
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
</style>
