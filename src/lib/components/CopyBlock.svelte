<script lang="ts">
	import Button from './Button.svelte';
	// The text is selectable with one tap without JavaScript; the button copies it when JavaScript runs.
	let { label, text }: { label: string; text: string } = $props();
	let copied = $state(false);
	async function copy() {
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			copied = false;
		}
	}
</script>

<div class="block">
	<div class="row">
		<strong>{label}</strong>
		<Button variant="row" type="button" onclick={copy}>{copied ? 'Copied' : `Copy the ${label.toLowerCase()}`}</Button>
	</div>
	<pre class="window copy">{text}</pre>
</div>

<style>
	.block {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
</style>
