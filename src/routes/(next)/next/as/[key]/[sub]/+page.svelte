<script lang="ts">
	import type { PageProps } from './$types';
	import RoleBand from '../../../../../../lib/next/as/RoleBand.svelte';
	import PublicFrame from '../../../../../../lib/next/as/PublicFrame.svelte';
	import CantPage from '../../../../../(public)/v/[token]/cant/+page.svelte';
	import SheetsPage from '../../../../../(public)/v/[token]/sheets/+page.svelte';
	import SuggestPage from '../../../../../(public)/v/[token]/suggest/+page.svelte';
	import RequestPage from '../../../../../(public)/v/[token]/request/+page.svelte';
	import ReportPage from '../../../../../(public)/v/[token]/report/+page.svelte';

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

<PublicFrame contact={p.contact}>
	{#if p.sub === 'cant'}
		<CantPage data={p.pageData as never} form={form as never} params={{ token: '' } as never} />
	{:else if p.sub === 'sheets'}
		<SheetsPage data={p.pageData as never} form={form as never} params={{ token: '' } as never} />
	{:else if p.sub === 'suggest'}
		<SuggestPage data={p.pageData as never} form={form as never} params={{ token: '' } as never} />
	{:else if p.sub === 'request'}
		<RequestPage data={p.pageData as never} form={form as never} params={{ token: '' } as never} />
	{:else}
		<ReportPage data={p.pageData as never} form={form as never} params={{ token: '' } as never} />
	{/if}
</PublicFrame>
