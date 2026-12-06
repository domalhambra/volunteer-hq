import { error, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { eq, inArray } from 'drizzle-orm';
import { getDb } from '../../../lib/server/db/client';
import * as schema from '../../../lib/server/db/schema';
import { forOrg } from '../../../lib/server/db/scope';
import { changer, flash } from '../../../lib/server/app/guard';
import { describeShiftByKey } from '../../../lib/server/app/schedule';
import { afterHandoffKey, afterQueue, reportSummary, saveAfter, signaturesOn, type AfterEntry } from '../../../lib/server/app/after';
import { readGroup } from '../../../lib/server/mirror/screens';
import { dateWords, timeWords, todayIn, weekdayWords } from '../../../lib/schedule/dates';
import { count } from '../../../lib/server/app/forms';
import { HANDOFF_KINDS } from '../../../lib/server/app/petition';
import { nextStopFor } from '../../../lib/server/app/pipeline';

/** Where Save goes: the oldest shift still waiting for its after-record, else the schedule. */
async function nextAfter(org: { id: string; time_zone: string }, besides: string) {
	const queue = await afterQueue(getDb(), org.id, org.time_zone, new Date());
	return queue.find((s) => s.key !== besides)?.key ?? null;
}

export const load: PageServerLoad = async (event) => {
	const { org } = changer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const s = await describeShiftByKey(db, org.id, event.url.searchParams.get('shift') ?? '', org.time_zone);
	if (!s) error(404, 'That shift is not on the schedule.');
	const queue = await afterQueue(db, org.id, org.time_zone, new Date());
	const at = queue.findIndex((x) => x.key === s.key);
	const [row] = await forOrg(db, org.id).select(schema.shift, eq(schema.shift.source_key, s.key));
	// The sheets answer saved before, from the handoff it wrote. "Still with them" writes none, so it reads as no answer.
	const saved = s.people.length
		? await forOrg(db, org.id).select(schema.handoff, inArray(schema.handoff.source_key, s.people.map((p) => afterHandoffKey(p.bookingKey))))
		: [];
	// A receipt made elsewhere (Got them, the keeper's, a Retriever from the workbook): the card says who has the sheets.
	const bookings = s.people.length
		? await forOrg(db, org.id).select(schema.booking, inArray(schema.booking.source_key, s.people.map((p) => p.bookingKey)))
		: [];
	const sheetsOf = (bookingKey: string) => {
		const h = saved.find((x) => x.source_key === afterHandoffKey(bookingKey));
		const retriever = bookings.find((b) => b.source_key === bookingKey)?.retriever?.trim() || null;
		if (!h) return { sheets: null, dropWhere: '', received: retriever };
		return h.what_happened === HANDOFF_KINDS['left-at-drop-spot'] ? { sheets: 'dropped', dropWhere: h.where_text ?? '', received: null } : { sheets: 'handed', dropWhere: '', received: null };
	};
	// The volunteer's signature collection report, above each card and filling it (8.5).
	const reports = s.people.length
		? await forOrg(db, org.id).select(schema.shift_report, inArray(schema.shift_report.booking_key, s.people.map((p) => p.bookingKey)))
		: [];
	const reportOf = (bookingKey: string) => reports.find((r) => r.booking_key === bookingKey) ?? null;
	const thisShift = s.people.reduce((n, p) => n + (p.signatures ?? 0), 0);
	const day = s.date === todayIn(org.time_zone) ? 'Today' : weekdayWords(s.date);
	return {
		/** Next in the pipeline, at the foot (Task 15). */
		nextStop: await nextStopFor(getDb(), org, 'after'),
		key: s.key,
		title: `${s.where.name}, ${dateWords(s.date)}, ${timeWords(s.start, s.end)}`,
		place: at >= 0 ? `Shift ${at + 1} of ${queue.length}` : null,
		next: await nextAfter(org, s.key),
		people: s.people.map((p) => {
			const r = reportOf(p.bookingKey);
			return {
				key: p.bookingKey,
				name: p.name,
				// The booking's own record first; the report fills what it lacks.
				attendance: p.attendance ?? (r ? (r.went === 'no' ? 'no-show' : 'showed') : null),
				plusOne: p.plusOne,
				signatures: p.signatures ?? r?.signatures ?? null,
				report: r ? reportSummary(p.name, r) : null,
				...sheetsOf(p.bookingKey)
			};
		}),
		note: row?.after_note ?? '',
		total: `This shift: ${thisShift} ${thisShift === 1 ? 'signature' : 'signatures'}. ${day} so far: ${await signaturesOn(db, org.id, s.date, org.time_zone)}.`,
		petition: group.petition_on
	};
};

const SHEETS = ['kept', 'handed', 'dropped'] as const;

export const actions: Actions = {
	save: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const shift = String(form.get('shift') ?? '');
		const entries: AfterEntry[] = form.getAll('booking').map((v) => {
			const k = String(v);
			const a = String(form.get(`att:${k}`) ?? '');
			const sig = String(form.get(`sig:${k}`) ?? '').trim();
			// A field that was never sent (petition off, or no radio chosen) leaves the handoff alone.
			const sheets = org.petition_on && form.has(`sheets:${k}`) ? String(form.get(`sheets:${k}`)) : undefined;
			return {
				bookingKey: k,
				attendance: a === 'showed' || a === 'late' || a === 'no-show' ? a : null,
				plusOne: form.get(`plus:${k}`) === '1',
				signatures: count(sig),
				sheets: sheets === undefined ? undefined : (SHEETS as readonly string[]).includes(sheets) ? (sheets as AfterEntry['sheets']) : null,
				dropWhere: String(form.get(`where:${k}`) ?? '').trim() || null
			};
		});
		const done = await saveAfter(getDb(), org.id, member.email, shift, entries, String(form.get('note') ?? ''));
		flash(event.cookies, done.words, done.change);
		const next = await nextAfter(org, shift);
		redirect(303, next ? `/after?shift=${encodeURIComponent(next)}` : '/schedule');
	},
	skip: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const shift = String(form.get('shift') ?? '');
		const note = form.get('note');
		const done = await saveAfter(getDb(), org.id, member.email, shift, [], note === null ? null : String(note));
		flash(event.cookies, 'Skipped. Nothing more is asked about that shift.', done.change);
		const next = await nextAfter(org, shift);
		redirect(303, next ? `/after?shift=${encodeURIComponent(next)}` : '/schedule');
	}
};
