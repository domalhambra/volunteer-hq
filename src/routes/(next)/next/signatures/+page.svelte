<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import type { PageProps } from './$types';
	import type { BarPieceKey } from '../../../../lib/next/signatures/types';
	import AddPerson from '../../../../lib/next/AddPerson.svelte';
	import { moves } from '../../../../lib/next/motion';
	import SignaturesBar from '../../../../lib/next/signatures/SignaturesBar.svelte';
	import PieceBehind from '../../../../lib/next/signatures/PieceBehind.svelte';
	import SheetLanes from '../../../../lib/next/signatures/SheetLanes.svelte';
	import CheckerResults from '../../../../lib/next/signatures/CheckerResults.svelte';
	import ShiftRecords from '../../../../lib/next/signatures/ShiftRecords.svelte';
	import RunnersSection from '../../../../lib/next/signatures/RunnersSection.svelte';

	let { data }: PageProps = $props();

	const sigs = $derived(data.signatures);
	const choices = $derived(data.choices);

	let openPiece = $state<BarPieceKey | null>(untrack(() => data.signatures.initial.piece));

	// Sync when URL-driven initial piece changes (e.g. navigation or back button).
	$effect(() => {
		const fromUrl = data.signatures.initial.piece;
		if (fromUrl) openPiece = fromUrl;
	});

	const activePiece = $derived(
		openPiece ? (sigs.pieces.find((p) => p.key === openPiece && p.n > 0) ?? null) : null
	);
	const activeBehind = $derived(
		activePiece && (activePiece.key === 'missing' || activePiece.key === 'toCount' || activePiece.key === 'toPickUp')
			? sigs.behind[activePiece.key]
			: null
	);

	async function selectPiece(key: BarPieceKey | null) {
		const prev = openPiece;
		openPiece = key;
		if (key) {
			await tick();
			const box = document.getElementById('sigs-behind');
			if (box) {
				box.scrollIntoView({ block: 'nearest', behavior: moves() ? 'smooth' : 'auto' });
			}
		} else if (prev) {
			await tick();
			const btn = document.querySelector<HTMLElement>(
				`[data-bar-id="sigs-where"] .bar-label-btn[data-bar-piece="${CSS.escape(prev)}"]`
			);
			btn?.focus({ preventScroll: true });
		}
	}

	function onKeyDown(e: KeyboardEvent) {
		if (e.key === 'Escape' && openPiece) {
			// If an inner details card is open inside #sigs-behind, let the user close that first.
			const innerOpen = document.querySelector('#sigs-behind details[open]');
			if (innerOpen) return;
			e.preventDefault();
			selectPiece(null);
		}
	}

	onMount(() => {
		const list = sigs.initial.list;
		if (!list) return;
		const targetId = list === 'verified' ? 'sigs-checks' : 'sigs-records';
		const sec = document.getElementById(targetId);
		if (!sec) return;
		sec.scrollIntoView({ block: 'start', behavior: moves() ? 'smooth' : 'auto' });
		const heading = sec.querySelector<HTMLElement>('h2');
		heading?.focus({ preventScroll: true });
	});
</script>

<svelte:window onkeydown={onKeyDown} />

<svelte:head>
	<title>Signatures | Volunteer HQ</title>
</svelte:head>

<main class="wrap sigs-page">
	<div class="sigs-top-actions">
		<AddPerson />
	</div>

	<SignaturesBar
		pieces={sigs.pieces}
		totals={sigs.totals}
		unchecked={sigs.checker.unchecked}
		canChange={sigs.canChange}
		{choices}
		extraWords={sigs.extraWords}
		reportedToCountedWhy={sigs.reportedToCountedWhy}
		countedToVerifiedWhy={sigs.countedToVerifiedWhy}
		openPiece={activePiece?.key ?? null}
		onSelectPiece={selectPiece}
	/>

	{#if activePiece}
		<PieceBehind
			piece={activePiece}
			behind={activeBehind}
			checker={sigs.checker}
			canChange={sigs.canChange}
			{choices}
			onClose={() => selectPiece(null)}
		/>
	{/if}

	<SheetLanes
		doNext={sigs.doNext}
		pickUp={sigs.pickUp}
		pickUpNoReportCount={sigs.pickUpNoReportCount}
		collectingNext={sigs.collectingNext}
		canChange={sigs.canChange}
		{choices}
	/>

	<CheckerResults
		checker={sigs.checker}
		canChange={sigs.canChange}
		{choices}
		highlightVerified={sigs.initial.list === 'verified'}
	/>

	<ShiftRecords
		records={sigs.records}
		initialFilter={sigs.initial.filter}
		initialWard={sigs.initial.ward}
		initialQuery={sigs.initial.q}
		askedColumn={sigs.initial.list === 'reported' || sigs.initial.list === 'counted' ? sigs.initial.list : null}
	/>

	<RunnersSection runners={sigs.runners} />
</main>

<style>
	.sigs-page {
		font-variant-numeric: tabular-nums;
	}
	.sigs-top-actions {
		display: flex;
		justify-content: flex-end;
		padding-top: var(--space-2);
		padding-bottom: var(--space-2);
	}
</style>
