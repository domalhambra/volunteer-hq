<script lang="ts">
	import type { NeedItem } from '../schedule/needs';
	import Button from './Button.svelte';
	import NeedMenu from './NeedMenu.svelte';
	import { jobAction } from './jobLink';
	/** `from`: the screen a job opened here returns to (G23). */
	let { items, from }: { items: NeedItem[]; from?: string } = $props();
	const first = $derived(items[0]);
</script>

{#if first}
	<section class="needs" aria-label="Needs you">
		<p class="count">
			{items.length === 1 ? 'One thing needs you' : `One thing needs you (1 of ${items.length})`}
		</p>
		<p class="what">{first.words}</p>
		<div class="row">
			{#each first.actions as action (action.label)}
				{#if 'href' in action}
					{@const j = from ? jobAction(action.href, from) : { href: action.href, job: false }}
					<Button variant="action" href={j.href} job={j.job}>{action.label}</Button>
				{:else}
					<form method="POST" action={action.post}>
						{#each Object.entries(action.fields) as [name, value] (name)}
							<input type="hidden" {name} {value} />
						{/each}
						<Button variant="action">{action.label}</Button>
					</form>
				{/if}
			{/each}
			<NeedMenu item={first} />
		</div>
	</section>
{/if}
