<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		variant: 'primary' | 'action' | 'row' | 'quiet';
		href?: string;
		type?: 'submit' | 'button';
		name?: string;
		value?: string;
		formaction?: string;
		children: Snippet;
	};

	let { variant, href, type = 'submit', name, value, formaction, children }: Props = $props();
</script>

{#if href}
	<a class="key key-{variant}" {href}>{@render children()}</a>
{:else}
	<button {type} class="key key-{variant}" {name} {value} {formaction}>{@render children()}</button>
{/if}
