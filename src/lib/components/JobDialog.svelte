<script lang="ts" module>
	import type { Component } from 'svelte';

	/** The job open over the page: its title (the key's own words), its address, and its page once loaded. */
	export type OpenJob = { title: string; href: string; component?: Component<any>; data?: unknown };
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, invalidateAll, preloadData, pushState } from '$app/navigation';
	import { deserialize } from '$app/forms';
	import { page } from '$app/state';
	import { isJobLink, pageFileFor } from './jobLink';

	/**
	 * Jobs open over the page (G15, G23). Mounted once by the layout. A click on
	 * a link `isJobLink` accepts loads that page's data with shallow routing
	 * and shows it in a native modal dialog, which gives Escape and keeps focus
	 * inside. Back, Close and the backdrop close it. A save inside closes it and
	 * refreshes the page under it; a refusal shows inside. Without script every
	 * job key is a plain link whose save returns through `safeBack`.
	 */
	let { open = null }: { open?: OpenJob | null } = $props();

	const pages = import.meta.glob('/src/routes/(app)/**/+page.svelte');
	let job = $state<OpenJob | null>(null);
	let refused = $state<string | null>(null);
	let dialog = $state<HTMLDialogElement>();
	const shown = $derived(job ?? open);

	async function openJob(a: HTMLAnchorElement) {
		const url = new URL(a.href, location.origin);
		const file = pageFileFor(url.pathname, Object.keys(pages));
		const loaded = await preloadData(url.href);
		if (!file || loaded.type !== 'loaded' || loaded.status !== 200) return goto(url.href);
		const mod = (await pages[file]()) as { default: Component<any> };
		const title = (a.textContent ?? '').trim();
		pushState(url.href, { job: url.href });
		refused = null;
		job = { title, href: url.href, component: mod.default, data: loaded.data };
		dialog?.showModal();
	}

	function onclick(e: MouseEvent) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		const a = (e.target as Element | null)?.closest?.('a');
		if (!a || !isJobLink(a, location.origin)) return;
		if (job) return; // a link inside an open job is that page's own link
		e.preventDefault();
		void openJob(a);
	}

	/** Closing by Close, Escape or the backdrop steps back past the shallow entry. */
	function closed() {
		if (!job) return;
		job = null;
		refused = null;
		if ((page.state as { job?: string }).job) history.back();
	}

	async function onsubmit(e: SubmitEvent) {
		const form = e.target as HTMLFormElement;
		if (form.method.toLowerCase() !== 'post') return;
		e.preventDefault();
		const submitter = e.submitter as HTMLButtonElement | null;
		const action = submitter?.hasAttribute('formaction') ? submitter.formAction : form.action;
		const res = await fetch(action, {
			method: 'POST',
			body: new FormData(form, submitter),
			headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
		});
		const result = deserialize(await res.text());
		if (result.type === 'failure') {
			const data = result.data as { error?: string } | undefined;
			refused = data?.error ?? 'That did not save. Check the form and try again.';
			return;
		}
		if (result.type === 'error') {
			refused = 'That did not save. Try again.';
			return;
		}
		dialog?.close();
		await invalidateAll();
	}

	onMount(() => {
		document.addEventListener('click', onclick);
		// Back closes the job: the shallow entry is gone from the page state.
		const back = () => {
			if (job && !(page.state as { job?: string }).job) {
				job = null;
				dialog?.close();
			}
		};
		window.addEventListener('popstate', back);
		if (open) dialog?.showModal();
		return () => {
			document.removeEventListener('click', onclick);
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
				<shown.component data={shown.data} form={null} />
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
