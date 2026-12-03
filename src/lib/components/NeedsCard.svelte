<script lang="ts">
	import type { NeedItem } from '../schedule/needs';
	let { items }: { items: NeedItem[] } = $props();
	const first = $derived(items[0]);
</script>

{#if first}
	<section class="needs" aria-label="Needs you">
		<p class="count">
			{items.length === 1 ? 'One thing needs you' : `One thing needs you (1 of ${items.length})`}
		</p>
		<p class="what">{first.words}</p>
		<div class="row">
			{#each first.actions as action, i (action.label)}
				{#if 'href' in action}
					<a class={i === 0 ? 'dark' : 'amberline'} href={action.href}>{action.label}</a>
				{:else}
					<form method="POST" action={action.post}>
						{#each Object.entries(action.fields) as [name, value] (name)}
							<input type="hidden" {name} {value} />
						{/each}
						<button class={i === 0 ? 'dark' : 'amberline'} type="submit">{action.label}</button>
					</form>
				{/if}
			{/each}
			<form method="POST" action="/schedule?/notnow">
				<input type="hidden" name="item" value={first.id} />
				<button class="amberline" type="submit">Not now</button>
			</form>
		</div>
	</section>
{/if}
