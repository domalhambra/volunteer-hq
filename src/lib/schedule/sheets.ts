/**
 * The words for petition sheets and the after-event report. Pure: no database,
 * no clock. No record holds a time of day, so no line here names one.
 */
import type { ReportReturn, ReturnHow, SheetHas } from '../server/db/schema';
import { daysBetween, shortDateWords, weekdayWords, whenPhrase } from './dates';

export type PlanLike = {
	has: SheetHas | null;
	sheets: number | null;
	deliver_to: string | null;
	want_by: string | null;
	pickup_at: string | null;
	giver_day: string | null;
	return_how: ReturnHow | null;
	return_where: string | null;
};

const NO_ANSWER = 'No answer yet';

/** "Has sheets, about 20", "Will pick up 30 sheets, office front desk, Friday". */
export function sheetLine(plan: PlanLike | null, _today: string): string {
	if (!plan || !plan.has || plan.has === 'unsure') return NO_ANSWER;
	const about = plan.sheets === null ? '' : `, about ${plan.sheets}`;
	if (plan.has === 'have') return `Has sheets${about}`;
	if (plan.has === 'print') return `Prints their own${about}`;
	if (plan.has === 'pickup') {
		const parts = [plan.sheets === null ? 'Will pick up sheets' : `Will pick up ${plan.sheets} sheets`];
		if (plan.pickup_at) parts.push(plan.pickup_at);
		// The day the spot sets them aside, once a giver is named.
		if (plan.giver_day) parts.push(weekdayWords(plan.giver_day));
		return parts.join(', ');
	}
	const parts = ['Needs a drop-off'];
	if (plan.sheets !== null) parts.push(`${plan.sheets} sheets`);
	if (plan.deliver_to) parts.push(plan.deliver_to);
	if (plan.want_by) parts.push(`by ${weekdayWords(plan.want_by)}`);
	return parts.join(', ');
}

/** "4 petition sheets", "1 petition sheet", or "petition sheets" with no count. */
const petitionSheets = (n: number | null) => (n === null ? 'petition sheets' : `${n} petition ${n === 1 ? 'sheet' : 'sheets'}`);

/**
 * B7 (Dennis, 2026-12-12): the volunteer's own shift card, spoken to them.
 * The deadline is the shift's day. A drop-off or pickup the Sheet log shows as
 * scheduled says so, with no date (the app does not read the date). Sheets in
 * hand (their own, or ones that reached them) say to bring them. The
 * organizer's words stay `sheetLine`.
 */
export function volunteerSheetLine(plan: Pick<PlanLike, 'has' | 'sheets'> | null, shiftDate: string, o: { inHand: boolean; scheduled: boolean }): string {
	if (plan?.has === 'have' || plan?.has === 'print') return 'You have your own petition sheets. Bring them to your shift, with a pen.';
	// Sheets that reached them, or sheets in hand from another shift's answer.
	if (o.inHand) return 'You have your petition sheets. Bring them to your shift, with a pen.';
	if (!plan || !plan.has || plan.has === 'unsure') return 'Tell us if you have petition sheets for this shift.';
	const need = `You need ${petitionSheets(plan.sheets)} by ${weekdayWords(shiftDate)}.`;
	if (o.scheduled) return `${need} ${plan.has === 'dropoff' ? 'Drop-off' : 'Pickup'} is scheduled.`;
	return plan.has === 'dropoff'
		? `${need} You asked for a drop-off. We will message you to schedule it.`
		: `${need} You'll pick them up. We will message you with a time and place.`;
}

/** "After: pick up from 12 Sample St NE". Null when there is nothing to say. */
export function returnLine(
	how: ReturnHow | ReportReturn | null,
	where: string | null,
	keptForDay: string | null = null
): string | null {
	switch (how) {
		case 'pickup':
			return where ? `After: pick up from ${where}` : 'After: pick up, no address yet';
		case 'dropoff':
			return where ? `After: drops them at the ${where}` : 'After: drops them off';
		case 'handover':
			return 'After: hands them to the organizer at the shift';
		case 'later':
			return 'After: decides after the shift';
		case 'keep':
			return keptForDay
				? `After: keeps them for ${keptForDay}'s shift`
				: 'After: keeps them for a later shift';
		case 'unsure':
			return 'After: not sure yet';
		default:
			return null;
	}
}

/**
 * P3: the way back filled in from how the sheets reached the volunteer. Never
 * a pickup at the address on People (Dec 7): with sheets already in hand or
 * printed, the way back waits for the volunteer or the organizer's call.
 */
export function returnDefault(plan: Pick<PlanLike, 'has' | 'deliver_to' | 'pickup_at'>): { how: ReturnHow; where: string | null } {
	if (plan.has === 'dropoff') return { how: 'pickup', where: plan.deliver_to };
	if (plan.has === 'pickup') return { how: 'dropoff', where: plan.pickup_at };
	return { how: 'later', where: null };
}

/** success, azurite, limonite, danger. */
export type Tone = 'ready' | 'set' | 'ask' | 'act';

/** The flat status word that follows a booking (8.1). */
export function sheetTag(i: {
	plan: PlanLike | null;
	assigned: boolean;
	delivered: boolean;
	setupOnFile: boolean | null;
	hasAddress: boolean;
	shiftDate: string;
	today: string;
}): { words: string; tone: Tone } {
	const { plan } = i;
	if (!plan || !plan.has || plan.has === 'unsure') {
		return daysBetween(i.today, i.shiftDate) <= 3
			? { words: 'Shift soon, no sheets', tone: 'act' }
			: { words: 'No sheets assigned', tone: 'ask' };
	}
	if (plan.has === 'print') return { words: 'Prints their own', tone: 'ready' };
	if (plan.has === 'have') {
		return i.assigned || i.delivered
			? { words: 'Sheets delivered', tone: 'ready' }
			: { words: 'Says they have sheets', tone: 'ask' };
	}
	if (i.delivered) {
		return plan.return_how
			? { words: 'Sheets delivered', tone: 'ready' }
			: { words: 'No return plan', tone: 'ask' };
	}
	// B2: someone is named to bring or hand over the sheets; the ask is answered.
	if (i.assigned) return { words: 'Sheets assigned', tone: 'set' };
	if (plan.has === 'dropoff' && !i.hasAddress) return { words: 'No address', tone: 'act' };
	if (i.setupOnFile === false) return { words: 'Onboarding form not on file', tone: 'act' };
	// A drop-off with its giver named is no longer a need: the words stop 3 uses for it (10.1).
	if (plan.has === 'dropoff' && i.assigned) return { words: 'Sheets assigned', tone: 'set' };
	return plan.has === 'pickup'
		? { words: 'Will pick up', tone: 'set' }
		: { words: 'Needs a drop-off', tone: 'set' };
}

/** S2: what the record needs before a delivery is planned, in order. */
export function sheetsGaps(i: {
	sheets: number | null;
	deliverTo: string | null;
	phone: string | null;
	email: string | null;
	setupOnFile: boolean | null;
	synced: boolean;
}): string[] {
	const gaps: string[] = [];
	if (i.sheets === null) gaps.push('No sheet count.');
	if (!i.deliverTo) gaps.push('No address to deliver to.');
	if (!i.phone && !i.email) gaps.push('No phone or email.');
	if (i.synced && i.setupOnFile !== true) gaps.push('Onboarding form not on file.');
	return gaps;
}

export type ReportStep = 'went' | 'count' | 'place' | 'back' | 'blank' | 'thanks';

/**
 * The step after the one just posted (6.2 order: went, count, place, back or
 * blank, thanks). The place step has no column: `after === 'place'` counts it
 * done, answered or skipped. Without `after` (a resumed report) it is done once
 * a way back is set, the report is finished, or the count is in with the
 * petition off.
 */
export function reportNext(
	r: {
		went: 'yes' | 'no' | null;
		signatures: number | null;
		return_how: ReportReturn | null;
		finished: boolean;
		/** The volunteer chose "Yes, and I'll give them back" on the blank sheets question. */
		giveBack?: boolean;
	} | null,
	holdsSheets: boolean,
	petitionOn: boolean,
	after?: ReportStep
): ReportStep {
	if (!r || r.went === null) return 'went';
	if (r.finished) return 'thanks';

	// The sheets question: with no signatures it is "blank", otherwise "back".
	const sheetsStep = (): ReportStep => {
		if (!petitionOn) return 'thanks';
		if (after === 'blank' && r.giveBack && r.return_how === null) return 'back';
		if (after === 'back' || after === 'blank' || r.return_how !== null) return 'thanks';
		if (r.went === 'no') return holdsSheets ? 'blank' : 'thanks';
		if ((r.signatures ?? 0) > 0) return 'back';
		return holdsSheets ? 'blank' : 'thanks';
	};

	if (r.went === 'no') return sheetsStep();

	if (petitionOn && r.signatures === null) return 'count';

	const placeDone =
		after === 'place' ||
		after === 'back' ||
		after === 'blank' ||
		(after === undefined &&
			(r.return_how !== null || (r.signatures !== null && !petitionOn)));
	if (!placeDone) return 'place';
	return sheetsStep();
}

/** R5's first "What happens next" line, by the way back the volunteer chose. */
export function wayBackWords(
	how: ReportReturn,
	first: string,
	where: string | null = null,
	keptForDay: string | null = null
): string {
	switch (how) {
		case 'pickup':
			return first;
		case 'none':
			return 'Nothing to bring back. Thank you.';
		case 'dropoff':
			return where
				? `Bring them to the ${where} when you said.`
				: 'Bring them to the place you chose, when you said.';
		case 'handover':
			return 'Your organizer checks with the person who has them.';
		case 'keep':
			return keptForDay
				? `Bring them to your shift on ${keptForDay}. We ask again after it.`
				: 'Bring them to your next shift. We ask again after it.';
		case 'unsure':
			return 'Your organizer will contact you about getting them back.';
	}
}

/** The sign-up "What happens next" line about sheets (5.6). */
export function whatHappensNext(has: SheetHas | null): string {
	switch (has) {
		case 'have':
			return 'You have sheets: bring them, and a pen.';
		case 'print':
			return 'You print your own: bring them all back after, used or not.';
		case 'pickup':
			return "You'll hear from us soon to schedule pickup.";
		case 'dropoff':
			return "You'll hear from us soon to schedule drop-off.";
		default:
			return 'Before your first shift: your organizer gets petition sheets to you and tells you where to meet.';
	}
}

export type ReportLike = {
	went: 'yes' | 'no';
	signatures: number | null;
	busy: 'busy' | 'some' | 'quiet' | null;
	go_back: 'yes' | 'maybe' | 'no' | null;
	return_how: ReportReturn | null;
	return_where: string | null;
	return_when: string | null;
};

const BUSY_WORDS = { busy: 'busy', some: 'some people', quiet: 'quiet' } as const;
const GO_BACK_WORDS = { yes: 'worth going back', maybe: 'maybe worth going back', no: 'not worth going back' } as const;

/**
 * The way back in the person page's words (8.2): "pick up from 12 Sample St NE
 * after 5 pm", "hands them to Dana Organizer". Null when none is set. `who` is
 * the member or person a handover names. Updates appends it to a finished
 * report's line.
 */
export function wayBackPart(
	r: Pick<ReportLike, 'went' | 'signatures' | 'return_how' | 'return_where' | 'return_when'>,
	who: string | null = null
): string | null {
	const blank = r.went === 'no' || r.signatures === 0;
	const where = r.return_where?.trim() || null;
	const when = r.return_when?.trim() ? whenPhrase(r.return_when) : null;
	switch (r.return_how) {
		case 'pickup':
			return [`pick up from ${where ?? 'an address not given yet'}`, when].filter(Boolean).join(' ');
		case 'dropoff':
			return [`drops them at the ${where ?? 'drop spot'}`, when].filter(Boolean).join(', ');
		case 'handover':
			// Nobody named: "I'll bring them to you" (spec 6).
			return who || where ? `hands them to ${who ?? where}` : 'brings them to an organizer';
		case 'keep':
			return blank ? 'keeps the blank sheets' : 'keeps them for a later shift';
		case 'none':
			return 'has no sheets';
		case 'unsure':
			return 'not sure yet';
		default:
			return null;
	}
}

/**
 * The person page's last report (8.2): "Saturday at Sample Farmers Market:
 * went, 34 signatures, busy, worth going back. Way back: pick up from 12 Sample
 * St NE after 5 pm." `who` is the member or person a handover names; a shift
 * more than 6 days back is named by its date, not its weekday.
 */
export function reportLine(r: ReportLike, shift: { date: string; where: string }, today: string, who: string | null = null): string {
	const day = daysBetween(shift.date, today) <= 6 ? weekdayWords(shift.date) : shortDateWords(shift.date);
	const parts: string[] = [r.went === 'yes' ? 'went' : 'did not go'];
	if (r.went === 'yes' && r.signatures !== null) parts.push(r.signatures === 0 ? 'no signatures' : `${r.signatures} ${r.signatures === 1 ? 'signature' : 'signatures'}`);
	if (r.busy) parts.push(BUSY_WORDS[r.busy]);
	if (r.go_back) parts.push(GO_BACK_WORDS[r.go_back]);
	const way = wayBackPart(r, who);
	return `${day} at ${shift.where}: ${parts.join(', ')}.${way ? ` Way back: ${way}.` : ''}`;
}
