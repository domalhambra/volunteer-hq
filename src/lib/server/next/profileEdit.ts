import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { todayIn } from '../../schedule/dates';
import { readUsualDays, readUsualTimes, type UsualDay, type UsualTime } from '../../schedule/usualDays';
import type { ProfileEdit, ProfileNote } from '../../next/people/edit';
import { emailWaitingInStatus } from '../../next/people/filter';
import { loadNextState } from './state';
import { shiftWhenWords, shortDayWords } from './words';

const FULL_DAY: Record<UsualDay, string> = {
	Mon: 'Monday',
	Tue: 'Tuesday',
	Wed: 'Wednesday',
	Thu: 'Thursday',
	Fri: 'Friday',
	Sat: 'Saturday',
	Sun: 'Sunday'
};

const LOWER_TIME: Record<UsualTime, string> = {
	Morning: 'mornings',
	Afternoon: 'afternoons',
	Evening: 'evenings'
};

const isVolunteerPickup = (who: string | null | undefined) => (who ?? '').trim().toLowerCase() === 'volunteer picks up';

/** Builds the raw editable profile values for `/next/people/[key]` without altering `Profile` or `state.ts`. */
export async function loadProfileEdit(
	db: Db,
	org: typeof schema.org.$inferSelect,
	key: string
): Promise<ProfileEdit | null> {
	const state = await loadNextState(db, org);
	const pv = state.personByKey.get(key);
	if (!pv) return null;

	const scoped = forOrg(db, org.id);
	const [members, noteRows] = await Promise.all([
		scoped.select(schema.member),
		scoped.select(schema.note, eq(schema.note.person_key, key))
	]);

	const memberName = new Map(members.map((m) => [m.email.toLowerCase(), m.name?.trim() || m.email]));
	const p = pv.person;

	const notes: ProfileNote[] = [...noteRows]
		.sort((a, b) => b.at.getTime() - a.at.getTime())
		.map((n) => {
			const who = memberName.get(n.by.toLowerCase()) ?? n.by;
			const day = shortDayWords(todayIn(org.time_zone, n.at));
			return { text: n.text, from: `${who}, ${day}` };
		});

	if (p.interaction_notes?.trim()) {
		const rawLines = p.interaction_notes
			.split(/\r?\n/)
			.map((l) => l.trim())
			.filter(Boolean)
			.reverse();
		for (const line of rawLines) {
			const match = /^([^:]+):\s+(.+)$/.exec(line);
			const text = match ? match[2].trim() : line;
			const dayLabel = match ? match[1].trim() : null;
			if (notes.some((n) => n.text.trim() === text)) continue;
			notes.push({
				text,
				from: dayLabel ? `Spreadsheet note, ${dayLabel}` : 'Spreadsheet note'
			});
		}
	}

	if (p.notes?.trim() && !notes.some((n) => n.text.trim() === p.notes!.trim())) {
		notes.push({ text: p.notes.trim(), from: 'People notes' });
	}

	const signedUpDay = pv.signedUpOn ? shortDayWords(pv.signedUpOn) : null;
	const signupWords: ProfileNote | null = pv.signupNote
		? {
				text: pv.signupNote.text,
				from:
					pv.signupNote.from === 'Written on the signup form' && signedUpDay
						? `${pv.who.name} wrote at signup, ${signedUpDay}`
						: signedUpDay
							? `${pv.signupNote.from}, ${signedUpDay}`
							: pv.signupNote.from
			}
		: null;

	const upcoming = pv.upcoming.map((b) => ({
		booking: b.booking.source_key,
		when: shiftWhenWords(b.shift.date, b.shift.start_time, b.shift.end_time),
		place: b.placeName,
		runner: !b.hasSheets && b.whoDelivers && !isVolunteerPickup(b.whoDelivers) ? b.whoDelivers.trim() : null
	}));

	return {
		home: {
			street: p.home_address ?? '',
			unit: p.unit ?? '',
			quadrant: p.home_quadrant ?? '',
			zip: p.zip ?? ''
		},
		usualDays: readUsualDays(p.usual_days).map((d) => FULL_DAY[d]),
		usualTimes: readUsualTimes(p.usual_times).map((t) => LOWER_TIME[t]),
		welcomeWaiting: emailWaitingInStatus(p.welcome_sent),
		followUp: pv.followUp
			? {
					due: pv.followUp.due,
					how: pv.followUp.how ?? 'call',
					text: pv.followUp.text
				}
			: null,
		awayUntil: pv.awayUntil,
		uninterested: pv.uninterested,
		upcoming,
		notes,
		signedUpOn: pv.signedUpOn,
		signedUpDay,
		signupWords
	};
}
