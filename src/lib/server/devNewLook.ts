/**
 * Seeds the made-up people, locations, shifts, bookings, Sheet log rows and
 * checks from `src/lib/server/next/madeUp.json` into VHQ 1.0's own tables for
 * `VHQ_DEV=newlook` and tests. Everything is made up; nothing touches a live
 * workbook or network service.
 */
import type { Db } from './db/client';
import * as schema from './db/schema';
import {
	COLLECT_AT_HEADER,
	COLLECTED_HEADER,
	COLLECTION_HEADER,
	DELIVERY_INSTRUCTIONS_HEADER,
	EMAILS_SENT_HEADER,
	FOR_SHIFT_HEADER,
	HANDOFF_HEADER,
	ID_HEADER,
	SCHEDULED_HEADER,
	STACK_ID_HEADER,
	TABS,
	WHO_COLLECTS_HEADER
} from '../workbook/shape';
import { addDays, zonedInstant } from '../schedule/dates';
import { checkTemplate, defaultTemplates, EMAILS, type TemplateKey } from '../schedule/templates';
import { usualDaysCell, usualTimesCell } from '../schedule/usualDays';
import { TRIAL_NOW } from './next/clock';
import madeUp from './next/madeUp.json';

const ZONE = 'America/New_York';
const ORGANIZER_EMAIL = 'maya@example.org';
const ORGANIZER_NAME = 'Maya Ellison';
const DEFAULT_RUNNER = 'Omar Haddad';
const DEFAULT_PACK = 10;
const OVERDUE_DAYS = 7;

type MadeUpData = typeof madeUp;
type RawPerson = MadeUpData['people'][number];
type RawBooking = MadeUpData['bookings'][number] & {
	blankRunner?: string;
	blankHandoff?: { where?: string; dayIdx?: number; note?: string } | null;
	sheets?: {
		wayBack: string | null;
		holder: string;
		waitingFor: string | null;
		count: number;
		confirmedAt: string | null;
		runner?: string;
		handoff?: { where?: string; dayIdx?: number; note?: string } | null;
	};
};

const DAY_TOKENS_BY_JS_DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const TIME_TOKEN_BY_PART: Record<string, string> = {
	morning: 'Morning',
	afternoon: 'Afternoon',
	evening: 'Evening'
};
const MONTH_NUM: Record<string, number> = {
	Jan: 1,
	Feb: 2,
	Mar: 3,
	Apr: 4,
	May: 5,
	Jun: 6,
	Jul: 7,
	Aug: 8,
	Sep: 9,
	Oct: 10,
	Nov: 11,
	Dec: 12
};

const cleanSpaces = (s: string) => s.replace(/\u00a0/g, ' ').trim();
const hhmm = (hour: number) => `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`;

/** Parses a mockup date label like "Wednesday evening, Jan 13" into an ISO day in 2027 (or Dec 2026). */
function parseLabelDate(label: string | null | undefined): string | null {
	if (!label) return null;
	const m = /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*[\s\u00a0]+(\d{1,2})/.exec(label);
	if (!m) return null;
	const month = MONTH_NUM[m[1]];
	const day = Number(m[2]);
	const year = month >= 11 ? 2026 : 2027;
	return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Parses a mockup label into an instant in the group's zone. */
function parseLabelInstant(label: string | null | undefined, fallbackIso: string): Date {
	const iso = parseLabelDate(label) ?? fallbackIso;
	const clock = label && /morning/i.test(label) ? '09:00' : label && /evening/i.test(label) ? '19:00' : '12:00';
	return zonedInstant(iso, clock, ZONE);
}

/** Converts mockup `canWork.times` (e.g. `['5-evening']`) into People `Usual days` and `Usual times` cells. */
function usualCells(times: readonly string[] | undefined): { days: string | null; times: string | null } {
	if (!times || times.length === 0) return { days: null, times: null };
	const days = new Set<string>();
	const parts = new Set<string>();
	for (const slot of times) {
		const [dayStr, part] = slot.split('-');
		const dayToken = DAY_TOKENS_BY_JS_DAY[Number(dayStr)];
		const timeToken = TIME_TOKEN_BY_PART[part];
		if (dayToken) days.add(dayToken);
		if (timeToken) parts.add(timeToken);
	}
	return {
		days: usualDaysCell([...days]) || null,
		times: usualTimesCell([...parts]) || null
	};
}

function personStatus(p: RawPerson): string {
	const resting = 'resting' in p ? p.resting : null;
	if (resting && resting.kind === 'uninterested') return 'Currently Uninterested';
	if (!p.talked && !p.welcomeSent) return 'Filled Out Onboard Form';
	if (p.talked && p.welcomeSent) return 'Onboard Call Done, Send Welcome';
	if (p.talked) return "Onboard Call Done, Don't Welcome";
	return 'Not Called, Send Welcome';
}

function personKey(id: string): string {
	return `trial:${id}`;
}

export async function seedNewLook(db: Db): Promise<{ org: typeof schema.org.$inferSelect; orgId: string }> {
	const [group] = await db
		.insert(schema.org)
		.values({
			name: 'Made-up Campaign',
			time_zone: ZONE,
			mode: 'synced',
			workbook_id: 'made-up-newlook',
			last_matched_at: TRIAL_NOW,
			petition_on: true,
			slug: 'made-up-newlook',
			drop_spots: [{ name: 'the campaign office', taker: ORGANIZER_EMAIL }]
		})
		.returning();

	const orgId = group.id;

	// Seed a baseline good read's column map so optional-column checks (Runner has sheets on, Stack ID) work in preview.
	const colMap = (headers: readonly string[]) => Object.fromEntries(headers.map((h, i) => [h, i]));
	await db.insert(schema.import_run).values({
		org_id: orgId,
		started_at: TRIAL_NOW,
		finished_at: TRIAL_NOW,
		ok: true,
		columns: {
			[TABS.shifts.name]: colMap([...TABS.shifts.headers, 'Start', 'End', ID_HEADER, STACK_ID_HEADER, EMAILS_SENT_HEADER]),
			[TABS.sheetLog.name]: colMap([
				'ID',
				'Circulator',
				'Sheets',
				SCHEDULED_HEADER,
				'Delivered on',
				'Who delivers',
				HANDOFF_HEADER,
				DELIVERY_INSTRUCTIONS_HEADER,
				COLLECTION_HEADER,
				COLLECTED_HEADER,
				WHO_COLLECTS_HEADER,
				COLLECT_AT_HEADER,
				'Signatures counted',
				'Signatures verified',
				'Notes',
				FOR_SHIFT_HEADER
			])
		}
	});

	await db.insert(schema.member).values([
		{ org_id: orgId, email: ORGANIZER_EMAIL, role: 'organizer', name: ORGANIZER_NAME },
		// The mockup's runner is on the campaign's team, not a volunteer.
		{ org_id: orgId, email: 'omar@example.org', role: 'organizer', name: DEFAULT_RUNNER },
		{ org_id: orgId, email: 'viewer@example.org', role: 'viewer', name: 'Viewer Example' }
	]);

	// Places (recurring locations) and Events (one-time events), mirroring Places tab parsing.
	const placeKeys = new Map<string, { kind: 'place' | 'event'; key: string }>();
	const placeRows: (typeof schema.place.$inferInsert)[] = [];
	const eventRows: (typeof schema.event.$inferInsert)[] = [];
	const ruleRows: (typeof schema.shift_rule.$inferInsert)[] = [];
	let placeRowNum = 2;

	for (const pl of madeUp.places) {
		const isEvent = pl.schedules.length > 0 && pl.schedules.every((s) => s.kind === 'once');
		if (isEvent) {
			const first = pl.schedules[0] as { dayIdx?: number; startHour: number; endHour: number };
			const last = pl.schedules[pl.schedules.length - 1] as { endHour: number };
			const key = `event:${pl.id}`;
			placeKeys.set(pl.id, { kind: 'event', key });
			eventRows.push({
				org_id: orgId,
				source_key: key,
				source_row: placeRowNum++,
				date: addDays(madeUp.today, first.dayIdx ?? 0),
				event: pl.name,
				address: pl.whereToMeet,
				area: `Ward ${pl.ward}`,
				start_time: hhmm(first.startHour),
				end_time: hhmm(last.endHour),
				priority: Boolean('priority' in pl && pl.priority),
				bookable: true,
				private: false
			});
		} else {
			const key = `place:${pl.id}`;
			placeKeys.set(pl.id, { kind: 'place', key });
			placeRows.push({
				org_id: orgId,
				source_key: key,
				source_row: placeRowNum++,
				name: pl.name,
				area: `Ward ${pl.ward}`,
				quadrant: pl.quadrant,
				address: pl.whereToMeet,
				priority: Boolean('priority' in pl && pl.priority),
				send_volunteers: true
			});
			for (const sch of pl.schedules) {
				if (sch.kind !== 'weekly') continue;
				const weekdays = 'weekdays' in sch && Array.isArray(sch.weekdays) ? sch.weekdays : [];
				for (const jsWd of weekdays) {
					const isoWd = jsWd === 0 ? 7 : jsWd;
					ruleRows.push({
						org_id: orgId,
						place_key: key,
						weekday: isoWd,
						start_time: hhmm(sch.startHour),
						end_time: hhmm(sch.endHour),
						spots: sch.spots
					});
				}
			}
		}
	}
	if (placeRows.length) await db.insert(schema.place).values(placeRows);
	if (eventRows.length) await db.insert(schema.event).values(eventRows);
	if (ruleRows.length) await db.insert(schema.shift_rule).values(ruleRows);

	// Shifts.
	const shiftById = new Map(madeUp.shifts.map((s) => [s.id, s]));
	// One Shifts row is one spot, so each spot nobody holds is an open row, which a booking fills.
	const heldByShift = new Map<string, number>();
	for (const b of madeUp.bookings) if (!b.cancelled) heldByShift.set(b.shiftId, (heldByShift.get(b.shiftId) ?? 0) + 1);
	const openRows = (sh: { id: string; spots: number }) =>
		Array.from({ length: Math.max(0, sh.spots - (heldByShift.get(sh.id) ?? 0)) }, (_, n) => `open_${sh.id}_${n + 1}`);
	const shiftRows: (typeof schema.shift.$inferInsert)[] = madeUp.shifts.map((sh, i) => {
		const target = placeKeys.get(sh.placeId);
		return {
			org_id: orgId,
			source_key: sh.id,
			source_row: 2 + i,
			place_key: target?.kind === 'place' ? target.key : null,
			event_key: target?.kind === 'event' ? target.key : null,
			date: sh.date,
			start_time: hhmm(sh.startHour),
			end_time: hhmm(sh.endHour),
			spots: sh.spots,
			open_sheet_ids: openRows(sh),
			priority: Boolean('priority' in sh && sh.priority)
		};
	});
	if (shiftRows.length) await db.insert(schema.shift).values(shiftRows);

	// People, signup answers, reminders (follow_up), and dated notes.
	const personNameById = new Map(madeUp.people.map((p) => [p.id, p.name]));
	const personRows: (typeof schema.person.$inferInsert)[] = [];
	const signupRows: (typeof schema.signup_answer.$inferInsert)[] = [];
	const followUpRows: (typeof schema.follow_up.$inferInsert)[] = [];
	const noteRows: (typeof schema.note.$inferInsert)[] = [];

	madeUp.people.forEach((p, idx) => {
		const key = personKey(p.id);
		const phoneDigits = p.phone ? p.phone.replace(/\D/g, '') : null;
		const email = p.email ? p.email.trim().toLowerCase() : null;
		const submittedOn = parseLabelDate(p.signedUpWhen) ?? madeUp.today;
		const followUp = 'followUp' in p ? p.followUp : null;
		const resting = 'resting' in p ? p.resting : null;
		const canWork = 'canWork' in p ? p.canWork : null;
		const usual = usualCells(canWork?.times);
		const orgNote = p.notes && !Array.isArray(p.notes) && typeof p.notes === 'object' && 'text' in p.notes ? p.notes : null;
		const lastContact = p.talked ? (parseLabelDate(followUp?.setOn) ?? parseLabelDate(orgNote?.on) ?? submittedOn) : null;

		personRows.push({
			org_id: orgId,
			source_key: key,
			source_row: 2 + idx,
			sheet_id: `P${String(idx + 1).padStart(4, '0')}`,
			name: p.name,
			phone: phoneDigits || null,
			email,
			status: personStatus(p),
			last_contact: lastContact,
			next_step: followUp ? cleanSpaces(followUp.reason) : null,
			priority: p.star ? '1 High' : null,
			follow_up_on: followUp ? followUp.date : null,
			away_until: resting && resting.kind === 'away' ? resting.until : null,
			wants_to_petition_near: p.wards?.length ? p.wards.map((w) => `Ward ${w}`).join(', ') : null,
			home_quadrant: p.home?.quadrant || null,
			home_address: p.home?.street || null,
			zip: p.home?.zip || null,
			notes: orgNote ? orgNote.text : null,
			usual_days: usual.days,
			usual_times: usual.times,
			source_tab: 'People',
			is_new: false,
			can_run_sheets: Boolean(p.runner),
			setup_on_file: true,
			welcome_sent: p.welcomeSent ? 'Welcome Sent' : null
		});

		signupRows.push({
			org_id: orgId,
			source_key: `signup:${p.id}`,
			source_row: 2 + idx,
			tab: 'Onboarding Form',
			person_key: key,
			name: p.name,
			email,
			phone: phoneDigits || null,
			submitted_on: submittedOn,
			came_in_by: p.signedUpHow ?? null,
			answers: p.note ? [{ question: 'Notes', answer: p.note }] : []
		});

		if (followUp) {
			const how =
				'how' in followUp && (followUp.how === 'call' || followUp.how === 'email' || followUp.how === 'text')
					? followUp.how
					: null;
			followUpRows.push({
				org_id: orgId,
				person_key: key,
				due: followUp.date,
				text: cleanSpaces(followUp.reason),
				how,
				set_on: parseLabelDate(followUp.setOn),
				done_at: null
			});
		}

		if (orgNote) {
			noteRows.push({
				org_id: orgId,
				person_key: key,
				at: parseLabelInstant(orgNote.on, submittedOn),
				by: ORGANIZER_EMAIL,
				text: orgNote.text
			});
		}
	});

	if (personRows.length) await db.insert(schema.person).values(personRows);
	if (signupRows.length) await db.insert(schema.signup_answer).values(signupRows);
	if (followUpRows.length) await db.insert(schema.follow_up).values(followUpRows);
	if (noteRows.length) await db.insert(schema.note).values(noteRows);

	// Bookings, Sheet log rows (`sheet_request` + `handoff`), `sheet_stack`, `sheet_plan`, `shift_report`.
	const runnerNameOf = (runnerId: string | undefined | null): string => {
		if (!runnerId || runnerId === 'omar') return DEFAULT_RUNNER;
		if (runnerId === 'maya') return ORGANIZER_NAME;
		return personNameById.get(runnerId) ?? DEFAULT_RUNNER;
	};
	const runnerKeyOf = (runnerId: string | undefined | null): string => {
		if (!runnerId || runnerId === 'omar') return DEFAULT_RUNNER;
		if (runnerId === 'maya') return ORGANIZER_EMAIL;
		return personNameById.has(runnerId) ? personKey(runnerId) : DEFAULT_RUNNER;
	};

	const bookingRows: (typeof schema.booking.$inferInsert)[] = [];
	const stackInserts: (typeof schema.sheet_stack.$inferInsert)[] = [];
	const requestRows: (typeof schema.sheet_request.$inferInsert)[] = [];
	const handoffRows: (typeof schema.handoff.$inferInsert)[] = [];
	const planInserts: { stackIdx: number | null; row: typeof schema.sheet_plan.$inferInsert }[] = [];
	const reportRows: (typeof schema.shift_report.$inferInsert)[] = [];
	const runRows: (typeof schema.sheet_run.$inferInsert)[] = [];

	let sheetLogRowNum = 2;
	let stackSeq = 1;

	(madeUp.bookings as RawBooking[]).forEach((b, idx) => {
		const sh = shiftById.get(b.shiftId);
		if (!sh) return;
		const pKey = personKey(b.personId);
		const pName = personNameById.get(b.personId) ?? 'Someone';
		const isOwnSheets = b.blankCarrier === 'self';
		const hasReport = b.report !== null;
		const needsSheetLogRow = !isOwnSheets || hasReport;
		const stackSheetId = needsSheetLogRow ? `S${String(stackSeq++).padStart(4, '0')}` : null;
		const reqKey = stackSheetId ? `sheetlog:${stackSheetId}` : null;

		const shiftStart = zonedInstant(sh.date, hhmm(sh.startHour), ZONE);
		const isPast = shiftStart <= TRIAL_NOW;

		let state: schema.BookingState;
		if (b.cancelled) state = 'cancelled';
		else if (b.hasSheets || b.blankCarrier !== null || isPast) state = 'confirmed';
		else state = 'booked';

		const attendance: 'showed' | 'no-show' | null = b.noShow ? 'no-show' : hasReport ? 'showed' : null;
		const bookingRowId = `SH${String(idx + 1).padStart(4, '0')}`;

		const emailChipList: string[] = [];
		if (b.bookedMsgSent) emailChipList.push('Confirmation');
		if (b.reminderSent) emailChipList.push('Day-before');
		if (b.howDidItGoSent) emailChipList.push('After-shift');

		bookingRows.push({
			org_id: orgId,
			source_key: b.id,
			source_row: 2 + idx,
			sheet_id: bookingRowId,
			person_key: pKey,
			shift_key: b.shiftId,
			state,
			with_circulator: hasReport ? b.report!.count : null,
			attendance,
			stack_sheet_id: stackSheetId,
			emails_sent: emailChipList.length > 0 ? emailChipList.join(', ') : null,
			source: 'workbook'
		});

		const deliveredDate = b.hasSheets && !isOwnSheets ? (parseLabelDate(b.blankConfirmedAt) ?? addDays(sh.date, -1)) : null;
		const giverName = !isOwnSheets && b.blankCarrier ? runnerNameOf(b.blankRunner) : null;

		const sheetsInfo = b.sheets;
		const collected = Boolean(sheetsInfo && sheetsInfo.holder === 'maya');
		const collectedDate = collected
			? (parseLabelDate(sheetsInfo?.confirmedAt) ?? parseLabelDate(b.counted?.atLabel) ?? addDays(sh.date, 1))
			: null;

		let whoPicksUp: string | null = null;
		let nextPickup: string | null = null;
		let collectWhere: string | null = null;
		let runnerHasOn: string | null = null;

		if (hasReport && sheetsInfo) {
			if (sheetsInfo.wayBack === 'self') {
				whoPicksUp = 'Volunteer drops off';
				const h = sheetsInfo.handoff;
				collectWhere = h?.where === 'office' ? 'the campaign office' : h?.note?.trim() || null;
				nextPickup = !collected && h && Number.isInteger(h.dayIdx) ? addDays(madeUp.today, h.dayIdx!) : null;
			} else if (sheetsInfo.wayBack === 'omar') {
				whoPicksUp = runnerNameOf(sheetsInfo.runner);
				// Without a typed Collection scheduled date, the workbook reader's `dueBack`
				// sets `next_pickup` to `deliveredOn + 7` until collected.
				nextPickup = !collected ? addDays(deliveredDate ?? sh.date, OVERDUE_DAYS) : null;
				if (!collected && sheetsInfo.holder === 'omar') {
					runnerHasOn = parseLabelDate(sheetsInfo.confirmedAt) ?? addDays(sh.date, 1);
					runRows.push({
						org_id: orgId,
						kind: 'pickup',
						blank: false,
						person_key: pKey,
						booking_key: b.id,
						runner: whoPicksUp,
						runner_key: null,
						date: runnerHasOn,
						where_text: collectWhere,
						sheets: sheetsInfo.count || DEFAULT_PACK,
						done_at: zonedInstant(runnerHasOn, '15:00', ZONE),
						runner_knows: true
					});
				}
			}
		}

		let stackIdx: number | null = null;
		if (stackSheetId && reqKey) {
			const logRow = sheetLogRowNum++;
			const openedAt = parseLabelInstant(b.bookedAtLabel, deliveredDate ?? sh.date);
			stackIdx = stackInserts.length;
			stackInserts.push({
				org_id: orgId,
				person_key: pKey,
				sheet_log_id: stackSheetId,
				sheets: DEFAULT_PACK,
				opened_at: openedAt,
				closed_at: collectedDate ? zonedInstant(collectedDate, '12:00', ZONE) : null
			});

			requestRows.push({
				org_id: orgId,
				source_key: reqKey,
				source_row: logRow,
				sheet_id: stackSheetId,
				person_key: pKey,
				date_asked: null,
				volunteer: pName,
				home_address: null,
				home_quadrant: null,
				zip: null,
				sheets_needed: DEFAULT_PACK,
				who_delivers: giverName,
				delivered: Boolean(deliveredDate),
				notes: isOwnSheets ? 'Own sheets' : null,
				who_picks_up: whoPicksUp,
				next_pickup: nextPickup,
				signatures_on_hand: !collected && hasReport ? b.report!.count : null,
				estimate_as_of: null
			});

			if (deliveredDate) {
				handoffRows.push({
					org_id: orgId,
					source_key: `${reqKey}:out`,
					source_row: logRow,
					person_key: pKey,
					date: deliveredDate,
					what_happened: 'Blank sheets delivered',
					volunteer: pName,
					handed_by_or_to: giverName,
					sheets: DEFAULT_PACK,
					signatures: null,
					where_text: null,
					notes: null
				});
			}

			if (collected && collectedDate) {
				const droppedOff = whoPicksUp === 'Volunteer drops off';
				handoffRows.push({
					org_id: orgId,
					source_key: `${reqKey}:back`,
					source_row: logRow,
					person_key: pKey,
					date: collectedDate,
					what_happened: droppedOff ? 'Filled sheets dropped off' : 'Filled sheets picked up',
					volunteer: pName,
					handed_by_or_to: whoPicksUp,
					sheets: sheetsInfo?.count || DEFAULT_PACK,
					signatures: b.counted ? b.counted.count : null,
					where_text: collectWhere,
					notes: null
				});
			}
		}

		// `sheet_plan`: mirrors how the app records the volunteer's sheets answer and giver.
		// For an undelivered drop-off request on a shift ahead, `answered_at` is set to TRIAL_NOW
		// so sheets delivered for an earlier shift never satisfy a later shift's request (`droppedSince`, B13).
		const answeredAt = !isPast && !b.hasSheets && !isOwnSheets ? TRIAL_NOW : parseLabelInstant(b.bookedAtLabel, deliveredDate ?? sh.date);
		const planRow: typeof schema.sheet_plan.$inferInsert = {
			org_id: orgId,
			booking_key: b.id,
			person_key: pKey,
			shift_key: b.shiftId,
			has: isOwnSheets ? 'have' : 'dropoff',
			sheets: DEFAULT_PACK,
			want_by: !isOwnSheets ? sh.date : null,
			answered_at: answeredAt,
			answered_by: `volunteer:${pKey}`,
			giver_kind: isOwnSheets ? 'own' : giverName ? 'runner' : null,
			giver: isOwnSheets ? null : giverName ? runnerKeyOf(b.blankRunner) : null,
			giver_day: !isOwnSheets && giverName ? sh.date : null,
			assigned_at: isOwnSheets || giverName ? answeredAt : null,
			assigned_by: isOwnSheets || giverName ? ORGANIZER_EMAIL : null,
			collector: whoPicksUp && whoPicksUp !== 'Volunteer drops off' ? whoPicksUp : null,
			collect_on: nextPickup
		};
		planInserts.push({ stackIdx, row: planRow });

		if (hasReport && b.report) {
			const returnHow: schema.ReportReturn | null =
				sheetsInfo?.wayBack === 'self' ? 'dropoff' : sheetsInfo?.wayBack === 'omar' ? 'pickup' : null;
			const returnWhen =
				sheetsInfo?.wayBack === 'self' && sheetsInfo.handoff && Number.isInteger(sheetsInfo.handoff.dayIdx)
					? addDays(madeUp.today, sheetsInfo.handoff.dayIdx!)
					: null;
			reportRows.push({
				org_id: orgId,
				booking_key: b.id,
				person_key: pKey,
				shift_key: b.shiftId,
				went: 'yes',
				signatures: b.report.count,
				sheets: sheetsInfo?.count || null,
				go_back: b.report.goodPlace === 'yes' || b.report.goodPlace === 'maybe' || b.report.goodPlace === 'no' ? b.report.goodPlace : null,
				return_how: returnHow,
				return_where: collectWhere,
				return_when: returnWhen,
				started_at: parseLabelInstant(b.report.atLabel, sh.date),
				finished_at: parseLabelInstant(b.report.atLabel, sh.date),
				answered_by: `volunteer:${pKey}`
			});
		}
	});

	// Standalone blank sheets given outside a shift (`madeUp.blankLog` entries with `bookingId === null`).
	for (const bl of madeUp.blankLog) {
		if (bl.bookingId !== null) continue;
		const pKey = personKey(bl.personId);
		const pName = personNameById.get(bl.personId) ?? 'Someone';
		const sheetId = `S${String(stackSeq++).padStart(4, '0')}`;
		const reqKey = `sheetlog:${sheetId}`;
		const logRow = sheetLogRowNum++;
		const outDate = addDays(madeUp.today, bl.dayIdx);
		requestRows.push({
			org_id: orgId,
			source_key: reqKey,
			source_row: logRow,
			sheet_id: sheetId,
			person_key: pKey,
			date_asked: null,
			volunteer: pName,
			sheets_needed: bl.count,
			who_delivers: ORGANIZER_NAME,
			delivered: true,
			notes: null,
			who_picks_up: null,
			next_pickup: null,
			signatures_on_hand: null,
			estimate_as_of: null
		});
		handoffRows.push({
			org_id: orgId,
			source_key: `${reqKey}:out`,
			source_row: logRow,
			person_key: pKey,
			date: outDate,
			what_happened: 'Blank sheets delivered',
			volunteer: pName,
			handed_by_or_to: ORGANIZER_NAME,
			sheets: bl.count,
			signatures: null,
			where_text: null,
			notes: null
		});
	}

	if (bookingRows.length) await db.insert(schema.booking).values(bookingRows);
	const insertedStacks = stackInserts.length ? await db.insert(schema.sheet_stack).values(stackInserts).returning() : [];
	if (requestRows.length) await db.insert(schema.sheet_request).values(requestRows);
	if (handoffRows.length) await db.insert(schema.handoff).values(handoffRows);

	const finalPlans = planInserts.map(({ stackIdx, row }) => ({
		...row,
		stack_id: stackIdx !== null ? insertedStacks[stackIdx].id : null
	}));
	if (finalPlans.length) await db.insert(schema.sheet_plan).values(finalPlans);
	if (reportRows.length) await db.insert(schema.shift_report).values(reportRows);
	if (runRows.length) await db.insert(schema.sheet_run).values(runRows);

	// Campaign signature checker results (`madeUp.checks` -> `signature_batch`).
	if (madeUp.checks.length) {
		await db.insert(schema.signature_batch).values(
			madeUp.checks.map((c) => ({
				org_id: orgId,
				date: parseLabelDate(c.atLabel) ?? addDays(madeUp.today, Math.floor(c.at / 2)),
				checked: c.checked,
				good: c.verified
			}))
		);
	}

	// Email templates: seed every known key from `defaultTemplates`, with made-up modes.
	const defaults = defaultTemplates(group.name);
	const keys = Object.keys(EMAILS) as TemplateKey[];
	const seededModes: Partial<Record<TemplateKey, 'off' | 'draft' | 'send'>> = {
		welcome: 'send',
		booked: 'send',
		'booked-scheduled': 'send',
		reminder: 'draft',
		report: 'off'
	};
	await db.insert(schema.email_template).values(
		keys.map((key, idx) => {
			const t = defaults[key];
			const c = checkTemplate(key, t);
			return {
				org_id: orgId,
				source_key: key,
				source_row: 2 + idx * 2,
				sheet_id: null,
				subject: t.subject,
				body: t.body,
				tone: c.tone,
				check: c.kind,
				mode: seededModes[key] ?? null
			};
		})
	);

	return { org: group, orgId };
}
