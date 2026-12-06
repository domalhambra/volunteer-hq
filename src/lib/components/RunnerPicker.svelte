<script lang="ts" module>
	import type { RunnerChoice, TownMap } from '../schedule/planWords';
	/** A runner as a picker shows it: the plan form's choice, with its part of town in words. */
	export type PickerRunner = RunnerChoice & { area: string };
</script>

<script lang="ts">
	import { loadWords } from '../schedule/planWords';

	/**
	 * Who goes? (G5, thread f82a5a6b, M12): the runners nearest the volunteer
	 * first, each with their part of town, sheets in hand and runs this week, and
	 * the small map of the four parts. Shared by the plan form and Choose who
	 * picks up, so the two never differ. `name` and `value` are the radio's;
	 * `checked` is the key chosen to start with; `need` is the run's sheets, so a
	 * runner short for it says so (G12).
	 */
	let {
		runners,
		map,
		first,
		name,
		value = (key: string) => key,
		checked = null,
		need = null
	}: {
		runners: PickerRunner[];
		map: TownMap;
		first: string;
		name: string;
		value?: (key: string) => string;
		checked?: string | null;
		need?: number | null;
	} = $props();
</script>

{#if runners.length}
	<p class="quiet runner-note">People marked "Can deliver and pick up petition sheets" on their page. Nearest to {first} first.</p>
	<!-- G5: the four parts of town, the volunteer's part shaded, each runner a dot. -->
	<div class="town" role="img" aria-label={map.label}>
		{#each map.parts as p (p.part)}
			<div class="part" class:here={p.here}>
				<span class="part-name">{p.part}</span>
				{#if p.here}<span class="pin">{first}</span>{/if}
				{#each p.letters as l, i (i)}<span class="dot" title={l.name}>{l.letter}</span>{/each}
			</div>
		{/each}
	</div>
	{#each runners as r (r.key)}
		<label class="runner" class:near={r.near === 'same'}>
			<input type="radio" {name} value={value(r.key)} checked={r.key === checked} />
			<span class="runner-name">{r.name}{#if r.recommendedBy}<span class="recommended"> recommended by {r.recommendedBy}</span>{/if}</span>
			<span class="area" class:near={r.near === 'same'}>{r.area}</span>
			<span class="load">{loadWords(r, need)}</span>
		</label>
	{/each}
{:else}
	<p class="quiet runner-note">Nobody is marked "Can deliver and pick up petition sheets" yet. Mark people on their page, or write a name below.</p>
{/if}

<style>
	.runner-note,
	.town,
	.runner {
		flex-basis: 100%;
	}
	/* G5: the four parts of town, north on top. */
	.town {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-1);
		width: min(16rem, 100%);
		padding: var(--space-1);
		background: var(--paper-edge);
		border-radius: var(--radius);
	}
	.part {
		display: flex;
		flex-wrap: wrap;
		align-content: flex-end;
		gap: var(--space-1);
		min-height: 3.4rem;
		padding: var(--space-1) var(--space-2);
		background: var(--surface);
	}
	.part.here {
		background: var(--azurite-wash);
	}
	.part-name {
		flex-basis: 100%;
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--text-muted);
	}
	.pin {
		font-size: var(--fs-label);
		font-weight: 700;
		color: var(--link);
	}
	.pin::before {
		content: '\25C6';
		margin-right: var(--space-1);
	}
	.dot {
		display: inline-grid;
		place-items: center;
		width: 1.5em;
		height: 1.5em;
		border-radius: 50%;
		background: var(--paper);
		border: 1px solid var(--text-muted);
		font-size: var(--fs-label);
		font-weight: 700;
	}
	/* One runner: name, part of town, load; the nearest part gets an azurite edge. */
	.runner {
		display: grid;
		grid-template-columns: auto 1fr;
		column-gap: var(--space-2);
		align-items: center;
		min-height: var(--control-min);
		padding: var(--space-2);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		font-weight: 400;
	}
	.runner input {
		grid-row: 1 / span 3;
		width: 20px;
		height: 20px;
		margin: 0;
	}
	.runner.near {
		border-left: 4px solid var(--accent-fill);
	}
	.runner-name {
		font-weight: 700;
	}
	.recommended {
		font-weight: 400;
		color: var(--link);
	}
	.area {
		justify-self: start;
		padding: 0 var(--space-2);
		border: 1px solid var(--paper-edge);
		border-radius: var(--radius);
		background: var(--surface);
		font-size: var(--fs-label);
		font-weight: 700;
	}
	.area.near {
		background: var(--azurite-wash);
		border-color: transparent;
		color: var(--link);
	}
	.load {
		color: var(--text-muted);
	}
</style>
