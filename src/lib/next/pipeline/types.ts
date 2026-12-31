import type { PersonRow, StepId, Task } from '../types';

export type PipelinePerson = {
	person: PersonRow;
	/** Organizer tasks for this volunteer at their current step (usually 0 or 1). */
	tasks: Task[];
	/** Heading for volunteers with no organizer task yet, or null when they have a task or are resting. */
	waitingGroup: string | null;
};

export type PipelineEarlier = {
	person: PersonRow;
	task: Task;
	/** Where the volunteer is counted now (e.g. "Step 4: Ready For Their Shift With Sheets"). */
	nowStepLabel: string;
};

export type PipelineStep = {
	id: StepId;
	/** 1 to 8 for steps; 0 for Temporarily Unavailable. */
	n: number;
	name: string;
	heading: string;
	moveText: string;
	/** Volunteers currently at this step (matches People page step totals). */
	count: number;
	/** Organizer tasks at this step, including unfinished earlier-shift tasks. */
	taskCount: number;
	/** Short preview of names, e.g. "Jasper Iverson, Maren Larkin, Nell Avery and 6 more" or "Nobody". */
	previewNames: string;
	people: PipelinePerson[];
	/** Unfinished earlier-shift tasks for volunteers who have already booked another shift. */
	earlier: PipelineEarlier[];
};

export type PipelineEmailKind = 'script' | 'script_or_hand' | 'hand';

export type PipelineEmail = {
	id: string;
	name: string;
	kind: PipelineEmailKind;
	kindLabel: string;
	sentWhen: string;
	notSentWhen: string | null;
	about: string;
	/** Steps where the email goes out while the volunteer is at the step. */
	at?: StepId[];
	/** Transition where the email goes out on the way from one step to the next. */
	from?: StepId[];
	to?: StepId[];
};

export type PipelineEmailStepRow = {
	id: StepId;
	n: number;
	heading: string;
	count: number;
	does: string;
};

export type PipelineEmailBox = {
	steps: PipelineEmailStepRow[];
	inside: PipelineEmail[];
	after: PipelineEmail[];
};

export type Pipeline = {
	total: number;
	/** The eight steps in order (1 to 8). */
	steps: PipelineStep[];
	/** Temporarily Unavailable, shown below the eight steps. */
	resting: PipelineStep;
	/** Emails and other contacts that belong to each step, in path order. */
	emailPath: PipelineEmailBox[];
	/** One-line note at the top of the Emails and Contacts section. */
	emailIntro: string;
};
