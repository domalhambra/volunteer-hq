<script lang="ts">
	import type { NeedItem } from '../schedule/needs';
	import Button from './Button.svelte';
	/** The row's menu: See details, and Set aside for today. `back` is where the post returns to. */
	let { item, back }: { item: NeedItem; back?: string } = $props();
</script>

<details class="menu">
	<summary class="key key-row" aria-label="More for this item">&hellip;</summary>
	<div>
		{#if item.details}
			<Button variant="row" href={item.details.href}>{item.details.label}</Button>
		{/if}
		<form method="POST" action="/schedule?/notnow">
			<input type="hidden" name="item" value={item.id} />
			{#if back}<input type="hidden" name="back" value={back} />{/if}
			<Button variant="row">Set aside for today</Button>
		</form>
	</div>
</details>
