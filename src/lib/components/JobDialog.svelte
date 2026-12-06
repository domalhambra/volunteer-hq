<script lang="ts" module>
	import type { Component } from 'svelte';

	/** The job open over the page: its title (the key's own words), its address, and its page once loaded. */
	export type OpenJob = { title: string; href: string; component?: Component<any>; data?: unknown };
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, preloadData, pushState, replaceState } from '$app/navigation';
	import { deserialize } from '$app/forms';
	import { page } from '$app/state';
	import { afterSave, focusTarget, getFormUrl, holdTitle, jobClick, listenForJobs, loadOrGo, pageFileFor, staysInDialog, submitKind } from './jobLink';
	import { tick } from 'svelte';

	/**
	 * Jobs open over the page (G15, G23). Mounted once by the layout. A click on
	 * a link `isJobLink` accepts loads that page's data with shallow routing
	 * and shows it in a native modal dialog, which gives Escape and keeps focus
	 * inside. Back, Close and the backdrop close it. A save that answers with a
	 * form result (a review, a refusal, a file read) shows in place; a save that
	 * goes on to another job page (the plan's words for the runner) loads it in
	 * the dialog; a save that returns to `from` or leaves the jobs closes it and
	 * refreshes the page under it. A page's own enhance runs first. Without
	 * script every job key is a plain link whose save returns through `safeBack`.
	 */
	let { open = null }: { open?: OpenJob | null } = $props();

	// The parentheses are escaped: unescaped, `(app)` is a glob group and matches no folder (D7).
	const pages = import.meta.glob('/src/routes/\\(app\\)/**/+page.svelte');
	let job = $state<OpenJob | null>(null);
	let refused = $state<string | null>(null);
	/** The job page's own form result, so a two-step page keeps its step (C1). */
	let jobForm = $state<unknown>(null);
	let dialog = $state<HTMLDialogElement>();
	const shown = $derived(job ?? open);

	/** Loads a job page into the dialog; false when it cannot show there. */
	async function load(href: string, title: string, first: boolean): Promise<boolean> {
		const url = new URL(href, location.origin);
		const file = pageFileFor(url.pathname, Object.keys(pages));
		const loaded = await preloadData(url.href);
		if (!file || loaded.type !== 'loaded' || loaded.status !== 200) return false;
		const mod = (await pages[file]()) as { default: Component<any> };
		(first ? pushState : replaceState)(url.href, { job: url.href });
		refused = null;
		jobForm = null;
		job = { title, href: url.href, component: mod.default, data: loaded.data };
		return true;
	}

	/** The page under the dialog, where a finished job lands when it names no other. */
	let under = '';
	/** The row the job opened from, so focus returns there after a save. */
	let rowId: string | null = null;

	/** Puts back the tab title of the page under the dialog (B11). */
	let restoreTitle: (() => void) | null = null;
	function putTitleBack() {
		restoreTitle?.();
		restoreTitle = null;
	}

	async function openJob(a: HTMLAnchorElement) {
		under = location.href;
		restoreTitle = holdTitle(document);
		rowId = a.closest('[id]')?.id ?? null;
		if (!(await load(a.href, (a.textContent ?? '').trim(), true))) return goto(new URL(a.href, location.origin).href);
		dialog?.showModal();
	}


	function onclick(e: MouseEvent) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		const a = (e.target as Element | null)?.closest?.('a');
		if (!a) return;
		// Inside an open job, any link to a job page loads in the dialog, marked or not (B7);
		// any other link is a normal navigation.
		const kind = jobClick(a, location.origin, !!job && !!dialog?.contains(a));
		if (kind === 'pass') return;
		e.preventDefault();
		// If it cannot load in the dialog, go there.
		const title = job?.title;
		if (kind === 'load' && title !== undefined) void loadOrGo(() => load(a.href, title, false), () => location.assign(a.href));
		else void openJob(a);
	}

	/** Closing by Close, Escape or the backdrop steps back past the shallow entry. */
	function closed() {
		if (!job) return;
		job = null;
		putTitleBack();
		refused = null;
		jobForm = null;
		if ((page.state as { job?: string }).job) history.back();
	}

	async function onsubmit(e: SubmitEvent) {
		const form = e.target as HTMLFormElement;
		// A page's own enhance has handled it (G23).
		const kind = submitKind(e, form.method, !!job);
		if (kind === 'skip' || !job) return;
		e.preventDefault();
		if (kind === 'get') {
			// A finder (GET) inside the job loads its answer in the dialog.
			const fields = [...new FormData(form, e.submitter as HTMLButtonElement | null).entries()];
			const to = getFormUrl(form.getAttribute('action') ? form.action : job.href, fields, location.origin);
			const title = job.title;
			// A finder whose answer is not a job page, or does not load, goes there as a normal page.
			if (!staysInDialog(to, location.origin)) return location.assign(to);
			await loadOrGo(() => load(to, title, false), () => location.assign(to));
			return;
		}
		const submitter = e.submitter as HTMLButtonElement | null;
		const action = submitter?.hasAttribute('formaction') ? submitter.formAction : form.action;
		const res = await fetch(action, {
			method: 'POST',
			body: new FormData(form, submitter),
			headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
		});
		const next = afterSave(deserialize(await res.text()) as never, job.href, under, location.origin);
		if (next.kind === 'error') {
			refused = 'That did not save. Try again.';
			return;
		}
		if (next.kind === 'form') {
			// The page shows its own result: a refusal, a review, the next step.
			refused = null;
			jobForm = next.data;
			return;
		}
		// A save that goes on to another job page stays in the dialog; if it cannot load, it leaves below.
		if (next.kind === 'load' && (await load(next.href, job.title, false))) return;
		// Leaving the job: replace its shallow entry with where the save went, and reload what is under it.
		job = null;
		jobForm = null;
		dialog?.close();
		// The tab title goes back to the page under the dialog; a different page sets its own as it loads.
		putTitleBack();
		// W7: back on the page it opened from, the page keeps its scroll; focus below brings the row into view.
		const same = new URL(next.href, location.origin).pathname === new URL(under, location.origin).pathname;
		await goto(next.href, { replaceState: true, invalidateAll: true, reset: !same });
		// Focus returns to the row the job opened from, else the page heading.
		await tick();
		const el = focusTarget(document, rowId);
		if (el) {
			if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
			el.focus();
		}
	}

	onMount(() => {
		const unlisten = listenForJobs(document, onclick);
		// Back closes the job: the shallow entry is gone from the page state.
		const back = () => {
			if (job && !(page.state as { job?: string }).job) {
				job = null;
				dialog?.close();
				putTitleBack();
			}
		};
		window.addEventListener('popstate', back);
		if (open) dialog?.showModal();
		return () => {
			unlisten();
			window.removeEventListener('popstate', back);
		};
	});
</script>

<dialog
	class="job"
	aria-labelledby="job-title"
	bind:this={dialog}
	onclose={closed}
	onclick={(e) => e.target === dialog && dialog?.close()}
	{onsubmit}
>
	{#if shown}
		<header class="job-head">
			<h2 id="job-title">{shown.title}</h2>
			<button type="button" class="key key-row" onclick={() => dialog?.close()}>Close</button>
		</header>
		<div class="job-body">
			{#if refused}<p class="attention" role="alert">{refused}</p>{/if}
			{#if shown.component}
				<shown.component data={shown.data} form={jobForm} />
			{:else}
				<p><a href={shown.href}>Open {shown.title}</a></p>
			{/if}
		</div>
	{/if}
</dialog>

<style>
	dialog.job {
		width: min(40rem, calc(100vw - 2 * var(--space-3)));
		max-height: calc(100vh - 2 * var(--space-4));
		padding: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
	}
	dialog.job::backdrop {
		background: var(--section-800);
		opacity: 0.5;
	}
	.job-head {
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
	.job-head h2 {
		flex: 1;
		margin: 0;
		font-size: var(--fs-h2);
	}
	.job-body {
		padding: var(--space-3);
	}
	.job-body :global(main.wrap) {
		padding: 0;
		max-width: none;
	}
	/* W13: the pop-up has Close and its title, so the page's own Back link and heading do not repeat inside it. */
	.job-body :global(main p:has(> a.back)),
	.job-body :global(main h1) {
		display: none;
	}
	@media (max-width: 40rem) {
		dialog.job {
			width: 100vw;
			max-width: 100vw;
			height: 100vh;
			max-height: 100vh;
			margin: 0;
			border-radius: 0;
		}
	}
</style>
