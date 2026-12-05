<script lang="ts">
	import CopyButton from './CopyButton.svelte';
	// The text is selectable with one tap without JavaScript; the button copies it when JavaScript runs.
	let { label, text }: { label: string; text: string } = $props();
</script>

<div class="block">
	<div class="row">
		<strong>{label}</strong>
		<CopyButton {label} {text} />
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
