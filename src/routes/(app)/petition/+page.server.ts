import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { changer, flash, member } from '../../../lib/server/app/guard';
import { petitionNeedsFrom, petitionState, recordCheck } from '../../../lib/server/app/petition';
import { readGroup } from '../../../lib/server/mirror/screens';
import { dateField } from '../../../lib/server/app/forms';
import { appEdits } from '../../../lib/server/app/mode';
import { homeNumbers } from '../../../lib/server/app/homeNumbers';
import { addDays, weekday } from '../../../lib/schedule/dates';

export const load: PageServerLoad = async (event) => {
	const { member: m, org } = member(event);
	const group = (await readGroup(getDb(), org.id)) ?? org;
	const s = await petitionState(getDb(), group, new Date());
	const organizerView = m.role === 'organizer';
	const home = await homeNumbers(getDb(), group, new Date());
	// Home's count is the truth (Dom, 2026-12-04) whenever there is one: counts on Shifts or typed on Home.
	const useHome = home.total > 0 || home.hasHomeData;
	const goalOf = useHome && home.settings.goal ? { signatures: home.settings.goal, byDate: home.settings.deadline } : s.goal && s.goal.signatures > 0 ? { signatures: s.goal.signatures, byDate: s.goal.by_date } : null;
	// The pace held: the last full week and this week so far, per day.
	const [prev, now] = [home.weeks.at(-2)?.total ?? 0, home.weeks.at(-1)?.total ?? 0];
	const held = Math.round((prev + now) / (7 + weekday(home.today)));
	const reachDate = home.stillNeeded === null ? null : home.stillNeeded === 0 ? home.today : held > 0 ? addDays(home.today, Math.ceil(home.stillNeeded / held)) : null;
	// The count at the end of each week, worked back from today's total.
	let after = 0;
	const homeHistory = [...home.weeks].reverse().map((w) => {
		const point = { date: w.monday === home.weeks.at(-1)?.monday ? home.today : addDays(w.monday, 6), inHand: home.total - after };
		after += w.total;
		return point;
	}).reverse();
	return {
		today: s.today,
		// A goal of no signatures is no goal: every ratio on the page divides by it.
		goal: goalOf,
		source: useHome ? ('home' as const) : ('handoffs' as const),
		home: useHome
			? { total: home.total, stages: home.stages, bySource: home.bySource, weeks: home.weeks, thisWeek: home.thisWeek, weeklyGoal: home.settings.weeklyGoal, neededThisWeek: home.neededThisWeek, stillNeeded: home.stillNeeded, perDay: home.perDay, from: home.settings.from, typed: home.typed.length }
			: null,
		numbers: s.numbers,
		/** The headline and the gauge: Home's three stages, else the handoffs and checks. */
		headline: useHome ? home.total : s.numbers.inHand,
		gauge: useHome
			? { validated: home.stages.validated, turnedIn: home.stages.inFieldHands, withVolunteers: home.stages.withCirculator }
			: { validated: s.numbers.validated, turnedIn: Math.max(0, s.numbers.turnedIn - s.numbers.checked), withVolunteers: s.numbers.estimate },
		pace: useHome ? { held, needed: home.perDay, daysLeft: home.daysLeft, reachDate, perWeek: home.neededThisWeek, onPaceToday: null } : s.pace,
		history: useHome ? homeHistory : s.history,
		overdueDays: s.overdueDays,
		next7: s.next7,
		perShift: s.perShift,
		byPlace: s.byPlace,
		validRate: s.validRate,
		estimateValid: s.estimateValid,
		heldOver10: s.heldOver10,
		sheetsOut: s.holders.reduce((n, h) => n + h.sheetsOut, 0),
		holders: s.holders.length,
		needCount: organizerView && group.petition_on ? petitionNeedsFrom(s, group).length : null,
		organizer: organizerView,
		moved: appEdits(group.mode),
		on: group.petition_on
	};
};

export const actions: Actions = {
	check: async (event) => {
		const { member: m, org } = changer(event);
		const form = await event.request.formData();
		const date = dateField(form.get('date'));
		const checked = Number(form.get('checked'));
		const good = Number(form.get('good'));
		if (!date || !Number.isInteger(checked) || !Number.isInteger(good) || checked < 1 || good < 0 || good > checked)
			return fail(400, { error: 'Write the date, how many were checked, and how many were good (no more than were checked).' });
		const done = await recordCheck(getDb(), org.id, m.email, { date, checked, good });
		flash(event.cookies, done.words, done.change);
		redirect(303, '/petition');
	}
};
