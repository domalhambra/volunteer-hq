import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { dateWords, timeWords, weekdayWords } from '../../schedule/dates';
import { count } from './forms';
import { firstName } from './petition';
import { flush } from './book';
import { inGroup } from './history';
import { lockedWords, saveBlank, saveReport, saveWayBack, type ReportResult, type WayBack, type Within } from './report';

type Group = typeof schema.org.$inferSelect;

const text = (v: FormDataEntryValue | string | null | undefined) => (String(v ?? '').trim() === '' ? null : String(v).trim());
const BUSY = ['busy', 'some', 'quiet'] as const;
const GO_BACK = ['yes', 'maybe', 'no'] as const;
const NOT_THEIRS = "That shift is not one of this person's.";

/** A step's refusal, thrown so the whole entry rolls back. */
class Refused extends Error {
	constructor(readonly why: string) {
		super(why);
	}
}

/** What "Enter <first>'s report" shows for one booking: the report so far, and the choices for the way back. */
export type ReportFormData = {
	booking: string;
	/** "Sample Farmers Market, Saturday, December 6, 10 am to noon". */
	shift: string;
	/** R6: the report is read only once custody moved; the words say why. */
	locked: string | null;
	petitionOn: boolean;
	values: {
		went: 'yes' | 'no' | null;
		signatures: number | null;
		sheets: number | null;
		busy: string | null;
		goBack: string | null;
		note: string;
		/** The chosen way-back row, as the form posts it. */
		way: string;
		pickupWhere: string;
		pickupWhen: string;
		givenName: string;
	};
	spots: string[];
	members: { id: string; name: string }[];
	/** "Keep them for the shift on Tuesday": the person's next booking, when there is one. */
	keep: { key: string; day: string } | null;
};

const memberName = (m: { name: string | null; email: string }) => m.name?.trim() || m.email.split('@')[0];
const startOf = (s: typeof schema.shift.$inferSelect) => `${s.date} ${s.start_time ?? ''}`;

/** One of the person's bookings that holds a spot, with its shift, or null. */
async function theirs(db: Db, orgId: string, personKey: string, bookingKey: string) {
	const scoped = forOrg(db, orgId);
	const [booking] = bookingKey ? await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey)) : [];
	if (!booking || booking.person_key !== personKey || !HOLDS_SPOT.includes(booking.state)) return null;
	const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, booking.shift_key));
	return { booking, shift };
}

/**
 * The organizer's report form for one of the person's bookings (8.2), prefilled
 * from the report so far. Null when the booking is not theirs.
 */
export async function reportFormFor(db: Db, group: Group, personKey: string, bookingKey: string): Promise<ReportFormData | null> {
	const found = await theirs(db, group.id, personKey, bookingKey);
	if (!found) return null;
	const { booking, shift } = found;
	const scoped = forOrg(db, group.id);
	const [[report], [person], [plan], memberRows, mine] = await Promise.all([
		scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, bookingKey)),
		scoped.select(schema.person, eq(schema.person.source_key, personKey)),
		scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookingKey)),
		scoped.select(schema.member),
		scoped.select(schema.booking, eq(schema.booking.person_key, personKey))
	]);
	const place = shift?.place_key
		? (await scoped.select(schema.place, eq(schema.place.source_key, shift.place_key)))[0]?.name
		: shift?.event_key
			? (await scoped.select(schema.event, eq(schema.event.source_key, shift.event_key)))[0]?.event
			: null;
	const members = memberRows.sort((a, b) => a.email.localeCompare(b.email)).map((m) => ({ id: m.id, name: memberName(m) }));
	const spots = group.drop_spots.map((s) => s.name);
	// The next booking after this shift that holds a spot: "keep them for that shift" (R4).
	const others = mine.filter((b) => HOLDS_SPOT.includes(b.state) && b.source_key !== bookingKey);
	const shifts = others.length ? await scoped.select(schema.shift) : [];
	const later = shift
		? others
				.flatMap((b) => {
					const s = shifts.find((x) => x.source_key === b.shift_key);
					return s && startOf(s) > startOf(shift) ? [{ key: b.source_key, s }] : [];
				})
				.sort((a, b) => startOf(a.s).localeCompare(startOf(b.s)))[0]
		: undefined;
	const home = [person?.home_address, person?.unit].map(text).filter(Boolean).join(', ');
	const how = report?.return_how ?? null;
	const zero = report?.went === 'no' || report?.signatures === 0;
	const way =
		how === 'pickup'
			? 'pickup'
			: how === 'dropoff'
				? `dropoff:${report!.return_where}`
				: how === 'handover'
					? report!.return_who_key && members.some((m) => m.id === report!.return_who_key)
						? `member:${report!.return_who_key}`
						: 'given'
					: how === 'keep'
						? zero
							? 'blank-keep'
							: `keep:${report!.return_where}`
						: how === 'none'
							? 'blank-none'
							: how === 'unsure'
								? 'unsure'
								: '';
	return {
		booking: bookingKey,
		shift: shift
			? `${place ?? 'The shift'}, ${dateWords(shift.date)}${shift.start_time && shift.end_time ? `, ${timeWords(shift.start_time, shift.end_time)}` : ''}`
			: 'The shift',
		locked: await lockedWords(db, group, booking, shift),
		petitionOn: group.petition_on,
		values: {
			went: report?.went ?? null,
			signatures: report?.signatures ?? null,
			sheets: report?.sheets ?? null,
			busy: report?.busy ?? null,
			goBack: report?.go_back ?? null,
			note: report?.note ?? '',
			way,
			pickupWhere: (how === 'pickup' ? report?.return_where : null) ?? plan?.deliver_to ?? home,
			pickupWhen: (how === 'pickup' ? report?.return_when : null) ?? '',
			givenName: how === 'handover' && way === 'given' ? (report?.return_where ?? '') : ''
		},
		spots,
		members,
		keep: later ? { key: later.key, day: weekdayWords(later.s.date) } : null
	};
}

/**
 * The way back as the form posts it: `way` is pickup, dropoff:<spot>,
 * member:<id>, given, keep:<booking> or unsure. The blank-sheet answers
 * (blank-keep, blank-none) are read by `enterReport`.
 */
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
	return null;
}

/**
 * "Enter <first>'s report" (8.2): the organizer saves the whole report in one
 * form, through the volunteer's own steps (`saveReport`, then `saveWayBack` for
 * signatures or `saveBlank` for none), with the member as author. Each step
 * checks as it does for the volunteer: mirror, a booking that holds no spot,
 * and custody that moved (R6) are refused. The steps run in one transaction
 * under the group's lock, so a refusal part way saves nothing, and the
 * workbook writes go once it commits. Never a handoff or a receipt (P1).
 */
export async function enterReport(db: Db, group: Group, by: string, personKey: string, form: FormData): Promise<{ ok: true; words: string } | { ok: false; why: string }> {
	const key = text(form.get('booking')) ?? '';
	const found = await theirs(db, group.id, personKey, key);
	if (!found) return { ok: false, why: NOT_THEIRS };
	const went = form.get('went') === 'yes' ? 'yes' : form.get('went') === 'no' ? 'no' : null;
	if (!went) return { ok: false, why: 'Choose whether they went.' };
	// Each step runs in this transaction; `within.t` is set once it opens.
	const within: Within = { t: db, queued: false };
	const steps: (() => Promise<ReportResult>)[] = [() => saveReport(db, group.id, by, key, 'went', { went }, { within })];
	let signatures: number | null = null;
	if (went === 'yes') {
		const typed = text(form.get('signatures'));
		signatures = typed === null ? null : count(typed);
		if (signatures === null || String(signatures) !== typed) return { ok: false, why: 'Type a number of signatures.' };
		const sheetsTyped = text(form.get('sheets'));
		const sheets = sheetsTyped === null ? null : count(sheetsTyped);
		if (sheetsTyped !== null && String(sheets) !== sheetsTyped) return { ok: false, why: 'Type a number of sheets.' };
		const n = signatures;
		steps.push(() => (n === 0 ? saveReport(db, group.id, by, key, 'none', {}, { within }) : saveReport(db, group.id, by, key, 'count', { signatures: n, sheets }, { within })));
		steps.push(() =>
			saveReport(db, group.id, by, key, 'place', {
				busy: BUSY.find((b) => b === form.get('busy')) ?? null,
				goBack: GO_BACK.find((g) => g === form.get('go_back')) ?? null,
				note: text(form.get('note'))
			}, { within })
		);
	}
	if (group.petition_on) {
		const way = text(form.get('way'));
		const zero = went === 'no' || signatures === 0;
		if (zero && (way === 'blank-keep' || way === 'blank-none')) steps.push(() => saveBlank(db, group.id, by, key, way === 'blank-keep' ? 'keep' : 'none', undefined, { within }));
		else if (way === 'blank-keep' || way === 'blank-none') return { ok: false, why: 'Choose how the signed sheets get back.' };
		else {
			const w = readWayBack(form, group.drop_spots);
			if (w && zero) steps.push(() => saveBlank(db, group.id, by, key, 'give-back', w, { within }));
			else if (w) steps.push(() => saveWayBack(db, group.id, by, key, w, { within }));
		}
	}
	try {
		await inGroup(db, group.id, async (t) => {
			within.t = t;
			for (const step of steps) {
				const done = await step();
				if (!done.ok) throw new Refused(done.why);
			}
		});
	} catch (e) {
		if (e instanceof Refused) return { ok: false, why: e.why };
		throw e;
	}
	if (within.queued) await flush(db, group.id, new Date());
	const [person] = await forOrg(db, group.id).select(schema.person, eq(schema.person.source_key, personKey));
	return { ok: true, words: `Saved. ${firstName(person?.name)}'s report is in.` };
}
