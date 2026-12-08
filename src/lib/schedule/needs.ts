import type { PersonOnShift, ShiftView } from '../server/app/schedule';
import { shiftEnd } from '../workbook/cells';
import { appEdits, canChange } from '../server/app/mode';
import { addDays, timeWords, todayIn, whenWords, zonedInstant } from './dates';

/** A button on the amber card: a link, or a form post with hidden fields. */
export type NeedAction =
	| { label: string; href: string }
	| { label: string; post: string; fields: Record<string, string> };

/** What an item is about, from its id: the Updates page lists one group per kind. */
export type NeedKind = 'answers' | 'sheets' | 'reports' | 'collect' | 'coming' | 'opened' | 'petition' | 'after' | 'fallback' | 'sheetlog' | 'buddy' | 'workbook';

/** The window for sheets to distribute, named alike on Updates and Who has sheets (8.3, 8.4). */
export const ARRANGE_HEADING = 'Sheets to distribute (next 7 days)';

export function needKind(id: string): NeedKind {
	if (id.startsWith('pencil:') || id.startsWith('unanswered:')) return 'answers';
	if (id.startsWith('stack-') || id.startsWith('sheetlog-')) return 'sheetlog';
	if (id.startsWith('write-dropped:')) return 'workbook';
	if (id.startsWith('sheets-')) return 'sheets';
	if (id.startsWith('run-')) return 'sheets';
	if (id.startsWith('report-missing:')) return 'reports';
	if (/^(return-unsure|count-differs|sheet-counts-differ|pickup-unplanned|blank-back|blank-mismatch):/.test(id)) return 'collect';
	if (id.startsWith('coming:')) return 'coming';
	if (id.startsWith('opened:')) return 'opened';
	if (id.startsWith('petition-')) return 'petition';
	if (id.startsWith('after:')) return 'after';
	if (id.startsWith('buddy:')) return 'buddy';
	return 'fallback';
}

export type NeedItem = {
	/** Stable across reads, so "Set aside for today" sticks to it. */
	id: string;
	kind: NeedKind;
	words: string;
	/** A short name, for petition items that fold into one row. */
	who?: string;
	/** The person the item is about, when its first key calls someone else (B6: "Call Dell" on Bryn's item). */
	person?: string;
	/** "See <first>'s details", kept in the row's menu when the actions are answers. */
	details?: { label: string; href: string };
	/** The first is the main button. */
	actions: NeedAction[];
	/** The shift's start, for nearest first. */
	at: Date;
	/** Red: the shift is too close to wait (sheets within 3 days). */
	late?: boolean;
	/**
	 * Leads its group, ahead of nearest first: a decision someone else is
	 * waiting on (a runner's recommendation, G18), which a busy group would
	 * otherwise put behind "Show n more".
	 */
	leads?: boolean;
};

export type NeedInput = {
	shifts: ShiftView[];
	now: Date;
	zone: string;
	mode: 'mirror' | 'moved' | 'synced';
	/** Item ids hidden by "Not now" until a later time. */
	snoozed: Set<string>;
	/** Items from elsewhere, such as the petition add-on. */
	extra?: NeedItem[];
};

const HOUR = 3_600_000;

const firstName = (p: PersonOnShift) => p.short.split(' ')[0];

/**
 * What needs the organizer, nearest shift first, then oldest. Spec section 7:
 * a pencil-in waiting 24 hours or with its shift under 24 hours away; a booked
 * person who has not answered by 9 pm the day before; a spot that a
 * cancellation opened in the next 7 days; and, when the app edits (after the move), a shift that
 * ended with no after-shift record.
 */
export function needsYou({ shifts, now, zone, mode, snoozed, extra = [] }: NeedInput): NeedItem[] {
	const today = todayIn(zone, now);
	const items: NeedItem[] = [];
	const moved = appEdits(mode);
	// Answers go to the workbook in a synced group, so they show there too. Mirror has none.
	const answers = canChange(mode);
	const details = (p: PersonOnShift) => ({
		label: `See ${firstName(p)}'s details`,
		href: `/people/${encodeURIComponent(p.personKey)}`
	});
	const workbook = ' Change it in the workbook.';

	for (const s of shifts) {
		const start = zonedInstant(s.date, s.start, zone);
		const end = zonedInstant(s.date, shiftEnd(s.start, s.end), zone);
		const when = `${s.where.name} ${whenWords(s.date, today)}, ${timeWords(s.start, s.end)}`;
		const upcoming = start > now;

		if (upcoming) {
			for (const p of s.people) {
				if (p.state === 'pencilled') {
					const soon = start.getTime() - now.getTime() < 24 * HOUR;
					const waited = p.askedAt !== null && now.getTime() - p.askedAt.getTime() >= 24 * HOUR;
					if (!soon && !waited) continue;
					items.push({
						id: `pencil:${p.bookingKey}`,
						kind: 'answers',
						words: `${p.short} is tentative at ${when}, and has not said yes.${answers ? '' : workbook}`,
						details: details(p),
						actions: answers
							? [
									{ label: 'Said yes', post: '/book?/yes', fields: { booking: p.bookingKey } },
									{ label: 'Said no', post: '/book?/no', fields: { booking: p.bookingKey } }
								]
							: [],
						at: start
					});
				}
				if (p.state === 'booked') {
					const nineBefore = zonedInstant(addDays(s.date, -1), '21:00', zone);
					if (now < nineBefore) continue;
					items.push({
						id: `unanswered:${p.bookingKey}`,
						kind: 'answers',
						words: `${p.short} has not answered the reminder for ${when}.${answers ? '' : workbook}`,
						details: details(p),
						// A synced group's check-in confirms (D4), so no Coming there.
						actions: [
							...(moved ? [{ label: 'Coming', post: '/book?/confirm', fields: { booking: p.bookingKey } }] : []),
							...(answers ? [{ label: "Can't make it", post: '/book?/cancel', fields: { booking: p.bookingKey } }] : [])
						],
						at: start
					});
				}
			}
			const inWeek = s.date <= addDays(today, 7);
			const lost = s.gone.find((p) => (p.state === 'cancelled' && p.cancelReason !== 'swapped') || p.state === 'moved');
			if (inWeek && lost && s.open > 0) {
				items.push({
					id: `opened:${s.key}`,
					kind: 'opened',
					words: `${lost.short} can't make it to ${when}. That spot is open again.`,
					actions: [
						{ label: 'Find someone for this spot', href: `/refill?shift=${encodeURIComponent(s.key)}` },
						{ label: 'Leave it open', post: '/schedule?/leave', fields: { item: `opened:${s.key}` } }
					],
					at: start
				});
			}
		} else if (moved && end < now && s.date >= addDays(today, -7)) {
			if (s.people.length > 0 && s.people.some((p) => !p.afterDone)) {
				items.push({
					id: `after:${s.key}`,
					kind: 'after',
					words: `How did ${s.where.name} go ${whenWords(s.date, today)}? Say who showed up.`,
					actions: [{ label: 'Say who showed up', href: `/after?shift=${encodeURIComponent(s.key)}` }],
					at: start
				});
			}
		}
	}

	return [...items, ...extra]
		.filter((i) => !snoozed.has(i.id))
		.sort((a, b) => {
			const ad = Math.abs(a.at.getTime() - now.getTime());
			const bd = Math.abs(b.at.getTime() - now.getTime());
			return Number(!!b.leads) - Number(!!a.leads) || ad - bd || a.id.localeCompare(b.id);
		});
}

/** When "Set aside for today" ends: the start of the next day in the group's zone. */
export function notNowUntil(now: Date, zone: string): Date {
	return zonedInstant(addDays(todayIn(zone, now), 1), '00:00', zone);
}

const NAMES_SHOWN = 4;

/** "Avery E., Blake R., Casey T., Dana W. and 1 more". */
function nameList(names: string[]): string {
	const shown = names.slice(0, NAMES_SHOWN);
	const more = names.length - shown.length;
	const list = more > 0 ? `${shown.join(', ')} and ${more} more` : shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
	return list.endsWith('.') ? list : `${list}.`;
}

/**
 * Folds petition items of one kind (same id prefix) into one row each, so 79
 * requests are one line. A kind with a single item stays as it is. The folded
 * row's id is the prefix, which "Set aside for today" and "Bring back" use.
 * `overdueDays` is the group's setting that makes held sheets overdue.
 */
export function groupPetition(items: NeedItem[], overdueDays = 10): NeedItem[] {
	const prefix = (i: NeedItem) => i.id.split(':')[0];
	const out: NeedItem[] = [];
	const done = new Set<string>();
	for (const item of items) {
		if (item.kind !== 'petition') {
			out.push(item);
			continue;
		}
		const key = prefix(item);
		if (done.has(key)) continue;
		const same = items.filter((i) => i.kind === 'petition' && prefix(i) === key);
		if (same.length === 1) {
			out.push(item);
			done.add(key);
			continue;
		}
		done.add(key);
		const n = same.length;
		const names = same.map((i) => i.who ?? '').filter(Boolean);
		const plans = same[0].actions.some((a) => a.label.startsWith('Plan'));
		const at = same.reduce((a, i) => (i.at < a ? i.at : a), same[0].at);
		const base = { id: key, kind: 'petition' as const, at };
		if (key === 'petition-deliver')
			out.push({
				...base,
				words: `${n} people asked for sheets and have no delivery planned. ${nameList(names)}`,
				actions: [{ label: plans ? 'Plan deliveries' : 'See who has sheets', href: '/petition/sheets?show=asked' }]
			});
		else if (key === 'petition-held')
			out.push({
				...base,
				words: `${n} people have held sheets over ${overdueDays} ${overdueDays === 1 ? 'day' : 'days'} with no pickup planned. ${nameList(names)}`,
				actions: [{ label: plans ? 'Plan pickups' : 'See who has sheets', href: '/petition/sheets?show=held' }]
			});
		else
			out.push({
				...base,
				words: `${n} planned runs are not marked done.`,
				actions: [{ label: 'Mark them', href: '/petition/sheets' }]
			});
	}
	return out;
}
