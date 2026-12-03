<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.orgName} | Volunteer HQ</title>
</svelte:head>

<main>
	<h1>{data.orgName}</h1>
	<p>You are signed in as {data.role === 'organizer' ? 'an organizer' : 'a viewer'}.</p>
	<form method="POST" action="/sign-out">
		<button class="primary" type="submit">Sign out</button>
	</form>
</main>

<style>
	main {
		max-width: 36rem;
		margin: 0 auto;
		padding: 3rem 1.5rem;
	}

	p {
		color: #4a4f5a;
	}

	.primary {
		padding: 0.75rem 1.5rem;
		border: 0;
		border-radius: 0.5rem;
		background: #1d4ed8;
		color: #fff;
		font: inherit;
		font-weight: 700;
		cursor: pointer;
	}
</style>
