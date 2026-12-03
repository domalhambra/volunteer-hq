import { error, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { changer, flash } from '../../../lib/server/app/guard';
import { describeShiftByKey } from '../../../lib/server/app/schedule';
import { saveAfter, type AfterEntry } from '../../../lib/server/app/after';
import { readGroup } from '../../../lib/server/mirror/screens';
import { dateWords, timeWords } from '../../../lib/schedule/dates';

export const load: PageServerLoad = async (event) => {
	const { org } = changer(event);
	const group = (await readGroup(getDb(), org.id)) ?? org;
	const s = await describeShiftByKey(getDb(), org.id, event.url.searchParams.get('shift') ?? '');
	if (!s) error(404, 'That shift is not on the schedule.');
	return {
		key: s.key,
		title: `${s.where.name}, ${dateWords(s.date)}, ${timeWords(s.start, s.end)}`,
		people: s.people.map((p) => ({ key: p.bookingKey, name: p.name, attendance: p.attendance, plusOne: p.plusOne, signatures: p.signatures })),
		petition: group.petition_on
	};
};

export const actions: Actions = {
	save: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const shift = String(form.get('shift') ?? '');
		const entries: AfterEntry[] = form.getAll('booking').map((v) => {
			const k = String(v);
			const a = String(form.get(`att:${k}`) ?? '');
			const sig = String(form.get(`sig:${k}`) ?? '').trim();
			return {
				bookingKey: k,
				attendance: a === 'showed' || a === 'late' || a === 'no-show' ? a : null,
				plusOne: form.get(`plus:${k}`) === '1',
				signatures: sig === '' ? null : Math.max(0, Math.round(Number(sig))) || 0
			};
		});
		const done = await saveAfter(getDb(), org.id, member.email, shift, entries);
		flash(event.cookies, done.words, done.change);
		redirect(303, '/schedule');
	},
	skip: async (event) => {
		const { member, org } = changer(event);
		const shift = String((await event.request.formData()).get('shift') ?? '');
		const done = await saveAfter(getDb(), org.id, member.email, shift, []);
		flash(event.cookies, 'Skipped. Nothing more is asked about that shift.', done.change);
		redirect(303, '/schedule');
	}
};
