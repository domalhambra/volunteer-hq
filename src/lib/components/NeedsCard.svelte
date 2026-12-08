<script lang="ts">
	import { hrefShown } from '../pages';
	import type { NeedItem } from '../schedule/needs';
	import Button from './Button.svelte';
	import NeedMenu from './NeedMenu.svelte';
	import { jobAction } from './jobLink';
	/** `from`: the screen a job opened here returns to (G23). */
	let { items, from, hidden }: { items: NeedItem[]; from?: string; hidden?: readonly string[] | null } = $props();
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
					{#if hrefShown(action.href, hidden)}
						{@const j = from ? jobAction(action.href, from) : { href: action.href, job: false }}
						<Button variant="action" href={j.href} job={j.job}>{action.label}</Button>
					{/if}
				{:else}
					<form method="POST" action={action.post}>
						{#each Object.entries(action.fields) as [name, value] (name)}
							<input type="hidden" {name} {value} />
						{/each}
						<Button variant="action">{action.label}</Button>
					</form>
				{/if}
			{/each}
			<NeedMenu item={first} {hidden} />
		</div>
	</section>
{/if}
