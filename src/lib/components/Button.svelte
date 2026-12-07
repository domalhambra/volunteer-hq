<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		variant: 'primary' | 'action' | 'row' | 'quiet';
		href?: string;
		target?: '_blank';
		type?: 'submit' | 'button';
		name?: string;
		value?: string;
		formaction?: string;
		/** The id of a form elsewhere on the page this key submits. */
		form?: string;
		/** A key that is not the form's main submit (a filter): skip the browser's required-field checks. */
		formnovalidate?: boolean;
		onclick?: () => void;
		/** A link that starts a job: it opens over the page with script (G23, `isJobLink`). */
		job?: boolean;
		/** "off" for a link whose load writes (a saved choice), so hovering never runs it. */
		preload?: 'off';
		children: Snippet;
	};

	let { variant, href, target, type = 'submit', name, value, formaction, form, formnovalidate, onclick, job = false, preload, children }: Props = $props();
</script>

{#if href}
	<a class="key key-{variant}" {href} {target} rel={target ? 'noopener' : undefined} data-job={job ? '' : undefined} data-sveltekit-preload-data={preload}>{@render children()}</a>
{:else}
	<button {type} class="key key-{variant}" {name} {value} {formaction} {form} {formnovalidate} {onclick}>{@render children()}</button>
{/if}
