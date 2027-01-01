<script lang="ts">
	import type { PageProps } from './$types';
	import VolunteerPicker from '../../../../lib/next/as/VolunteerPicker.svelte';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>See As a Volunteer · Volunteer HQ</title>
</svelte:head>

<main class="wrap as-page">
	<div class="as-top">
		<a class="key next-key back-btn" href={data.picker.backHref}>Back to Volunteer HQ</a>
		<h1>See As a Volunteer</h1>
		<p class="quiet as-lead">
			Pick a volunteer, or Someone New, to see the Volunteer Scheduling Page or sign-up page in a look-only frame. Nothing pressed in the preview is saved.
		</p>
	</div>

	<VolunteerPicker items={data.picker.items} initialQuery={data.picker.query} />
</main>

<style>
	.as-page {
		display: grid;
		gap: var(--space-4);
		padding-top: var(--space-4);
		padding-bottom: var(--space-6);
	}
	.as-top {
		display: grid;
		gap: var(--space-2);
		justify-items: start;
	}
	.as-top h1 {
		font-size: var(--fs-title);
		line-height: var(--lh-tight);
		color: var(--text);
	}
	.back-btn {
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
	}
	.as-lead {
		max-width: 60ch;
	}
</style>
