<script lang="ts">
	// Stands in for CopyButton in a server render, so a test can read what the key would copy.
	let { label, text }: { label: string; text: string; variant?: string } = $props();
</script>

<span data-copy={label} data-text={text}></span>
