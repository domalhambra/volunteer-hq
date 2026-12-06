import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../../lib/server/db/client';
import * as schema from '../../../../../lib/server/db/schema';
import { HOLDS_SPOT } from '../../../../../lib/server/db/schema';
import { forOrg } from '../../../../../lib/server/db/scope';
import { fromPersonLink, linkProblem, myShifts, openSpots } from '../../../../../lib/server/app/volunteer';
import { canChange } from '../../../../../lib/server/app/mode';
import { holdsSheets, lockedWords, saveBlank, saveReport, saveWayBack, type ReportValues, type WayBack } from '../../../../../lib/server/app/report';
import { planFor } from '../../../../../lib/server/app/sheetPlan';
import { describeShiftByKey } from '../../../../../lib/server/app/schedule';
import { spotsFor } from '../../../../../lib/server/app/refill';
import { firstOf } from '../../../../../lib/server/app/signupNote';
import { dateWords, timeWords, todayIn, weekdayWords } from '../../../../../lib/schedule/dates';
import { reportNext, returnDefault, wayBackWords, type ReportStep } from '../../../../../lib/schedule/sheets';

const NOT_YOURS = 'That shift is not yours.';
const STEPS: readonly ReportStep[] = ['went', 'count', 'place', 'back', 'blank', 'thanks'];
const BUSY = ['busy', 'some', 'quiet'] as const;
const GO_BACK = ['yes', 'maybe', 'no'] as const;
const text = (v: FormDataEntryValue | string | null | undefined) => (String(v ?? '').trim() === '' ? null : String(v).trim());
const number = (v: FormDataEntryValue | null) => {
	const t = text(v);
	return t === null ? null : Number(t);
};

type Link = NonNullable<Awaited<ReturnType<typeof fromPersonLink>>>;

/** This person's own booking that holds a spot, and its shift, or null. A mirror group has no report. */
async function ownBooking(link: Link, key: string | null) {
	if (!key || !canChange(link.group.mode)) return null;
	const [booking] = await forOrg(getDb(), link.group.id).select(schema.booking, eq(schema.booking.source_key, key));
	if (!booking || booking.person_key !== link.person.source_key || !HOLDS_SPOT.includes(booking.state)) return null;
	const [shift] = await forOrg(getDb(), link.group.id).select(schema.shift, eq(schema.shift.source_key, booking.shift_key));
	return shift ? { booking, shift } : null;
}

const to = (token: string, key: string, step: ReportStep) => `/v/${token}/report?booking=${encodeURIComponent(key)}&step=${step}`;
const viewOf = (r: typeof schema.shift_report.$inferSelect | undefined) =>
	r ? { went: r.went, signatures: r.signatures, return_how: r.return_how, finished: r.finished_at !== null } : null;

export const load: PageServerLoad = async (event) => {
	const link = await fromPersonLink(getDb(), event.params.token);
	if (!link) return await linkProblem(getDb(), event.params.token);
	const { group, person } = link;
	const own = await ownBooking(link, event.url.searchParams.get('booking'));
	if (!own) error(404, canChange(group.mode) ? NOT_YOURS : 'We could not find this page.');
	const { booking, shift } = own;
	const db = getDb();
	const now = new Date();
	const scoped = forOrg(db, group.id);
	const view = await describeShiftByKey(db, group.id, shift.source_key, group.time_zone);
	if (!view) error(404, NOT_YOURS);
	const where = view.where.name;
	const base = {
		token: event.params.token,
		group: group.name,
		bookingKey: booking.source_key,
		where,
		when: `${dateWords(shift.date)}, ${timeWords(view.start, view.end)}`,
		day: weekdayWords(shift.date)
	};

	const [report] = await scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, booking.source_key));
	const locked = await lockedWords(db, group, booking, shift);
	if (locked) return { ...base, step: 'locked' as const, locked };

	const holds = await holdsSheets(db, group.id, person.source_key);
	const next = reportNext(viewOf(report), holds, group.petition_on);
	const asked = STEPS.find((s) => s === event.url.searchParams.get('step'));
	let step: ReportStep = asked ?? next;
	if (!report) step = 'went';
	else if (step === 'thanks' && next !== 'thanks') step = next;
	else if ((step === 'back' || step === 'blank') && !group.petition_on) step = 'thanks';
	const first = firstOf(person.name) || 'there';

	if (step === 'back' || step === 'blank') {
		const plan = await planFor(db, group.id, booking.source_key);
		const home = [person.home_address, person.unit].map(text).filter(Boolean).join(', ') || null;
		const members = (await scoped.select(schema.member)).sort((a, b) => a.email.localeCompare(b.email)).map((m) => ({ id: m.id, name: (m.name ?? '').trim() || m.email.split('@')[0] }));
		const spots = group.drop_spots.map((s) => s.name);
		// P3: the way back from how the sheets reached the volunteer; the sign-up "hand to the organizer" lands on the first member row.
		const def = plan?.return_how ? { how: plan.return_how, where: plan.return_where } : returnDefault({ has: plan?.has ?? null, deliver_to: plan?.deliver_to ?? null, pickup_at: plan?.pickup_at ?? null }, home);
		const pickupAddress = (def.how === 'pickup' ? def.where : null) ?? plan?.deliver_to ?? home ?? '';
		const dropRow = (name: string | null) => spots.find((s) => s.toLowerCase() === (name ?? '').trim().toLowerCase()) ?? spots[0];
		const chosen =
			def.how === 'pickup'
				? 'pickup'
				: def.how === 'dropoff'
					? spots.length ? `dropoff:${dropRow(def.where)}` : 'dropoff'
					: def.how === 'handover' && members.length
						? `member:${members[0].id}`
						: 'unsure';
		const later = (await myShifts(db, group, person.source_key, now)).find((m) => m.state !== 'cancelled' && m.shift.date >= shift.date && m.bookingKey !== booking.source_key);
		return {
			...base,
			step,
			sheetsHeld: holds,
			way: {
				chosen,
				pickupAddress,
				spots,
				members,
				keep: later ? { key: later.bookingKey, day: weekdayWords(later.shift.date) } : null
			},
			signatures: report?.signatures ?? null
		};
	}

	if (step === 'thanks') {
		const went = report?.went === 'yes';
		const sigs = report?.signatures ?? null;
		const how = report?.return_how ?? null;
		const keptShift = how === 'keep' && report?.return_where ? (await scoped.select(schema.booking, eq(schema.booking.source_key, report.return_where)))[0] : undefined;
		const [keptOn] = keptShift ? await scoped.select(schema.shift, eq(schema.shift.source_key, keptShift.shift_key)) : [];
		const keptDay = keptOn ? weekdayWords(keptOn.date) : null;
		const pickupFrom = how === 'pickup' && report?.return_where ? `We pick them up from ${report.return_where}${report.return_when ? `, ${report.return_when}` : ''}.` : null;
		const summary = !went ? null : sigs === null ? null : `${sigs === 0 ? 'No signatures' : `${sigs} ${sigs === 1 ? 'signature' : 'signatures'}`} from ${where}.`;
		const nextWords = [
			how ? wayBackWords(how, 'Your organizer plans the pickup and tells you who is coming.', report?.return_where ?? null, keptDay) : null,
			went && (sigs ?? 0) > 0 ? 'Your signatures count toward the goal once they are checked.' : null
		].filter((x): x is string => !!x);

		// Go again: what they hold ahead, or up to 3 open spots, the same place first when worth going back, then the fit rule.
		const ahead = (await myShifts(db, group, person.source_key, now)).find((m) => m.state !== 'cancelled');
		let again: { key: string; words: string }[] = [];
		if (!ahead) {
			const today = todayIn(group.time_zone, now);
			const open = await openSpots(db, group, now, 14, person.source_key);
			const fits = await spotsFor(db, group.id, person.source_key, today, group.time_zone, { days: 14, limit: 1000, now });
			const rank = (key: string) => {
				const i = fits.findIndex((f) => f.shiftKey === key);
				return i < 0 ? 1e9 : i;
			};
			const same = (s: { where: string }) => (report?.go_back === 'yes' || report?.go_back === 'maybe') && s.where === where;
			again = open
				.filter((s) => same(s) || rank(s.key) < 1e9)
				.sort((a, b) => Number(same(b)) - Number(same(a)) || rank(a.key) - rank(b.key) || a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
				.slice(0, 3)
				.map((s) => ({ key: s.key, words: `${s.where}, ${dateWords(s.date)}, ${timeWords(s.start, s.end)} · ${s.open} ${s.open === 1 ? 'spot' : 'spots'} open` }));
		}
		return {
			...base,
			step,
			first,
			went,
			summary,
			pickupFrom,
			nextWords,
			kept: how === 'keep',
			ahead: ahead ? { where: ahead.shift.where, words: `${dateWords(ahead.shift.date)}, ${timeWords(ahead.shift.start, ahead.shift.end)}` } : null,
			again,
			places: report?.places ?? ''
		};
	}

	return {
		...base,
		step,
		went: report?.went ?? null,
		signatures: report?.signatures ?? null,
		sheets: report?.sheets ?? null,
		busy: report?.busy ?? null,
		goBack: report?.go_back ?? null,
		note: report?.note ?? ''
	};
};

/** The booking for an action, or the refusal to return. */
async function actionGround(event: Parameters<Actions[string]>[0]) {
	const link = await fromPersonLink(getDb(), event.params.token);
	if (!link) error(404, 'We could not find this page.');
	const own = await ownBooking(link, event.url.searchParams.get('booking'));
	if (!own) return error(404, canChange(link.group.mode) ? NOT_YOURS : 'We could not find this page.');
	return { link, key: own.booking.source_key };
}

/** Saves one step, then goes to the step `reportNext` gives. */
async function save(event: Parameters<Actions[string]>[0], step: 'went' | 'count' | 'none' | 'place' | 'places', read: (f: FormData) => ReportValues) {
	const { link, key } = await actionGround(event);
	const form = await event.request.formData();
	const done = await saveReport(getDb(), link.group.id, `volunteer:${link.person.source_key}`, key, step, read(form));
	if (!done.ok) return fail(400, { error: done.why });
	redirect(303, to(event.params.token, key, done.next));
}

/** The way back as the form posts it: `way` is pickup, dropoff:<spot>, member:<id>, given, keep:<booking> or unsure. */
function readWayBack(f: FormData, spots: { name: string }[]): WayBack | null {
	const way = text(f.get('way'));
	if (!way) return null;
	const colon = way.indexOf(':');
	const kind = colon < 0 ? way : way.slice(0, colon);
	const rest = colon < 0 ? null : text(way.slice(colon + 1));
	const none = { where: null, when: null, whoKey: null, laterBooking: null };
	if (kind === 'pickup') return { ...none, how: 'pickup', where: text(f.get('pickup_where')), when: text(f.get('pickup_when')) };
	if (kind === 'dropoff') {
		const i = spots.findIndex((s) => s.name === rest);
		return { ...none, how: 'dropoff', where: rest, when: i < 0 ? null : text(f.get(`dropoff_when_${i}`)) };
	}
	if (kind === 'member') return { ...none, how: 'handover', whoKey: rest };
	if (kind === 'given') return { ...none, how: 'handover', where: text(f.get('given_name')) };
	if (kind === 'keep') return { ...none, how: 'keep', laterBooking: rest };
	if (kind === 'unsure') return { ...none, how: 'unsure' };
	return { ...none, how: kind as WayBack['how'] };
}

/** Saves the back or blank step, then goes to the step the saver gives. */
async function saveWay(event: Parameters<Actions[string]>[0], step: 'back' | 'blank') {
	const { link, key } = await actionGround(event);
	const form = await event.request.formData();
	const by = `volunteer:${link.person.source_key}`;
	const w = readWayBack(form, link.group.drop_spots);
	const blank = form.get('blank');
	const done =
		step === 'back'
			? w
				? await saveWayBack(getDb(), link.group.id, by, key, w)
				: { ok: false as const, why: 'Choose how the sheets get back.' }
			: await saveBlank(getDb(), link.group.id, by, key, blank === 'keep' || blank === 'give-back' || blank === 'none' ? blank : ('' as 'none'), w ?? undefined);
	if (!done.ok) return fail(400, { error: done.why });
	redirect(303, to(event.params.token, key, done.next));
}

export const actions: Actions = {
	went: (event) => save(event, 'went', (f) => ({ went: f.get('went') === 'yes' ? 'yes' : f.get('went') === 'no' ? 'no' : null })),
	count: (event) => save(event, 'count', (f) => ({ signatures: number(f.get('signatures')), sheets: number(f.get('sheets')) })),
	none: (event) => save(event, 'none', () => ({})),
	place: (event) =>
		save(event, 'place', (f) =>
			f.get('skip') !== null
				? {}
				: {
						busy: BUSY.find((b) => b === f.get('busy')) ?? null,
						goBack: GO_BACK.find((g) => g === f.get('go_back')) ?? null,
						note: text(f.get('note'))
					}
		),
	places: (event) => save(event, 'places', (f) => ({ places: text(f.get('places')) })),
	back: (event) => saveWay(event, 'back'),
	blank: (event) => saveWay(event, 'blank')
};
