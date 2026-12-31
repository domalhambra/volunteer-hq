<script lang="ts">
	import type { PageProps } from './$types';
	import Later from '../../../../../lib/next/Later.svelte';
	import ProfileAbout from '../../../../../lib/next/people/ProfileAbout.svelte';
	import ProfileWork from '../../../../../lib/next/people/ProfileWork.svelte';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.profile.who.name} · Volunteer HQ</title>
</svelte:head>

<main class="wrap profile-main">
	<div class="back-row">
		<a class="key next-key" href="/next/people">Back to People</a>
	</div>

	<header class="name-row">
		<h1>{data.profile.who.name}</h1>
		<div class="name-actions">
			<Later label={data.profile.star ? '★ Priority Volunteer' : 'Make a Priority'} />
			<Later label={data.profile.runner ? '✓ Runner' : 'Make a Runner'} />
		</div>
	</header>

	<div class="profile-grid">
		<div class="profile-about">
			<ProfileAbout profile={data.profile} />
		</div>
		<div class="profile-work">
			<ProfileWork profile={data.profile} />
		</div>
	</div>
</main>

<style>
	.profile-main {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding-top: var(--space-3);
		padding-bottom: var(--space-6);
	}
	.back-row {
		display: flex;
		align-items: center;
	}
	.name-row {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-2) var(--space-4);
	}
	.name-row h1 {
		font-size: var(--fs-title);
		line-height: var(--lh-tight);
		color: var(--text-strong);
	}
	.name-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-2);
	}
	.profile-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-6);
		align-items: start;
	}
	.profile-about,
	.profile-work {
		min-width: 0;
	}

	@media (min-width: 1000px) {
		.profile-grid {
			grid-template-columns: minmax(0, 3fr) minmax(0, 7fr);
		}
	}
</style>
