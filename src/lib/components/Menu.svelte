<script lang="ts">
	import type { Snippet } from 'svelte';
	let { label, children }: { label: string; children: Snippet } = $props();
</script>

<details class="menu">
	<summary class="key key-row">{label}</summary>
	<div>{@render children()}</div>
</details>
