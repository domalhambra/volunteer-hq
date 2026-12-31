<script lang="ts">
	import type { PageProps } from './$types';
	import RoleBand from '../../../../../lib/next/as/RoleBand.svelte';
	import PublicFrame from '../../../../../lib/next/as/PublicFrame.svelte';
	import VolunteerPage from '../../../../(public)/v/[token]/+page.svelte';
	import JoinPage from '../../../../(public)/join/[slug]/+page.svelte';
	import JoinNewPage from '../../../../(public)/join/[slug]/new/+page.svelte';

	let { data, form }: PageProps = $props();

	const p = $derived(data.preview);
	const notice = $derived(
		form && 'previewNotice' in form && typeof form.previewNotice === 'string'
			? form.previewNotice
			: null
	);
</script>

<svelte:head>
	<title>See As {p.whoName} · Volunteer HQ</title>
</svelte:head>

<RoleBand bandText={p.bandText} backHref={p.backHref} picker={p.picker} {notice} />

{#if p.kind === 'join' || p.kind === 'join-new'}
	{#if p.moved}
		<div class="as-switch-bar">
			<div class="wrap as-switch-inner">
				<span class="as-switch-label quiet">Sign-up view:</span>
				<a
					class="key next-key as-switch-btn"
					href="/next/as/new?page=form"
					aria-current={p.view === 'form' ? 'page' : undefined}>Sign-Up Form</a
				>
				<a
					class="key next-key as-switch-btn"
					href="/next/as/new?page=link"
					aria-current={p.view === 'link' ? 'page' : undefined}>Sign-Up Link</a
				>
			</div>
		</div>
	{:else if p.mode === 'mirror'}
		<div class="as-switch-bar">
			<div class="wrap as-switch-inner">
				<p class="as-switch-label quiet">
					Sign-up links are turned off while the group only reads the spreadsheet. Showing how the sign-up page looks once writing is on.
				</p>
			</div>
		</div>
	{/if}
{/if}

<PublicFrame contact={p.contact}>
	{#if p.kind === 'volunteer'}
		<VolunteerPage data={p.pageData as never} form={form as never} params={{ token: '' } as never} />
	{:else if p.kind === 'join'}
		<JoinPage data={p.pageData as never} form={form as never} params={{ slug: '' } as never} />
	{:else}
		<JoinNewPage data={p.pageData as never} form={form as never} params={{ slug: '' } as never} />
	{/if}
</PublicFrame>

<style>
	.as-switch-bar {
		background: var(--surface);
		border-bottom: 1px solid var(--next-row);
		padding-block: var(--space-2);
	}
	.as-switch-inner {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.as-switch-label {
		font-size: var(--fs-label);
	}
	.as-switch-btn {
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
	}
	.as-switch-btn[aria-current='page'] {
		background: var(--next-action);
		color: var(--next-on-action);
		border-color: var(--next-action);
	}
</style>
