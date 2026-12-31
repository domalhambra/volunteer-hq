<script lang="ts">
	/**
	 * A number that keeps its tabular width and rolls only the digits that
	 * changed: up when it grew, down when it shrank. Renders plain text on the
	 * server and without JavaScript, and only fades when reduced motion is on.
	 */
	import { formatFigure, pairDigits, rollDirection, type DigitCell } from './figure';
	import { moves } from './spring';

	let {
		value,
		format = formatFigure,
		prefix = '',
		suffix = ''
	}: {
		value: number;
		format?: (n: number) => string;
		prefix?: string;
		suffix?: string;
	} = $props();

	let lastValue: number | null = null;
	let lastText: string | null = null;
	let rolling = $state<{
		id: number;
		dir: 'up' | 'down' | 'fade';
		text: string;
		cells: DigitCell[];
	} | null>(null);
	let seq = 0;
	let settleTimer: ReturnType<typeof setTimeout> | undefined;

	const text = $derived(format(value));

	$effect(() => {
		const nextVal = value;
		const nextText = format(nextVal);
		if (lastValue !== null && lastText !== null && lastText !== nextText) {
			const dir = rollDirection(lastValue, nextVal);
			if (dir) {
				clearTimeout(settleTimer);
				seq += 1;
				const id = seq;
				rolling = {
					id,
					dir: moves() ? dir : 'fade',
					text: nextText,
					cells: pairDigits(lastText, nextText)
				};
				settleTimer = setTimeout(() => {
					if (rolling?.id === id) rolling = null;
				}, 540);
			}
		}
		lastValue = nextVal;
		lastText = nextText;
		return () => clearTimeout(settleTimer);
	});
</script>

{#if rolling && rolling.text === text}
	{#key rolling.id}
		<span
			class="fig"
			class:is-rolling={rolling.dir !== 'fade'}
			class:is-up={rolling.dir === 'up'}
			class:is-down={rolling.dir === 'down'}
			class:is-fading={rolling.dir === 'fade'}
		>
			<span class="sr">{prefix}{text}{suffix}</span>
			<span class="fig-cells" aria-hidden="true">
				{#if prefix}<span>{prefix}</span>{/if}
				{#each rolling.cells as cell, i (i)}
					<span class="fig-cell">
						{#if cell.changed && rolling.dir !== 'fade'}
							{#if cell.prev !== null}<span class="fig-out">{cell.prev}</span>{/if}
							<span class="fig-in">{cell.char}</span>
						{:else}
							<span>{cell.char}</span>
						{/if}
					</span>
				{/each}
				{#if suffix}<span>{suffix}</span>{/if}
			</span>
		</span>
	{/key}
{:else}
	<span class="fig">{prefix}{text}{suffix}</span>
{/if}
