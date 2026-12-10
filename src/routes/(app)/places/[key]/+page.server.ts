import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { answerer, changer, flash, organizer } from '../../../../lib/server/app/guard';
import {
	addEventShift,
	archivePlace,
	changePlaceRules,
	placeDetail,
	ruleLines,
	setPlaceToConfirm,
	setShiftSpots
} from '../../../../lib/server/app/places';
import { timeField, timesFrom } from '../../../../lib/server/app/forms';
import { timeWords, shortDateWords, todayIn } from '../../../../lib/schedule/dates';
import { safeBack } from '../../../../lib/server/safeBack';
import { appEdits, canChange } from '../../../../lib/server/app/mode';
import { partOfTown } from '../../../../lib/server/app/volunteer';
import { wardOf } from '../../../../lib/schedule/wards';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const today = todayIn(org.time_zone);
	const found = await placeDetail(getDb(), org.id, event.params.key, today, org.time_zone);
	if (!found) error(404, 'That place is not on your list.');
	const times = [...new Map(found.rules.map((r) => [`${r.start_time}-${r.end_time}`, { start: r.start_time, end: r.end_time }])).values()];
	return {
		...found,
		key: event.params.key,
		today,
		lines: found.event
			? found.event.start_time && found.event.end_time
				? [{ time: timeWords(found.event.start_time, found.event.end_time), days: shortDateWords(found.event.date) }]
				: []
			: ruleLines(found.rules),
		values: found.place
			? {
					name: found.place.name,
					address: found.place.address,
					quadrant: partOfTown(found.place.quadrant) ?? found.place.quadrant,
					ward: wardOf(found.place.area),
					days: [...new Set(found.rules.map((r) => r.weekday))],
					times,
					// The repeating shifts' spots, else the next Shifts row's, else 2.
					spots: found.rules[0]?.spots ?? found.shifts[0]?.spots ?? 2
				}
			: null,
		editing: event.url.searchParams.get('edit') === '1' && appEdits(org.mode),
		/** A job opened from another page returns there (G23). */
		from: safeBack(event.url.searchParams.get('from'), `/places/${encodeURIComponent(event.params.key)}`),
		moved: appEdits(org.mode),
		/** The place flag is the app's own, so a synced group sets it too (question 13.8). */
		canFlag: canChange(org.mode)
	};
};

const back = (key: string) => `/places/${encodeURIComponent(key)}`;

export const actions: Actions = {
	change: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const times = timesFrom(form);
		const days = form.getAll('day').map(Number).filter((d) => d >= 1 && d <= 7);
		const spots = Number(form.get('spots'));
		if (!days.length || !times.length) return fail(400, { error: 'Pick at least one day and one time.' });
		if (!Number.isInteger(spots) || spots < 1 || spots > 99) return fail(400, { error: 'Pick from 1 to 99 people.' });
		const done = await changePlaceRules(getDb(), org.id, member.email, event.params.key, {
			days,
			times,
			spots,
			name: String(form.get('name') ?? ''),
			address: String(form.get('address') ?? '').trim() || null,
			quadrant: String(form.get('quadrant') ?? '').trim() || null,
			// Ward: one of the eight, or none; a form without the field leaves the Area as it is.
			ward: form.has('ward') ? wardOf(String(form.get('ward'))) : undefined
		}, todayIn(org.time_zone));
		if (!done) return fail(404, { error: 'That place is not on your list.' });
		flash(event.cookies, done.words, done.change);
		redirect(303, safeBack(form.get('from'), back(event.params.key)));
	},
	spots: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const done = await setShiftSpots(getDb(), org.id, member.email, String(form.get('shift')), Number(form.get('spots')));
		if (!done) return fail(404, { error: 'That shift is not on the schedule.' });
		if ('error' in done) return fail(400, { error: done.error });
		flash(event.cookies, done.words, done.change);
		redirect(303, safeBack(form.get('back'), back(event.params.key)));
	},
	shift: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const start = timeField(form.get('start'));
		const end = timeField(form.get('end'));
		if (!start || !end || end <= start) return fail(400, { error: 'Pick a start and an end, with the end after the start.' });
		const done = await addEventShift(getDb(), org.id, member.email, event.params.key, { start, end }, Number(form.get('spots') || 2));
		if (!done) return fail(404, { error: 'That event is not on your list.' });
		if ('error' in done) return fail(400, { error: done.error });
		flash(event.cookies, done.words, done.change);
		redirect(303, back(event.params.key));
	},
	/** "Place to be confirmed" on or off: the app's own flag, so synced and moved groups set it. */
	confirm: async (event) => {
		const { member, org } = answerer(event);
		const form = await event.request.formData();
		const done = await setPlaceToConfirm(getDb(), org.id, member.email, event.params.key, form.get('on') === '1');
		if (!done) return fail(404, { error: 'That place is not on your list.' });
		flash(event.cookies, done.words, done.change);
		redirect(303, back(event.params.key));
	},
	remove: async (event) => {
		const { member, org } = changer(event);
		const done = await archivePlace(getDb(), org.id, member.email, event.params.key, todayIn(org.time_zone));
		if (!done) return fail(404, { error: 'That place is not on your list.' });
		flash(event.cookies, done.words, done.change);
		redirect(303, '/places');
	}
};
