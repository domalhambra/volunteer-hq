<script lang="ts">
	/**
	 * A button that would save. The trial saves nothing, so pressing says so, right where it was pressed.
	 * It works without JavaScript: it is a `<details>`.
	 */
	import { settle } from './settle';
	let { label, finishes = false, primary = false }: { label: string; finishes?: boolean; primary?: boolean } = $props();
</script>

<details class="later" use:settle>
	<summary class="key {primary ? 'next-primary' : 'next-key'}">{#if finishes}<span class="box" aria-hidden="true"></span>{/if}{label}</summary>
	<p class="said">This trial doesn’t save anything yet.</p>
</details>

<style>
	.later { display: inline-block; }
	summary { list-style: none; width: max-content; max-width: 100%; }
	summary::-webkit-details-marker { display: none; }
	.box { width: 16px; height: 16px; border: 2px solid currentColor; border-radius: 3px; flex: none; }
	.said { padding-top: var(--space-2); font-size: var(--fs-label); color: var(--text-muted); }
</style>
