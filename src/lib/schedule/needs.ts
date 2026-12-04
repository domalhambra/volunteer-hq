import type { PersonOnShift, ShiftView } from '../server/app/schedule';
import { shiftEnd } from '../workbook/cells';
import { appEdits } from '../server/app/mode';
import { addDays, timeWords, todayIn, whenWords, zonedInstant } from './dates';

/** A button on the amber card: a link, or a form post with hidden fields. */
export type NeedAction =
	| { label: string; href: string }
	| { label: string; post: string; fields: Record<string, string> };

export type NeedItem = {
	/** Stable across reads, so "Not now" sticks to it. */
	id: string;
	words: string;
	/** The first is the main button. */
	actions: NeedAction[];
	/** The shift's start, for nearest first. */
	at: Date;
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
	const details = (p: PersonOnShift): NeedAction => ({
		label: `See ${firstName(p)}'s details`,
		href: `/people/${encodeURIComponent(p.personKey)}`
	});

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
						words: `${p.short} is pencilled in at ${when}, and has not said yes.`,
						actions: moved
							? [
									{ label: `${firstName(p)} said yes`, post: '/book?/yes', fields: { booking: p.bookingKey } },
									{ label: `${firstName(p)} said no`, post: '/book?/no', fields: { booking: p.bookingKey } }
								]
							: [details(p)],
						at: start
					});
				}
				if (p.state === 'booked') {
					const nineBefore = zonedInstant(addDays(s.date, -1), '21:00', zone);
					if (now < nineBefore) continue;
					items.push({
						id: `unanswered:${p.bookingKey}`,
						words: `${p.short} has not answered the reminder for ${when}.`,
						actions: moved
							? [
									{ label: `${firstName(p)} is coming`, post: '/book?/confirm', fields: { booking: p.bookingKey } },
									{ label: `${firstName(p)} can't make it`, post: '/book?/cancel', fields: { booking: p.bookingKey } }
								]
							: [details(p)],
						at: start
					});
				}
			}
			const inWeek = s.date <= addDays(today, 7);
			const lost = s.gone.find((p) => p.state === 'cancelled' || p.state === 'moved');
			if (inWeek && lost && s.open > 0) {
				items.push({
					id: `opened:${s.key}`,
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
			return ad - bd || a.id.localeCompare(b.id);
		});
}

/** When "Not now" ends: the start of the next day in the group's zone. */
export function notNowUntil(now: Date, zone: string): Date {
	return zonedInstant(addDays(todayIn(zone, now), 1), '00:00', zone);
}
