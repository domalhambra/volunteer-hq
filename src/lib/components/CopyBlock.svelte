<script lang="ts">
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
		<button type="button" class="ghost" onclick={copy}>{copied ? 'Copied' : `Copy the ${label.toLowerCase()}`}</button>
	</div>
	<pre class="copy">{text}</pre>
</div>

<style>
	.block {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}
</style>
