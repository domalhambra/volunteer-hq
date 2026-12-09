<script lang="ts">
	import Button from './Button.svelte';

	/**
	 * "Recommend someone else" (G18, thread 7e9db8ca): a pop-up over the
	 * runner's scheduling link, from a run nobody has taken. The key is a plain link
	 * to `?recommend=<run>`, which renders this dialog open, so it works with no
	 * script; with script the key opens it as a modal, which keeps focus inside
	 * and closes on Escape. Close is a dialog form, which needs no script
	 * either. A refusal comes back to the same address, so the dialog shows it.
	 */
	let {
		run,
		open = false,
		error = null
	}: {
		run: { id: string; words: string; when: string; runners: { key: string; name: string; area: string; runs: number }[] };
		open?: boolean;
		error?: string | null;
	} = $props();
	let dialog = $state<HTMLDialogElement>();
	// M15: Send is the filled key only while the pop-up is the screen (opened by its key or its address), so the page keeps one.
	let shown = $state(false);
	const lead = $derived(open || shown);
	const id = $derived(`recommend-${run.id}`);
	const runsWords = (n: number) => (n === 0 ? 'no runs this week' : `${n} ${n === 1 ? 'run' : 'runs'} this week`);

	function show(e: MouseEvent) {
		if (!dialog || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		e.preventDefault();
		shown = true;
		dialog.showModal();
	}

	// Opened by the address (on load, or after a send comes back with an error):
	// make it a modal, so focus stays inside and Escape closes it.
	$effect(() => {
		if (open && dialog && !dialog.matches(':modal')) {
			if (dialog.open) dialog.close();
			dialog.showModal();
		}
	});
</script>

<a class="key key-row" href={`?recommend=${encodeURIComponent(run.id)}#${id}`} onclick={show}>Recommend someone else</a>
<dialog
	class="pop"
	{id}
	aria-labelledby={`${id}-title`}
	{open}
	bind:this={dialog}
	onclick={(e) => e.target === dialog && dialog?.close()}
	onclose={() => (shown = false)}
>
	<header class="pop-head">
		<h2 id={`${id}-title`}>Recommend someone else</h2>
		<form method="dialog"><button class="key key-row">Close</button></form>
	</header>
	<form method="POST" action={`?recommend=${encodeURIComponent(run.id)}&/recommend`} class="pop-body">
		<input type="hidden" name="run" value={run.id} />
		<p class="quiet">Over your Volunteer Scheduling Page, which stays where you left it. Send closes this.</p>
		<p><strong>{run.words}</strong> · {run.when}</p>
		{#if error}<p class="attention" role="alert">{error}</p>{/if}
		<fieldset>
			<legend>Who would you recommend?</legend>
			{#each run.runners as x, i (x.key)}
				<label class="runner">
					<!-- M15: the first runner, the nearest, is chosen. -->
					<input type="radio" name="who" value={x.key} required checked={i === 0} />
					<span class="runner-name">{x.name}</span>
					<span class="area">{x.area}</span>
					<span class="load">Runs sheets · {runsWords(x.runs)}</span>
				</label>
			{/each}
			<label class="runner">
				<input type="radio" name="who" value="other" required checked={run.runners.length === 0} />
				<span class="runner-name">Someone else</span>
				<span class="load">Write in who</span>
			</label>
		</fieldset>
		<div class="field">
			<label for={`${id}-name`}>Their name</label>
			<input id={`${id}-name`} name="name" type="text" autocomplete="off" placeholder="Only for someone else" />
		</div>
		<div class="field">
			<label for={`${id}-phone`}>Their phone, if you know it</label>
			<input id={`${id}-phone`} name="phone" type="tel" autocomplete="off" />
		</div>
		<div class="field">
			<label for={`${id}-note`}>Anything your organizer should know</label>
			<input id={`${id}-note`} name="note" type="text" autocomplete="off" />
		</div>
		<p><Button variant={lead ? 'primary' : 'row'}>Send to your organizer</Button></p>
		<p class="quiet">Nobody is asked yet. Your organizer decides who to contact.</p>
	</form>
</dialog>

<style>
	dialog.pop {
		width: min(36rem, calc(100vw - 2 * var(--space-3)));
		max-height: calc(100vh - 2 * var(--space-4));
		padding: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
	}
	dialog.pop::backdrop {
		background: var(--section-800);
		opacity: 0.5;
	}
	/* With no script the dialog opens in place, not as a modal: it sits over the page all the same. */
	dialog.pop[open]:not(:modal) {
		position: fixed;
		inset: 0;
		z-index: 10;
		margin: auto;
		overflow: auto;
	}
	.pop-head {
		position: sticky;
		top: 0;
		z-index: 1;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		background: var(--surface-raised);
		border-bottom: 1px solid var(--border);
	}
	.pop-head h2 {
		flex: 1;
		margin: 0;
		font-size: var(--fs-h2);
	}
	.pop-head form {
		display: contents;
	}
	.pop-body {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-3);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.runner {
		flex-basis: 100%;
		display: grid;
		grid-template-columns: auto 1fr;
		column-gap: var(--space-2);
		align-items: center;
		min-height: var(--control-min);
		padding: var(--space-2);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		font-weight: 400;
	}
	.runner input {
		grid-row: 1 / span 3;
		width: 20px;
		height: 20px;
		margin: 0;
	}
	.runner-name {
		font-weight: 700;
	}
	.area {
		justify-self: start;
		padding: 0 var(--space-2);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		background: var(--surface-raised);
		font-size: var(--fs-label);
		font-weight: 700;
	}
	.load {
		color: var(--text-muted);
	}
	@media (max-width: 40rem) {
		dialog.pop {
			width: 100vw;
			max-width: 100vw;
			height: 100vh;
			max-height: 100vh;
			margin: 0;
			border-radius: 0;
		}
	}
</style>
