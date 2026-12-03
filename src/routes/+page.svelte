<svelte:head>
	<title>Volunteer HQ</title>
</svelte:head>

<main>
	<h1>Volunteer HQ</h1>
	<p>See who is coming, and what needs you next.</p>
	<a class="primary" href="/sign-in">Sign in with Google</a>
</main>

<style>
	:global(body) {
		margin: 0;
		background: #f4f5f7;
		color: #16181d;
		font-family: 'Atkinson Hyperlegible', system-ui, sans-serif;
		font-size: 1.125rem;
		line-height: 1.5;
	}

	main {
		max-width: 36rem;
		margin: 0 auto;
		padding: 3rem 1.5rem;
	}

	p {
		color: #4a4f5a;
	}

	.primary {
		display: inline-block;
		padding: 0.75rem 1.5rem;
		border-radius: 0.5rem;
		background: #1d4ed8;
		color: #fff;
		font-weight: 700;
		text-decoration: none;
	}
</style>
