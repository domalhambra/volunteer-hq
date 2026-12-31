/**
 * Shared lookups, validation, and Sheet log helpers for `/next` saves on
 * bookings, reports, and petition sheets. Never logs a cell value.
 */
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as schema from '../../db/schema';
import { HOLDS_SPOT } from '../../db/schema';
import { forOrg } from '../../db/scope';
import { parseDate } from '../../../workbook/cells';
import { todayIn } from '../../../schedule/dates';
import { flush } from '../../app/book';
import { insertTracked, updateTracked } from '../../app/history';
import { saveSheetPlanIn, type SheetAnswer } from '../../app/sheetPlan';
import { shortDayWords } from '../words';

export type Group = typeof schema.org.$inferSelect;
export type BookingRow = typeof schema.booking.$inferSelect;
export type PersonRow = typeof schema.person.$inferSelect;
export type ShiftRow = typeof schema.shift.$inferSelect;
export type PlanRow = typeof schema.sheet_plan.$inferSelect;
export type ReportRow = typeof schema.shift_report.$inferSelect;
export type StackRow = typeof schema.sheet_stack.$inferSelect;
export type RequestRow = typeof schema.sheet_request.$inferSelect;
export type HandoffRow = typeof schema.handoff.$inferSelect;

export const DEFAULT_BLANK_SHEETS = 10;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export const filled = (v: string | null | undefined): v is string => v != null && v.trim() !== '';

export const text = (v: FormDataEntryValue | null): string | null => {
	if (typeof v !== 'string') return null;
	const s = v.trim();
	return s === '' ? null : s;
};

export const truthy = (v: FormDataEntryValue | null): boolean => {
	if (typeof v !== 'string') return false;
	const s = v.trim().toLowerCase();
	return s === '1' || s === 'true' || s === 'yes' || s === 'on';
};

/** Validates an optional ISO day (`YYYY-MM-DD`). Blank uses `fallback` when given. */
export function parseDay(raw: FormDataEntryValue | null, fallback?: string): { ok: true; day: string | null } | { ok: false } {
	const s = text(raw);
	if (s === null) return { ok: true, day: fallback ?? null };
	if (!ISO_DAY.test(s)) return { ok: false };
	const [y, m, d] = s.split('-').map(Number);
	const dt = new Date(Date.UTC(y, m - 1, d));
	if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return { ok: false };
	return { ok: true, day: s };
}

/** Parses a non-negative whole integer string (exact digits, 0..99999). */
export function parseNonNegInt(raw: FormDataEntryValue | null): number | null {
	const s = text(raw);
	if (s === null || !/^\d+$/.test(s)) return null;
	const n = Number(s);
	return Number.isSafeInteger(n) && n >= 0 && n <= 99_999 ? n : null;
}

/** Parses a positive whole integer string (exact digits, 1..99999). */
export function parsePosInt(raw: FormDataEntryValue | null): number | null {
	const n = parseNonNegInt(raw);
	return n !== null && n >= 1 ? n : null;
}

/** Converts an ISO date or Excel date serial cell text into an ISO day, or null. */
export function isoFromCell(v: string | null | undefined): string | null {
	const s = (v ?? '').trim();
	if (!s) return null;
	if (ISO_DAY.test(s)) return s;
	if (/^\d+(\.\d+)?$/.test(s)) {
		const parsed = parseDate(Number(s));
		return parsed.ok ? parsed.iso : null;
	}
	return null;
}

export const homeOf = (p: Pick<PersonRow, 'home_address' | 'unit'>): string | null =>
	[p.home_address, p.unit].filter(filled).map((s) => s.trim()).join(', ') || null;

export const memberDisplayName = (m: { name: string | null; email: string }): string =>
	m.name?.trim() || m.email.split('@')[0];

export const isVolunteerPickup = (who: string | null | undefined) => (who ?? '').trim().toLowerCase() === 'volunteer picks up';
export const isVolunteerDropoff = (who: string | null | undefined) => (who ?? '').trim().toLowerCase() === 'volunteer drops off';

export type ParsedBy =
	| { kind: 'volunteer'; display: string; stored: string | null }
	| { kind: 'runner'; key: string; display: string; stored: string }
	| { kind: 'team'; email: string; display: string; stored: string }
	| { kind: 'name'; name: string; display: string; stored: string };

/**
 * Parses `by` per `saves.ts`:
 * `"runner:<person key>"`, `"team:<email>"`, `"volunteer"`, or `"name:<words>"`.
 * Runners must exist, be unarchived, marked `can_run_sheets`, and not be the volunteer.
 */
export async function parseBy(
	t: Db,
	orgId: string,
	volunteerKey: string,
	volunteerName: string,
	raw: FormDataEntryValue | null,
	direction: 'blank' | 'completed'
): Promise<{ ok: true; value: ParsedBy } | { ok: false; why: string }> {
	const s = text(raw);
	const emptyWhy =
		direction === 'blank'
			? `Choose who delivers blank sheets to ${volunteerName} or choose volunteer pickup.`
			: `Choose who collects ${volunteerName}’s completed sheets or choose volunteer drop-off.`;
	if (!s) return { ok: false, why: emptyWhy };
	if (s === 'volunteer') {
		return {
			ok: true,
			value: {
				kind: 'volunteer',
				display: direction === 'blank' ? 'Volunteer picks up' : 'Volunteer drops off',
				stored: direction === 'blank' ? null : 'Volunteer drops off'
			}
		};
	}
	const scoped = forOrg(t, orgId);
	if (s.startsWith('runner:')) {
		const key = s.slice('runner:'.length).trim();
		if (!key) return { ok: false, why: emptyWhy };
		const [runner] = await scoped.select(schema.person, eq(schema.person.source_key, key));
		if (!runner || runner.archived || !runner.can_run_sheets) {
			return { ok: false, why: 'Choose a volunteer marked as a runner.' };
		}
		if (runner.source_key === volunteerKey) {
			return { ok: false, why: `Choose another runner besides ${volunteerName}.` };
		}
		const name = runner.name?.trim() || 'Runner';
		return { ok: true, value: { kind: 'runner', key: runner.source_key, display: name, stored: runner.source_key } };
	}
	if (s.startsWith('team:')) {
		const email = s.slice('team:'.length).trim().toLowerCase();
		if (!email) return { ok: false, why: emptyWhy };
		const [member] = await scoped.select(schema.member, eq(schema.member.email, email));
		if (!member) return { ok: false, why: 'Choose a team member on the organizer list.' };
		const name = memberDisplayName(member);
		return { ok: true, value: { kind: 'team', email: member.email, display: name, stored: member.email } };
	}
	if (s.startsWith('name:')) {
		const name = s.slice('name:'.length).trim();
		if (!name) return { ok: false, why: emptyWhy };
		return { ok: true, value: { kind: 'name', name, display: name, stored: name } };
	}
	return { ok: false, why: emptyWhy };
}

export async function placeNameOf(t: Db, orgId: string, shift: ShiftRow): Promise<string> {
	const scoped = forOrg(t, orgId);
	if (shift.place_key) {
		const [p] = await scoped.select(schema.place, eq(schema.place.source_key, shift.place_key));
		return p?.name ?? 'the location';
	}
	if (shift.event_key) {
		const [e] = await scoped.select(schema.event, eq(schema.event.source_key, shift.event_key));
		return e?.event ?? 'the location';
	}
	return 'the location';
}

export type BookingContext = {
	booking: BookingRow;
	person: PersonRow;
	personName: string;
	shift: ShiftRow;
	placeName: string;
	plan: PlanRow | null;
	report: ReportRow | null;
	stack: StackRow | null;
	req: RequestRow | null;
	outHandoff: HandoffRow | null;
	backHandoff: HandoffRow | null;
};

/** Loads a booking along with its volunteer, shift, location, plan, report, stack, request, and handoffs. */
export async function loadBookingContext(t: Db, orgId: string, bookingKey: string): Promise<BookingContext | null> {
	const scoped = forOrg(t, orgId);
	const [booking] = bookingKey ? await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey)) : [];
	if (!booking) return null;
	const [[person], [shift], [plan], [report]] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.source_key, booking.person_key)),
		scoped.select(schema.shift, eq(schema.shift.source_key, booking.shift_key)),
		scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, booking.source_key)),
		scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, booking.source_key))
	]);
	if (!person || !shift) return null;
	const placeName = await placeNameOf(t, orgId, shift);

	let stack: StackRow | null = null;
	if (plan?.stack_id) {
		const [s] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id));
		stack = s ?? null;
	}
	if (!stack && filled(booking.stack_sheet_id)) {
		const [s] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.sheet_log_id, booking.stack_sheet_id.trim()));
		stack = s ?? null;
	}

	const sheetId = stack?.sheet_log_id?.trim() || booking.stack_sheet_id?.trim() || null;
	let req: RequestRow | null = null;
	if (sheetId) {
		const [r] = await scoped.select(schema.sheet_request, eq(schema.sheet_request.sheet_id, sheetId));
		req = r ?? null;
	}

	let outHandoff: HandoffRow | null = null;
	let backHandoff: HandoffRow | null = null;
	if (req) {
		const steps = await scoped.select(
			schema.handoff,
			inArray(schema.handoff.source_key, [`${req.source_key}:out`, `${req.source_key}:back`])
		);
		outHandoff = steps.find((h) => h.source_key === `${req.source_key}:out`) ?? null;
		backHandoff = steps.find((h) => h.source_key === `${req.source_key}:back`) ?? null;
	}

	return {
		booking,
		person,
		personName: person.name?.trim() || 'Volunteer',
		shift,
		placeName,
		plan: plan ?? null,
		report: report ?? null,
		stack,
		req,
		outHandoff,
		backHandoff
	};
}

/**
 * Ensures a booking has a `sheet_plan` and `sheet_stack` inside the caller's
 * transaction and `batch`, answering the sheets question automatically when
 * never answered.
 */
export async function ensureBookingStack(
	t: Db,
	org: Group,
	by: string,
	ctx: BookingContext,
	now: Date,
	batch: string,
	answer: SheetAnswer,
	sent: { queued: boolean }
): Promise<{ ok: true; stack: StackRow; plan: PlanRow; change: string | null } | { ok: false; why: string }> {
	const scoped = forOrg(t, org.id);
	let change: string | null = null;
	const note = (id: string | null | undefined) => {
		if (!change && id) change = id;
	};

	if (ctx.plan?.stack_id && ctx.stack) {
		return { ok: true, stack: ctx.stack, plan: ctx.plan, change: null };
	}

	// If the booking already carries a Sheet log Stack ID from the workbook, attach a stack to that row.
	const existingSheetId = ctx.booking.stack_sheet_id?.trim() || null;
	if (existingSheetId) {
		let stack = ctx.stack;
		if (!stack) {
			const made = await insertTracked(
				t,
				org.id,
				{ by, batch, words: `Created sheet stack for ${ctx.personName}.` },
				'sheet_stack',
				{
					person_key: ctx.person.source_key,
					sheet_log_id: existingSheetId,
					sheets: answer.sheets ?? ctx.req?.sheets_needed ?? DEFAULT_BLANK_SHEETS,
					opened_at: now
				}
			);
			stack = made.row as StackRow;
			note(made.change);
		}
		let plan = ctx.plan;
		if (!plan) {
			const made = await insertTracked(
				t,
				org.id,
				{ by, batch, words: `Answered sheets plan for ${ctx.personName}.` },
				'sheet_plan',
				{
					booking_key: ctx.booking.source_key,
					person_key: ctx.person.source_key,
					shift_key: ctx.shift.source_key,
					has: answer.has,
					sheets: answer.sheets ?? ctx.req?.sheets_needed ?? DEFAULT_BLANK_SHEETS,
					deliver_to: answer.deliverTo,
					want_by: answer.wantBy,
					pickup_at: answer.pickupAt,
					answered_at: now,
					answered_by: by,
					stack_id: stack.id
				}
			);
			plan = made.row as PlanRow;
			note(made.change);
		} else if (plan.stack_id !== stack.id) {
			const upd = await updateTracked(
				t,
				org.id,
				{ by, batch, words: `Linked ${ctx.personName}’s shift to the sheet stack.` },
				'sheet_plan',
				plan.id,
				{ stack_id: stack.id }
			);
			note(upd?.change);
			plan = { ...plan, stack_id: stack.id };
		}
		return { ok: true, stack, plan, change };
	}

	// Otherwise reuse `saveSheetPlanIn` in the same batch so one Undo reverses the whole save.
	const saved = await saveSheetPlanIn(t, org.id, by, [ctx.booking.source_key], answer, now, sent, batch);
	if (!saved.ok) return { ok: false, why: saved.why };
	note(saved.change);
	const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, ctx.booking.source_key));
	const [stack] = plan?.stack_id ? await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id)) : [];
	if (!plan || !stack) return { ok: false, why: `Could not create a sheet stack for ${ctx.personName}.` };
	return { ok: true, stack, plan, change };
}

/**
 * Lists every active shift covered by one stack (across `sheet_plan.stack_id`
 * and `booking.stack_sheet_id`), sorted chronologically, formatted as
 * `"Tuesday, Jan 12 at Elm Street Library"`.
 */
export async function stackShiftLabels(
	t: Db,
	orgId: string,
	stackId: string | null,
	sheetId: string | null,
	fallback: { booking: BookingRow; shift: ShiftRow; placeName: string }
): Promise<string[]> {
	const scoped = forOrg(t, orgId);
	const keys = new Set<string>([fallback.booking.source_key]);
	if (stackId) {
		for (const p of await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stackId))) {
			keys.add(p.booking_key);
		}
	}
	if (filled(sheetId)) {
		for (const b of await scoped.select(schema.booking, eq(schema.booking.stack_sheet_id, sheetId.trim()))) {
			keys.add(b.source_key);
		}
	}
	const bookings = (await scoped.select(schema.booking, inArray(schema.booking.source_key, [...keys]))).filter(
		(b) => HOLDS_SPOT.includes(b.state) && b.attendance !== 'no-show'
	);
	if (bookings.length <= 1) {
		return [`${shortDayWords(fallback.shift.date)} at ${fallback.placeName}`];
	}
	const shiftKeys = [...new Set(bookings.map((b) => b.shift_key))];
	const shifts = await scoped.select(schema.shift, inArray(schema.shift.source_key, shiftKeys));
	const shiftByKey = new Map(shifts.map((s) => [s.source_key, s]));
	const entries: { date: string; start: string; label: string }[] = [];
	const seenShift = new Set<string>();
	for (const b of bookings) {
		const sh = shiftByKey.get(b.shift_key);
		if (!sh || seenShift.has(sh.source_key)) continue;
		seenShift.add(sh.source_key);
		const loc = await placeNameOf(t, orgId, sh);
		entries.push({ date: sh.date, start: sh.start_time, label: `${shortDayWords(sh.date)} at ${loc}` });
	}
	entries.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
	return entries.map((e) => e.label);
}

/** True in the local made-up preview where queued writes must never be sent to any network service. */
export const isLocalPreview = (org: Pick<Group, 'workbook_id'>): boolean =>
	process.env.VHQ_DEV === 'newlook' || org.workbook_id === 'made-up-newlook';

/** Drains queued writes only when the group is real and Google credentials exist. */
export async function flushIfReady(db: Db, org: Group, now: Date): Promise<void> {
	if (isLocalPreview(org)) return;
	if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON) return;
	await flush(db, org.id, now);
}

export const todayFor = (org: Group, now: Date) => todayIn(org.time_zone, now);
