<script lang="ts">
	import { page } from '$app/state';
	import type { Choices, Saved } from '../saves';
	import type { Task } from '../types';
	import type { ShiftVolunteersData } from './booking';
	import BlankReceivedForm from './BlankReceivedForm.svelte';
	import CheckResultForm from './CheckResultForm.svelte';
	import CompletedReceivedForm from './CompletedReceivedForm.svelte';
	import ContactForm from './ContactForm.svelte';
	import CountForm from './CountForm.svelte';
	import FillShiftForm from './FillShiftForm.svelte';
	import PlanBlankForm from './PlanBlankForm.svelte';
	import PlanCompletedForm from './PlanCompletedForm.svelte';
	import ReportForm from './ReportForm.svelte';

	const EMPTY_CHOICES: Choices = { runners: [], team: [], spots: [], today: '' };

	let {
		task,
		choices: givenChoices,
		shiftData = null,
		onsaved
	}: {
		task: Task;
		choices?: Choices;
		shiftData?: ShiftVolunteersData | null;
		onsaved?: (done: Saved) => void;
	} = $props();

	const choices = $derived(
		givenChoices ?? (page.data as { choices?: Choices } | undefined)?.choices ?? EMPTY_CHOICES
	);
</script>

{#if task.form}
	{#if task.form.kind === 'report'}
		<ReportForm {task} form={task.form} {onsaved} />
	{:else if task.form.kind === 'contact'}
		<ContactForm {task} form={task.form} {choices} {onsaved} />
	{:else if task.form.kind === 'planBlank'}
		<PlanBlankForm {task} form={task.form} {choices} {onsaved} />
	{:else if task.form.kind === 'blankReceived'}
		<BlankReceivedForm {task} form={task.form} {choices} {onsaved} />
	{:else if task.form.kind === 'planCompleted'}
		<PlanCompletedForm {task} form={task.form} {choices} {onsaved} />
	{:else if task.form.kind === 'completedReceived'}
		<CompletedReceivedForm {task} form={task.form} {choices} {onsaved} />
	{:else if task.form.kind === 'count'}
		<CountForm {task} form={task.form} {onsaved} />
	{:else if task.form.kind === 'checkResult'}
		<CheckResultForm form={task.form} {choices} {onsaved} />
	{:else if task.form.kind === 'fillShift'}
		<FillShiftForm form={task.form} initialData={shiftData} {onsaved} />
	{/if}
{/if}
