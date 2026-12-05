<script lang="ts">
	import Button from './Button.svelte';
	// Copies the text when JavaScript runs. Without JavaScript the full message sits in the fold, ready to select.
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

<Button variant="row" type="button" onclick={copy}>{copied ? 'Copied' : `Copy the ${label.toLowerCase()}`}</Button>
