import type * as schema from '../db/schema';
import type { Db } from '../db/client';
import { RESTING, STEPS, type PersonRow, type StepId, type Task } from '../../next/types';
import { stepOf } from '../../next/steps';
import type {
	Pipeline,
	PipelineEarlier,
	PipelineEmail,
	PipelineEmailBox,
	PipelinePerson,
	PipelineStep
} from '../../next/pipeline/types';
import { loadNextState, type PersonView } from './state';

type Group = typeof schema.org.$inferSelect;

export const STEP_MOVE_TEXT: Record<StepId, string> = {
	new: 'Moves on when you email, call or text.',
	talked: 'Moves on when a shift is booked.',
	needs_sheets: 'Moves on when the volunteer has blank sheets.',
	ready: 'Moves on when the shift is over.',
	waiting_report: 'Moves on when the after-shift report arrives.',
	sheets_coming: 'Moves on when you have the completed sheets.',
	being_counted: 'Moves on when you save your count of the signatures.',
	done_ask_again: 'Booked again: back to step 3 or 4.',
	resting: 'Away until a set date, or currently uninterested.'
};

const STEP_DOES: Record<Exclude<StepId, 'resting'>, string> = {
	new: 'You call, email or text for the first time.',
	talked: 'You follow up by phone, email or text until a shift is booked. Messages also holds the onboarding form offer when no onboarding form is on file.',
	needs_sheets: 'A runner delivers the blank sheets, or the volunteer picks up the blank sheets from you. Messages also holds the sheets question in the last 3 days before a shift.',
	ready: 'The volunteer collects signatures at the shift.',
	waiting_report: 'The volunteer sends the Signature Report on the Volunteer Scheduling Page, or you call for the signature count. Two days after a shift ends with no report, the spreadsheet flags a follow-up date.',
	sheets_coming: 'A runner picks up the completed sheets, or the volunteer hands the completed sheets to you.',
	being_counted: 'You count the signatures on the completed sheets.',
	done_ask_again: 'You call, text or email to rebook the volunteer, or include the volunteer in an Email Blast from the spreadsheet. Booking again leads back to step 3 or step 4.'
};

export const EMAIL_INTRO =
	'Automatic emails below go out from the campaign’s Gmail only if switched on in the spreadsheet (Email templates tab, set to Send). While an email is Off or set to Draft, no email goes out automatically, and you can send messages by hand from Messages.';

/**
 * The emails VHQ 1.0 actually has (from `docs/handbook.md`), mapped to the
 * steps where each email belongs.
 */
export const VHQ_STEP_EMAILS: readonly PipelineEmail[] = [
	{
		id: 'welcome',
		name: 'Welcome',
		kind: 'script',
		kindLabel: 'Spreadsheet Script',
		from: ['new'],
		to: ['talked'],
		at: ['talked'],
		sentWhen:
			'People Status is set to a Send Welcome choice (with an email address and scheduling link, and Ready for Individual Email ticked when present). Draft Personal Welcome makes a Gmail draft instead.',
		notSentWhen: 'Email Status already reads Welcome Sent or Personal Welcome Sent.',
		about: 'Sends the volunteer’s Volunteer Scheduling Page link to pick a shift.'
	},
	{
		id: 'booked',
		name: 'You’re Booked',
		kind: 'script_or_hand',
		kindLabel: 'Spreadsheet Script or By Hand',
		from: ['talked'],
		to: ['needs_sheets', 'ready'],
		sentWhen:
			'Within five minutes of a booked shift (uses the “with sheets” or “sheets scheduled” template), or sent by hand from Messages.',
		notSentWhen: 'The booking already has a Confirmation chip in Shifts Emails sent.',
		about: 'Confirms the shift time, the location, and the blank sheets plan.'
	},
	{
		id: 'reminder',
		name: 'Day-Before Reminder',
		kind: 'script_or_hand',
		kindLabel: 'Spreadsheet Script or By Hand',
		at: ['needs_sheets', 'ready'],
		sentWhen:
			'The evening before a booked shift, from the reminder time on Email templates (5 pm unless changed), or sent by hand from Messages.',
		notSentWhen: 'The volunteer booked less than 24 hours before the shift starts.',
		about: 'Reminds the volunteer of the shift time, the location, and the Volunteer Scheduling Page link.'
	},
	{
		id: 'shift_changed',
		name: 'Shift Changed',
		kind: 'hand',
		kindLabel: 'By Hand in Messages',
		at: ['needs_sheets', 'ready'],
		sentWhen: 'After a booking moves to a new shift, you open Messages and send from your own email.',
		notSentWhen: null,
		about: 'Tells the volunteer the shift moved, with the new time and location.'
	},
	{
		id: 'how_did_it_go',
		name: 'How Did It Go?',
		kind: 'script_or_hand',
		kindLabel: 'Spreadsheet Script or By Hand',
		from: ['ready'],
		to: ['waiting_report'],
		sentWhen:
			'After a booked shift ends (and from 9 am on days 2 to 5), or offered in Messages for 5 days after the shift.',
		notSentWhen: 'Shifts Status already reads Went or No-show.',
		about: 'Links to the Volunteer Scheduling Page for the Signature Report and how the completed sheets get back.'
	}
];

/** Steps whose volunteers sort soonest shift first. */
const BY_SHIFT: readonly StepId[] = ['needs_sheets', 'ready'];

const isVolunteerDropoff = (who: string | null | undefined) =>
	(who ?? '').trim().toLowerCase() === 'volunteer drops off';
const isVolunteerPickup = (who: string | null | undefined) =>
	(who ?? '').trim().toLowerCase() === 'volunteer picks up';

/** Formats up to `maxNames` full names for a step's closed preview line. */
export function formatPreviewNames(names: readonly string[], maxNames = 3): string {
	if (names.length === 0) return 'Nobody';
	if (names.length === 1) return names[0];
	if (names.length <= maxNames) {
		return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
	}
	const extra = names.length - maxNames;
	return `${names.slice(0, maxNames).join(', ')} and ${extra} more`;
}

function toPersonRow(pv: PersonView): PersonRow {
	return {
		who: pv.who,
		quadrant: pv.person.home_quadrant ?? null,
		star: pv.star,
		step: pv.step,
		facts: pv.facts
	};
}

function waitingGroupFor(pv: PersonView): string | null {
	switch (pv.step) {
		case 'new':
			return 'Follow-Ups on Another Day';
		case 'talked':
			if (pv.followUp) return 'Follow-Ups on Another Day';
			if (pv.person.welcome_sent) return 'Waiting on Volunteers to Book';
			return 'No Follow-Up Date Yet';
		case 'needs_sheets': {
			const next = pv.upcoming[0];
			if (next && next.blankHandOff.state === 'planned' && next.whoDelivers && !isVolunteerPickup(next.whoDelivers)) {
				return 'Waiting on Runner Deliveries';
			}
			return 'Waiting on Blank Sheets';
		}
		case 'ready':
			return 'Waiting For the Shift';
		case 'waiting_report':
			return 'Waiting on After-Shift Reports';
		case 'sheets_coming': {
			const past = pv.unfinishedPast[0];
			if (past && past.completedHandOff.state === 'planned' && past.whoCollects && !isVolunteerDropoff(past.whoCollects)) {
				return 'Waiting on Runner Pickups';
			}
			return 'Waiting on Volunteers to Hand Over Sheets';
		}
		case 'being_counted':
			return 'Nothing Waiting on You';
		case 'done_ask_again':
			return pv.followUp ? 'Rebooking on Another Day' : 'Waiting on Volunteers to Book';
		case 'resting':
			return null;
	}
}

function sortInStep(step: StepId, list: readonly PersonView[], hasTask: (key: string) => boolean): PersonView[] {
	const sorted = [...list];
	if (step === 'new') {
		sorted.sort((a, b) => (b.signedUpOn ?? '').localeCompare(a.signedUpOn ?? ''));
	} else if (BY_SHIFT.includes(step)) {
		sorted.sort(
			(a, b) =>
				(a.upcoming[0]?.start.getTime() ?? Infinity) - (b.upcoming[0]?.start.getTime() ?? Infinity)
		);
	}
	const withTask = sorted.filter((pv) => hasTask(pv.who.key));
	const withoutTask = sorted.filter((pv) => !hasTask(pv.who.key));
	const open = (pv: PersonView) => pv.facts.some((f) => f.open);
	return [
		...withTask,
		...withoutTask.filter(open),
		...withoutTask.filter((pv) => !open(pv))
	];
}

function buildEmailPath(countByStep: ReadonlyMap<StepId, number>): PipelineEmailBox[] {
	const emails = VHQ_STEP_EMAILS;
	const rawBoxes: { steps: Exclude<StepId, 'resting'>[] }[] = [];
	for (const s of STEPS) {
		const id = s.id as Exclude<StepId, 'resting'>;
		const prev = rawBoxes[rawBoxes.length - 1];
		const shares =
			prev && emails.some((e) => !e.from && e.at && prev.steps.includes(e.at[0] as Exclude<StepId, 'resting'>) && e.at.includes(id));
		if (shares) prev.steps.push(id);
		else rawBoxes.push({ steps: [id] });
	}
	return rawBoxes.map(({ steps }) => ({
		steps: steps.map((id) => {
			const info = stepOf(id)!;
			return {
				id,
				n: info.n,
				heading: info.heading,
				count: countByStep.get(id) ?? 0,
				does: STEP_DOES[id]
			};
		}),
		inside: emails.filter((e) => !e.from && e.at && steps.includes(e.at[0] as Exclude<StepId, 'resting'>)),
		after: emails.filter((e) => e.from && steps.includes(e.from[0] as Exclude<StepId, 'resting'>))
	}));
}

function shortStepLabel(step: StepId): string {
	const info = stepOf(step);
	return info ? `Step ${info.n}: ${info.name}` : RESTING;
}

export async function pipelinePage(db: Db, org: Group): Promise<Pipeline> {
	const state = await loadNextState(db, org);

	// Group volunteers by their current step.
	const peopleByStep = new Map<StepId, PersonView[]>();
	for (const s of STEPS) peopleByStep.set(s.id, []);
	peopleByStep.set('resting', []);
	for (const pv of state.people) {
		peopleByStep.get(pv.step)!.push(pv);
	}

	// Map per-person tasks to either their current step or an earlier unfinished shift's step.
	const currentTasksByPerson = new Map<string, Task[]>();
	const earlierByStep = new Map<StepId, PipelineEarlier[]>();
	for (const s of STEPS) earlierByStep.set(s.id, []);
	earlierByStep.set('resting', []);

	for (const entry of state.tasks) {
		const { task } = entry;
		if (!task.who || !task.step) continue;
		const pv = state.personByKey.get(task.who.key);
		if (!pv) continue;
		if (task.step === pv.step) {
			const list = currentTasksByPerson.get(pv.who.key) ?? [];
			list.push(task);
			currentTasksByPerson.set(pv.who.key, list);
		} else {
			earlierByStep.get(task.step)!.push({
				person: toPersonRow(pv),
				task,
				nowStepLabel: shortStepLabel(pv.step)
			});
		}
	}

	const buildStep = (id: StepId, n: number, name: string, heading: string): PipelineStep => {
		const raw = peopleByStep.get(id) ?? [];
		const ordered = sortInStep(id, raw, (key) => (currentTasksByPerson.get(key)?.length ?? 0) > 0);
		const people: PipelinePerson[] = ordered.map((pv) => {
			const tasks = currentTasksByPerson.get(pv.who.key) ?? [];
			return {
				person: toPersonRow(pv),
				tasks,
				waitingGroup: tasks.length > 0 ? null : waitingGroupFor(pv)
			};
		});
		const earlier = earlierByStep.get(id) ?? [];
		const currentTaskTotal = people.reduce((sum, p) => sum + p.tasks.length, 0);
		return {
			id,
			n,
			name,
			heading,
			moveText: STEP_MOVE_TEXT[id],
			count: people.length,
			taskCount: currentTaskTotal + earlier.length,
			previewNames: formatPreviewNames(people.map((p) => p.person.who.name), 3),
			people,
			earlier
		};
	};

	const steps = STEPS.map((s) => buildStep(s.id, s.n, s.name, s.heading));
	const resting = buildStep('resting', 0, RESTING, RESTING);

	const countByStep = new Map<StepId, number>();
	for (const s of steps) countByStep.set(s.id, s.count);
	countByStep.set('resting', resting.count);

	return {
		total: state.people.length,
		steps,
		resting,
		emailPath: buildEmailPath(countByStep),
		emailIntro: EMAIL_INTRO
	};
}
