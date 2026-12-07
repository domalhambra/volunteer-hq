<script lang="ts">
	import Button from './Button.svelte';
	import type { Done } from '../server/app/outbox';
	/** The foot of every Messages view (spec 5.3): Sent today, then Not sending when it holds something. */
	let { sent, notSending, back }: { sent: Done[]; notSending: Done[]; back: string } = $props();
</script>

<section class="fold-foot" aria-label="Sent today">
	<details>
		<summary>Sent today</summary>
		{#if sent.length}
			<ul class="done-list">
				{#each sent as s (s.about)}
					<li>
						<span>{s.label}, {s.at}</span>
						{#if s.mine}
							<form method="POST" action="/messages?/undosent">
								<input type="hidden" name="about" value={s.about} />
								<input type="hidden" name="back" value={back} />
								<Button variant="row">Undo</Button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="quiet">Nothing marked sent yet today.</p>
		{/if}
	</details>
</section>
{#if notSending.length}
	<section class="fold-foot" aria-label="Not sending">
		<details>
			<summary>Not sending · {notSending.length}</summary>
			<p class="quiet explain">Emails you chose not to send in the last 7 days. Bring one back and it goes back in its step.</p>
			<ul class="done-list">
				{#each notSending as s (s.about)}
					<li>
						<span>{s.label}, {s.at}</span>
						<form method="POST" action="/messages?/bringback">
							<input type="hidden" name="about" value={s.about} />
							<input type="hidden" name="back" value={back} />
							<Button variant="row">Bring it back</Button>
						</form>
					</li>
				{/each}
			</ul>
		</details>
	</section>
{/if}

<style>
	.fold-foot {
		margin-top: calc(var(--gap-group) - var(--gap-row));
	}
	.fold-foot details > p {
		margin-top: var(--space-2);
	}
	.explain {
		font-size: var(--fs-label);
	}
	.done-list {
		margin-top: var(--space-2);
	}
	.done-list li {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		align-items: center;
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--rule);
	}
	.done-list li span {
		flex: 1 1 16rem;
	}
</style>
