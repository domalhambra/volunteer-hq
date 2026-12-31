<script lang="ts">
	import type { PageProps } from './$types';
	import AddPerson from '../../../../../lib/next/AddPerson.svelte';
	import SaveForm from '../../../../../lib/next/SaveForm.svelte';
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
		<AddPerson />
	</div>

	<header class="name-row">
		<h1>{data.profile.who.name}</h1>
		<div class="name-actions">
			<div class="name-toggle" class:is-star={data.profile.star}>
				<SaveForm
					save="star"
					quick
					fields={{ person: data.profile.who.key, on: data.profile.star ? '0' : '1' }}
					label={data.profile.star ? '★ Priority Volunteer' : '☆ Make a Priority'}
				/>
			</div>
			<div class="name-toggle" class:is-runner={data.profile.runner}>
				<SaveForm
					save="runner"
					quick
					fields={{ person: data.profile.who.key, on: data.profile.runner ? '0' : '1' }}
					label={data.profile.runner ? '✓ Runner' : 'Make a Runner'}
				/>
			</div>
			<a
				class="key next-key see-as-profile"
				href={`/next/as/${encodeURIComponent(data.profile.who.key)}?from=${encodeURIComponent(`/next/people/${encodeURIComponent(data.profile.who.key)}`)}`}
			>See As {data.profile.who.name}</a>
		</div>
	</header>

	<div class="profile-grid">
		<div class="profile-about">
			<ProfileAbout profile={data.profile} edit={data.edit ?? null} />
		</div>
		<div class="profile-work">
			<ProfileWork profile={data.profile} edit={data.edit ?? null} today={data.choices?.today ?? ''} />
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
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--space-3);
	}
	.name-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.name-row h1 {
		font-size: var(--fs-title);
		line-height: var(--lh-tight);
		color: var(--text-strong);
		margin-inline-end: var(--space-2);
	}
	.name-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.name-toggle :global(.key) {
		min-height: var(--control-min);
		font-size: var(--fs-label);
	}
	.name-toggle.is-star :global(.key) {
		background: var(--next-gold);
		color: var(--next-on-gold);
		border-color: var(--border-strong);
	}
	.name-toggle.is-runner :global(.key) {
		background: var(--next-sand);
		color: var(--next-on-sand);
		border-color: var(--border-strong);
	}
	.see-as-profile {
		min-height: var(--control-min);
		font-size: var(--fs-label);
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
			grid-template-columns: minmax(19rem, 23rem) minmax(0, 1fr);
		}
		.profile-about {
			position: sticky;
			top: var(--space-4);
		}
	}
</style>
