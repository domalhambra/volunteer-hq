<script lang="ts">
	import Button from '../lib/components/Button.svelte';
</script>

<svelte:head>
	<title>Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<h1>Volunteer HQ</h1>
	<p>See who is coming, and what needs you next.</p>
	<p><Button variant="primary" href="/sign-in">Sign in with Google</Button></p>
	<p class="quiet"><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>
</main>
