import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { SaveName, Saved } from '../../../next/saves';
import type { SaveRun } from './index';
import * as schema from '../../db/schema';
import { HOLDS_SPOT } from '../../db/schema';
import { forOrg } from '../../db/scope';
import { COLLECT_AT_HEADER, COLLECTED_HEADER, COLLECTION_HEADER, HANDOFF_HEADER, ID_HEADER, WHO_COLLECTS_HEADER } from '../../../workbook/shape';
import { norm } from '../../../workbook/keys';
import { isLiveRun, isSignedPickup, nothingToBring } from '../../../schedule/custody';
import { sheetsOutFrom } from '../../../schedule/handoffs';
import { answer, placePerson } from '../../app/book';
import { inGroup, insertTracked, newBatch, updateTracked } from '../../app/history';
import { appEdits, canChange, writesWorkbook } from '../../app/mode';
import { HANDOFF_KINDS, logDelivered, receiveSigned, recordCheck } from '../../app/petition';
import { lockedWords, nameCollector } from '../../app/report';
import { saveSheetPlanIn } from '../../app/sheetPlan';
import { knownCell, lastAppValue, queueOwnRow, same, SHEET_LOG_TAB, STATUS_OVER } from '../../sync/outbox';
import { linkToOpenStack, queuePlanCells } from '../../sync/planCells';
import { rowIdOf } from '../../sync/shiftCells';
import { BLANK_HANDOFF_DATE_HEADER, queueSheetLog, syncStack } from '../../sync/sheetLog';
import { statusKey } from '../../../workbook/cells';
import { blankSheetsCountWords, joinNames, possessive, shiftWhenWords, shortDayWords, signaturesCountWords } from '../words';
import {
	DEFAULT_BLANK_SHEETS,
	ensureBookingStack,
	filled,
	flushIfReady,
	homeOf,
	isoFromCell,
	isVolunteerDropoff,
	loadBookingContext,
	memberDisplayName,
	parseBy,
	parseDay,
	parseNonNegInt,
	parsePosInt,
	placeNameOf,
	stackShiftLabels,
	text,
	todayFor,
	truthy
} from './sheetHelpers';

const READ_ONLY_WHY = 'Not saved. Make changes directly in the spreadsheet while the group is read-only.';

/** Rewords a `placePerson` refusal into plain `/next` words (full name, weekday, location, no banned words). */
async function rewordBookRefusal(
	db: Parameters<SaveRun>[0]['db'],
	org: Parameters<SaveRun>[0]['org'],
	personKey: string,
	shiftKey: string,
	rawWhy: string
): Promise<string> {
	const scoped = forOrg(db, org.id);
	const [[person], [shift]] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.source_key, personKey)),
		scoped.select(schema.shift, eq(schema.shift.source_key, shiftKey))
	]);
	const name = person?.name?.trim() || 'That volunteer';
	const loc = shift ? await placeNameOf(db, org.id, shift) : 'the location';
	const when = shift ? shiftWhenWords(shift.date, shift.start_time, shift.end_time) : 'that time';
	if (/already on/i.test(rawWhy)) return `${name} is already booked for ${when} at ${loc}.`;
	if (/full|every spot|just taken/i.test(rawWhy)) return `${when} at ${loc} is full. Every spot is taken.`;
	if (/already started/i.test(rawWhy)) return `The shift on ${when} at ${loc} has already started.`;
	if (/overlaps/i.test(rawWhy)) return `${name} already has another shift overlapping ${when} at ${loc}. Choose another time.`;
	if (/onboarding/i.test(rawWhy)) return `${name} must complete the Onboarding form before booking a shift.`;
	if (/not on your list/i.test(rawWhy)) return 'Choose a volunteer on the list.';
	if (/not on the schedule/i.test(rawWhy)) return 'Choose a shift on the schedule.';
	return rawWhy.replace(/\bthis\b/gi, 'that').replace(/\bit\b/gi, 'the shift');
}

const book: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };
	const personKey = text(form.get('person'));
	const shiftKey = text(form.get('shift'));
	// '1' has, '0' needs. Left out, the records decide: sheets already given are sheets in hand.
	const answered = text(form.get('hasSheets'));
	const hasSheets = truthy(form.get('hasSheets'));
	if (!personKey) return { ok: false, why: 'Choose a volunteer before booking a shift.' };
	if (!shiftKey) return { ok: false, why: 'Choose a shift before booking.' };

	const scoped = forOrg(db, org.id);
	const [[person], [shift], existingBookings] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.source_key, personKey)),
		scoped.select(schema.shift, eq(schema.shift.source_key, shiftKey)),
		scoped.select(schema.booking, and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey)))
	]);
	if (!person || person.archived) return { ok: false, why: 'Choose a volunteer on the list.' };
	if (!shift) return { ok: false, why: 'Choose a shift on the schedule.' };
	const name = person.name?.trim() || 'Volunteer';
	const placeName = await placeNameOf(db, org.id, shift);
	const when = shiftWhenWords(shift.date, shift.start_time, shift.end_time);
	// The Sheet log keeps one open stack for a volunteer, so sheets still out count for the next shift.
	const sheetsOut = sheetsOutFrom(await scoped.select(schema.handoff, eq(schema.handoff.person_key, personKey)));
	const booked = `Booked ${name} for ${when} at ${placeName}`;
	const words = hasSheets
		? `${booked} with blank sheets already in hand.`
		: answered !== null && sheetsOut > 0
			? `${booked}. The Sheet log already lists ${blankSheetsCountWords(sheetsOut)} with ${name}, so no delivery is planned.`
			: `${booked}.`;

	// Idempotency: pressing Book twice for the same person and shift leaves one booking and one write.
	const active = existingBookings.find((b) => HOLDS_SPOT.includes(b.state));
	if (active) return { ok: true, words };

	const batch = newBatch();
	const placed = await placePerson(db, org.id, org.time_zone, {
		personKey,
		shiftKey,
		source: 'organizer',
		by,
		now,
		batch,
		hasSheets
	});
	if (!placed.ok) {
		return { ok: false, why: await rewordBookRefusal(db, org, personKey, shiftKey, placed.why) };
	}

	if (hasSheets) {
		const sent = { queued: false };
		await inGroup(db, org.id, async (t) => {
			const res = await saveSheetPlanIn(
				t,
				org.id,
				by,
				[placed.bookingKey],
				{ has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null },
				now,
				sent,
				batch
			);
			if (!res.ok) return;
			const [plan] = await forOrg(t, org.id).select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, placed.bookingKey));
			if (plan) {
				await updateTracked(
					t,
					org.id,
					{ by, batch, words: `${name} already has blank sheets.` },
					'sheet_plan',
					plan.id,
					{ giver_kind: 'own', giver: null, assigned_at: now, assigned_by: by }
				);
			}
		});
		if (sent.queued) await flushIfReady(db, org, now);
	}

	return { ok: true, words, change: placed.change };
};

const cancelBooking: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };
	const bookingKey = text(form.get('booking'));
	if (!bookingKey) return { ok: false, why: 'Choose a booking to cancel.' };

	const ctx = await loadBookingContext(db, org.id, bookingKey);
	if (!ctx) return { ok: false, why: 'That booking is not on the schedule.' };
	const when = shiftWhenWords(ctx.shift.date, ctx.shift.start_time, ctx.shift.end_time);
	const words = `Cancelled ${possessive(ctx.personName)} shift on ${when} at ${ctx.placeName}.`;

	// Idempotency: a second press on an already cancelled booking queues nothing new.
	if (ctx.booking.state === 'cancelled') return { ok: true, words };

	// Never overwrite a hand-typed non-held Status on Shifts (e.g., Went, No-show, Rescheduled).
	if (writesWorkbook(org.mode)) {
		const rowId = rowIdOf(ctx.booking);
		if (rowId) {
			const knownStatus = await knownCell(db, org.id, 'Shifts', rowId, 'Status');
			if (filled(knownStatus) && !STATUS_OVER.includes(statusKey(knownStatus))) {
				const last = await lastAppValue(db, org.id, 'Shifts', rowId, 'Status');
				if (last === null || !same(knownStatus, last)) {
					return {
						ok: false,
						why: `Not saved. The spreadsheet already lists Status as ${knownStatus.trim()} for ${possessive(ctx.personName)} shift on ${when}.`
					};
				}
			}
		}
	}

	const res = await answer(db, org.id, org.time_zone, bookingKey, 'remove', { by, as: 'organizer' }, now);
	if (!res.ok) {
		if (/already started/i.test(res.why)) {
			return { ok: false, why: `The shift on ${when} at ${ctx.placeName} has already started.` };
		}
		return { ok: false, why: res.why.replace(/\bthis\b/gi, 'that').replace(/\bhere\b/gi, 'in the app').replace(/\bthey\b/gi, ctx.personName) };
	}

	if (writesWorkbook(org.mode)) {
		const rowId = rowIdOf(ctx.booking);
		if (rowId) {
			const shiftWrites = await forOrg(db, org.id).select(schema.sheet_write, eq(schema.sheet_write.tab, 'Shifts'));
			const matching = shiftWrites.filter(
				(w) =>
					(w.kind === 'update' && w.sheet_id === rowId && w.cells.Status === 'Cancelled') ||
					(w.kind === 'append' && w.expect?.[ID_HEADER] === rowId && w.expect?.Status === 'Cancelled')
			);
			const tried = matching.some(
				(w) => w.written_at !== null || w.tries > 0 || w.next_try_at !== null || w.held_at !== null || w.given_up_at !== null
			);
			if (tried) {
				return {
					ok: true,
					words: `${words} To put ${ctx.personName} back on the shift, book ${ctx.personName} again.`
				};
			}
		}
	}

	return { ok: true, words, change: res.change };
};

const planBlank: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };
	const bookingKey = text(form.get('booking'));
	if (!bookingKey) return { ok: false, why: 'Choose a booking before planning blank sheets.' };
	const dayParsed = parseDay(form.get('day'));
	if (!dayParsed.ok) return { ok: false, why: 'Choose a valid handoff date for blank sheets.' };
	const day = dayParsed.day;
	const rawSheets = text(form.get('sheets'));
	const parsedSheets = rawSheets === null ? null : parsePosInt(form.get('sheets'));
	if (rawSheets !== null && parsedSheets === null) return { ok: false, why: 'Enter a whole number of blank sheets.' };
	const where = text(form.get('where'));

	const sent = { queued: false };
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const ctx = await loadBookingContext(t, org.id, bookingKey);
		if (!ctx || !HOLDS_SPOT.includes(ctx.booking.state)) {
			return { ok: false, why: 'Choose an active booking before planning blank sheets.' };
		}

		const byParsed = await parseBy(t, org.id, ctx.person.source_key, ctx.personName, form.get('by'), 'blank');
		if (!byParsed.ok) return byParsed;
		const carrier = byParsed.value;

		const sheetIdBefore = ctx.stack?.sheet_log_id?.trim() || ctx.booking.stack_sheet_id?.trim() || null;
		const knownDelivered =
			writesWorkbook(org.mode) && sheetIdBefore
				? await knownCell(t, org.id, SHEET_LOG_TAB, sheetIdBefore, 'Delivered on')
				: '';
		if (ctx.outHandoff || ctx.req?.delivered || filled(knownDelivered)) {
			return { ok: false, why: `${ctx.personName} already received blank sheets.` };
		}

		const sheetsCount = parsedSheets ?? ctx.plan?.sheets ?? ctx.stack?.sheets ?? ctx.req?.sheets_needed ?? DEFAULT_BLANK_SHEETS;
		const has: 'pickup' | 'dropoff' = carrier.kind === 'volunteer' ? 'pickup' : 'dropoff';
		const spotMatch =
			carrier.kind === 'volunteer' && where
				? (org.drop_spots ?? []).find((s) => s.name.trim().toLowerCase() === where.toLowerCase())
				: undefined;
		const giverKind: schema.GiverKind | null =
			carrier.kind === 'volunteer'
				? spotMatch
					? 'spot'
					: null
				: carrier.kind === 'team'
					? 'member'
					: 'runner';
		const giverStored: string | null =
			carrier.kind === 'volunteer' ? (spotMatch ? spotMatch.name : null) : carrier.stored;
		const deliverTo = has === 'dropoff' ? where : null;
		const pickupAt = has === 'pickup' ? where : null;

		const words =
			carrier.kind === 'volunteer'
				? `${ctx.personName} will pick up ${blankSheetsCountWords(sheetsCount)}${where ? ` at ${where}` : ''}${day ? ` on ${shortDayWords(day)}` : ''}.`
				: `${carrier.display} will deliver ${blankSheetsCountWords(sheetsCount)} to ${ctx.personName}${where ? ` at ${where}` : ''}${day ? ` on ${shortDayWords(day)}` : ''}.`;

		// Idempotency check: same plan + same cells already queued or in sheet -> no second write.
		const planMatches =
			ctx.plan !== null &&
			ctx.plan.has === has &&
			ctx.plan.sheets === sheetsCount &&
			ctx.plan.giver_kind === giverKind &&
			ctx.plan.giver === giverStored &&
			(ctx.plan.giver_day ?? null) === day &&
			(ctx.plan.deliver_to ?? null) === deliverTo &&
			(ctx.plan.pickup_at ?? null) === pickupAt &&
			ctx.plan.assigned_at !== null;
		if (planMatches) {
			if (!writesWorkbook(org.mode)) return { ok: true, words };
			if (sheetIdBefore) {
				const curWho = await knownCell(t, org.id, SHEET_LOG_TAB, sheetIdBefore, 'Who delivers');
				const curSched = day ? await knownCell(t, org.id, SHEET_LOG_TAB, sheetIdBefore, BLANK_HANDOFF_DATE_HEADER) : '';
				if (same(curWho, carrier.display) && (!day || same(curSched, day))) {
					return { ok: true, words };
				}
			}
		}

		const batch = newBatch();
		let change: string | null = null;
		const note = (id: string | null | undefined) => {
			if (!change && id) change = id;
		};

		// Answer the sheets question automatically if never answered, or update the answer in the same batch.
		const answer: Parameters<typeof saveSheetPlanIn>[4] = {
			has,
			sheets: sheetsCount,
			deliverTo,
			wantBy: day ?? ctx.shift.date,
			pickupAt,
			...(has === 'dropoff' && !deliverTo ? { addressLater: true as const } : {})
		};
		const ensured = await ensureBookingStack(t, org, by, ctx, now, batch, answer, sent);
		if (!ensured.ok) return ensured;
		note(ensured.change);

		const scoped = forOrg(t, org.id);
		const stackId = ensured.stack.id;
		const needAnswerUpdate =
			ensured.plan.has !== has ||
			ensured.plan.sheets !== sheetsCount ||
			(ensured.plan.deliver_to ?? null) !== deliverTo ||
			(ensured.plan.pickup_at ?? null) !== pickupAt ||
			(ensured.plan.want_by ?? null) !== (day ?? ctx.shift.date);
		if (needAnswerUpdate) {
			const res = await saveSheetPlanIn(t, org.id, by, [bookingKey], answer, now, sent, batch);
			if (!res.ok) return { ok: false, why: res.why };
			note(res.change);
		}

		const plansOnStack = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stackId));
		for (const p of plansOnStack) {
			const upd = await updateTracked(
				t,
				org.id,
				{ by, batch, words },
				'sheet_plan',
				p.id,
				{
					assigned_at: now,
					assigned_by: by,
					giver_kind: giverKind,
					giver: giverStored,
					giver_day: day,
					...(p.booking_key === bookingKey ? { has, sheets: sheetsCount, deliver_to: deliverTo, pickup_at: pickupAt } : {})
				}
			);
			note(upd?.change);
		}

		let keptTyped = false;
		if (writesWorkbook(org.mode)) {
			const syncRes = await syncStack(t, org.id, stackId);
			if (syncRes && (syncRes.queued.length > 0 || syncRes.shiftsQueued)) sent.queued = true;
			if (syncRes?.skipped.some((s) => s.why === 'typed-by-hand')) keptTyped = true;

			if (day) {
				const schedRes = await queueSheetLog(
					t,
					org.id,
					stackId,
					{ [BLANK_HANDOFF_DATE_HEADER]: day },
					{ allowScheduled: true }
				);
				if (schedRes.queued.length > 0) sent.queued = true;
				if (schedRes.skipped.some((s) => s.why === 'typed-by-hand')) keptTyped = true;
			}

			const [afterStack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, stackId));
			const finalSheetId = afterStack?.sheet_log_id?.trim() || null;
			if (finalSheetId) {
				const [reqRow] = await scoped.select(schema.sheet_request, eq(schema.sheet_request.sheet_id, finalSheetId));
				const whoSkipped = Boolean(syncRes?.skipped.some((s) => s.header === 'Who delivers' && s.why === 'typed-by-hand'));
				if (reqRow && !whoSkipped) {
					const upd = await updateTracked(
						t,
						org.id,
						{ by, batch, words },
						'sheet_request',
						reqRow.source_key,
						{ who_delivers: carrier.display, sheets_needed: sheetsCount }
					);
					note(upd?.change);
				}
			}
			if ((await queuePlanCells(t, org.id, bookingKey)).length > 0) sent.queued = true;
		}

		const finalWords = keptTyped ? `${words} A cell typed by hand in the spreadsheet stays as typed.` : words;
		return { ok: true, words: finalWords, ...(change ? { change } : {}) };
	});
	if (sent.queued) await flushIfReady(db, org, now);
	return result;
};

const blankReceived: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };
	const bookingKey = text(form.get('booking'));
	if (!bookingKey) return { ok: false, why: 'Choose a booking before confirming blank sheets.' };
	const dayParsed = parseDay(form.get('day'), todayFor(org, now));
	if (!dayParsed.ok || !dayParsed.day) return { ok: false, why: 'Choose a valid delivery date for blank sheets.' };
	const day = dayParsed.day;

	const sent = { queued: false };
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const ctx = await loadBookingContext(t, org.id, bookingKey);
		if (!ctx || !HOLDS_SPOT.includes(ctx.booking.state)) {
			return { ok: false, why: 'Choose an active booking before confirming blank sheets.' };
		}

		const count = ctx.req?.sheets_needed ?? ctx.plan?.sheets ?? ctx.stack?.sheets ?? DEFAULT_BLANK_SHEETS;
		const sheetIdBefore = ctx.stack?.sheet_log_id?.trim() || ctx.booking.stack_sheet_id?.trim() || null;

		if (writesWorkbook(org.mode) && sheetIdBefore) {
			const knownDelivered = await knownCell(t, org.id, SHEET_LOG_TAB, sheetIdBefore, 'Delivered on');
			if (filled(knownDelivered)) {
				const last = await lastAppValue(t, org.id, SHEET_LOG_TAB, sheetIdBefore, 'Delivered on');
				const existingDay = isoFromCell(knownDelivered);
				if (last === null || !same(knownDelivered, last)) {
					return {
						ok: false,
						why: existingDay
							? `${ctx.personName}’s blank sheets were already marked delivered on ${shortDayWords(existingDay)} in the spreadsheet.`
							: `${ctx.personName}’s blank sheets were already marked delivered in the spreadsheet.`
					};
				}
				if (same(knownDelivered, day) && ctx.outHandoff) {
					return { ok: true, words: `${ctx.personName} received ${blankSheetsCountWords(count)} on ${shortDayWords(day)}.` };
				}
			}
		} else if (!writesWorkbook(org.mode) && ctx.outHandoff) {
			return {
				ok: true,
				words: `${ctx.personName} received ${blankSheetsCountWords(count)} on ${shortDayWords(ctx.outHandoff.date)}.`
			};
		}

		const batch = newBatch();
		let change: string | null = null;
		const note = (id: string | null | undefined) => {
			if (!change && id) change = id;
		};
		const words = `${ctx.personName} received ${blankSheetsCountWords(count)} on ${shortDayWords(day)}.`;

		const ensured = await ensureBookingStack(
			t,
			org,
			by,
			ctx,
			now,
			batch,
			{ has: 'dropoff', sheets: count, deliverTo: null, wantBy: ctx.shift.date, pickupAt: null, addressLater: true },
			sent
		);
		if (!ensured.ok) return ensured;
		note(ensured.change);

		const scoped = forOrg(t, org.id);
		const stack = ensured.stack;

		if (writesWorkbook(org.mode)) {
			const needsClaim = !stack.sheet_log_id;
			const cells = needsClaim
				? { Circulator: ctx.personName, Sheets: String(count), 'Delivered on': day }
				: { 'Delivered on': day };
			const q = await queueSheetLog(t, org.id, stack.id, cells);
			if (q.skipped.some((s) => s.header === 'Delivered on' && s.why === 'typed-by-hand')) {
				const known = q.sheetId ? await knownCell(t, org.id, SHEET_LOG_TAB, q.sheetId, 'Delivered on') : '';
				const existingDay = isoFromCell(known);
				return {
					ok: false,
					why: existingDay
						? `${ctx.personName}’s blank sheets were already marked delivered on ${shortDayWords(existingDay)} in the spreadsheet.`
						: `${ctx.personName}’s blank sheets were already marked delivered in the spreadsheet.`
				};
			}
			if (q.queued.length > 0) sent.queued = true;
			const sheetId = q.sheetId;
			if (!sheetId) return { ok: false, why: `Could not link a Sheet log row for ${ctx.personName}.` };

			const reqKey = `sheetlog:${sheetId}`;
			const [existingReq] = await scoped.select(schema.sheet_request, eq(schema.sheet_request.sheet_id, sheetId));
			const whoDelivers = existingReq?.who_delivers ?? (ensured.plan.has === 'pickup' ? 'Volunteer picks up' : null);
			if (existingReq) {
				if (!existingReq.delivered) {
					const upd = await updateTracked(
						t,
						org.id,
						{ by, batch, words },
						'sheet_request',
						existingReq.source_key,
						{ delivered: true }
					);
					note(upd?.change);
				}
			} else {
				const madeReq = await insertTracked(
					t,
					org.id,
					{ by, batch, words },
					'sheet_request',
					{
						source_key: reqKey,
						source_row: 0,
						sheet_id: sheetId,
						person_key: ctx.person.source_key,
						volunteer: ctx.personName,
						sheets_needed: count,
						who_delivers: whoDelivers,
						delivered: true
					}
				);
				note(madeReq.change);
			}

			const outKey = `${existingReq?.source_key ?? reqKey}:out`;
			const [existingOut] = await scoped.select(schema.handoff, eq(schema.handoff.source_key, outKey));
			if (existingOut) {
				const upd = await updateTracked(t, org.id, { by, batch, words }, 'handoff', outKey, { date: day });
				note(upd?.change);
			} else {
				const madeOut = await insertTracked(t, org.id, { by, batch, words }, 'handoff', {
					source_key: outKey,
					source_row: 0,
					person_key: ctx.person.source_key,
					date: day,
					what_happened: HANDOFF_KINDS['dropped-off'],
					volunteer: ctx.personName,
					handed_by_or_to: whoDelivers,
					sheets: count,
					signatures: null,
					where_text: ensured.plan.deliver_to ?? ensured.plan.pickup_at ?? null,
					notes: null
				});
				note(madeOut.change);
			}
			if ((await queuePlanCells(t, org.id, bookingKey)).length > 0) sent.queued = true;
		} else if (appEdits(org.mode)) {
			const runs = await scoped.select(
				schema.sheet_run,
				and(eq(schema.sheet_run.person_key, ctx.person.source_key), eq(schema.sheet_run.kind, 'delivery'), isNull(schema.sheet_run.done_at))
			);
			const openDelivery = runs.find((r) => !r.flag);
			if (openDelivery) {
				note(await logDelivered(t, org.id, by, openDelivery.id, batch));
			} else {
				const madeOut = await insertTracked(t, org.id, { by, batch, words }, 'handoff', {
					source_key: `app:out:${bookingKey}`,
					source_row: 0,
					person_key: ctx.person.source_key,
					date: day,
					what_happened: HANDOFF_KINDS['dropped-off'],
					volunteer: ctx.personName,
					handed_by_or_to: null,
					sheets: count,
					signatures: null,
					where_text: ensured.plan.deliver_to ?? ensured.plan.pickup_at ?? null,
					notes: null
				});
				note(madeOut.change);
			}
		}

		return { ok: true, words, ...(change ? { change } : {}) };
	});
	if (sent.queued) await flushIfReady(db, org, now);
	return result;
};

const report: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };
	const bookingKey = text(form.get('booking'));
	if (!bookingKey) return { ok: false, why: 'Choose a booking before entering a Signature Report.' };
	const signatures = parseNonNegInt(form.get('signatures'));
	if (signatures === null) return { ok: false, why: 'Enter a whole number of signatures.' };
	const rawSheets = text(form.get('sheets'));
	const sheets = rawSheets === null ? null : parseNonNegInt(form.get('sheets'));
	if (rawSheets !== null && sheets === null) return { ok: false, why: 'Enter a whole number of completed sheets.' };

	const sent = { queued: false };
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const ctx = await loadBookingContext(t, org.id, bookingKey);
		if (!ctx || !HOLDS_SPOT.includes(ctx.booking.state)) {
			return { ok: false, why: 'Choose an active booking before entering a Signature Report.' };
		}
		const locked = await lockedWords(t, org, ctx.booking, ctx.shift);
		if (locked) {
			return { ok: false, why: `${possessive(ctx.personName)} completed sheets were already received, so the Signature Report cannot change.` };
		}

		const words = `Recorded ${possessive(ctx.personName)} Signature Report: ${signaturesCountWords(signatures)} on ${shortDayWords(ctx.shift.date)} at ${ctx.placeName}.`;

		// Idempotency: pressing Save twice with the same report writes once.
		if (
			ctx.report &&
			ctx.report.went === 'yes' &&
			ctx.report.signatures === signatures &&
			(ctx.report.sheets ?? null) === sheets &&
			ctx.report.finished_at !== null
		) {
			return { ok: true, words };
		}

		const scoped = forOrg(t, org.id);
		const batch = newBatch();
		let change: string | null = null;
		const note = (id: string | null | undefined) => {
			if (!change && id) change = id;
		};

		let reportId: string;
		if (ctx.report) {
			const upd = await updateTracked(t, org.id, { by, batch, words }, 'shift_report', ctx.report.id, {
				went: 'yes',
				signatures,
				sheets,
				finished_at: ctx.report.finished_at ?? now,
				answered_by: by
			});
			note(upd?.change);
			reportId = ctx.report.id;
		} else {
			const made = await insertTracked(t, org.id, { by, batch, words }, 'shift_report', {
				booking_key: bookingKey,
				person_key: ctx.person.source_key,
				shift_key: ctx.shift.source_key,
				went: 'yes',
				signatures,
				sheets,
				started_at: now,
				finished_at: now,
				answered_by: by
			});
			note(made.change);
			reportId = String(made.row.id);
		}

		const nextAttendance = ctx.booking.attendance === 'late' ? 'late' : 'showed';
		let keptTyped = false;

		if (appEdits(org.mode)) {
			await scoped.update(
				schema.booking,
				{ attendance: nextAttendance, after_done: true, signatures, with_circulator: signatures },
				eq(schema.booking.source_key, bookingKey)
			);
		} else if (writesWorkbook(org.mode)) {
			await scoped.update(
				schema.booking,
				{ attendance: nextAttendance, after_done: true, with_circulator: signatures },
				eq(schema.booking.source_key, bookingKey)
			);
			const own = await queueOwnRow(t, org.id, bookingKey, {
				Status: 'Went',
				'Signatures reported': String(signatures)
			});
			if (own.queued.length > 0) sent.queued = true;
			const countSkipped = own.skipped.some((s) => s.header === 'Signatures reported' && s.why !== 'not-synced');
			if (countSkipped) {
				await scoped.update(schema.booking, { with_circulator: ctx.booking.with_circulator }, eq(schema.booking.source_key, bookingKey));
				await scoped.update(schema.shift_report, { w2_skipped: true }, eq(schema.shift_report.id, reportId));
			}
			// A cell nobody has read yet is not a typed one (the local preview has no copy of a workbook).
			for (const k of own.skipped)
				if (k.why === 'typed-by-hand' && filled(await knownCell(t, org.id, 'Shifts', rowIdOf(ctx.booking) ?? '', k.header))) keptTyped = true;

			let stackId = ctx.plan?.stack_id ?? null;
			if (!stackId && signatures > 0) {
				stackId = await linkToOpenStack(t, org.id, bookingKey);
				if (stackId) sent.queued = true;
			}
			if (stackId) {
				const log = await syncStack(t, org.id, stackId);
				if (log && (log.queued.length > 0 || log.shiftsQueued)) sent.queued = true;
			}
		}

		if (
			nothingToBring({
				attendance: nextAttendance,
				withCirculator: signatures,
				went: 'yes',
				signatures,
				returnHow: ctx.report?.return_how ?? null
			}) &&
			ctx.plan?.stack_id
		) {
			const [st] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, ctx.plan.stack_id));
			if (st && st.closed_at === null) {
				const closed = await updateTracked(t, org.id, { by, batch, words }, 'sheet_stack', st.id, { closed_at: now });
				note(closed?.change);
			}
		}

		const finalWords = keptTyped ? `${words} A cell typed by hand in the spreadsheet stays as typed.` : words;
		return { ok: true, words: finalWords, ...(change ? { change } : {}) };
	});
	if (sent.queued) await flushIfReady(db, org, now);
	return result;
};

const noShow: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };
	const bookingKey = text(form.get('booking'));
	if (!bookingKey) return { ok: false, why: 'Choose a booking before recording a no-show.' };

	const sent = { queued: false };
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const ctx = await loadBookingContext(t, org.id, bookingKey);
		if (!ctx || !HOLDS_SPOT.includes(ctx.booking.state)) {
			return { ok: false, why: 'Choose an active booking before recording a no-show.' };
		}
		const locked = await lockedWords(t, org, ctx.booking, ctx.shift);
		if (locked) {
			return { ok: false, why: `${possessive(ctx.personName)} completed sheets were already received, so the Signature Report cannot change.` };
		}
		if (ctx.report && ctx.report.went === 'yes' && ctx.report.signatures !== null) {
			return {
				ok: false,
				why: `A Signature Report is already recorded for ${ctx.personName} on ${shortDayWords(ctx.shift.date)} at ${ctx.placeName}.`
			};
		}

		const words = `Marked ${ctx.personName} as a no-show for ${shortDayWords(ctx.shift.date)} at ${ctx.placeName}.`;

		// Idempotency: pressing No-show twice writes once.
		if (ctx.booking.attendance === 'no-show' && ctx.report?.went === 'no') {
			return { ok: true, words };
		}

		const scoped = forOrg(t, org.id);
		const batch = newBatch();
		let change: string | null = null;
		const note = (id: string | null | undefined) => {
			if (!change && id) change = id;
		};

		if (ctx.report) {
			const upd = await updateTracked(t, org.id, { by, batch, words }, 'shift_report', ctx.report.id, {
				went: 'no',
				signatures: null,
				sheets: null,
				finished_at: ctx.report.finished_at ?? now,
				answered_by: by
			});
			note(upd?.change);
		} else {
			const made = await insertTracked(t, org.id, { by, batch, words }, 'shift_report', {
				booking_key: bookingKey,
				person_key: ctx.person.source_key,
				shift_key: ctx.shift.source_key,
				went: 'no',
				signatures: null,
				sheets: null,
				started_at: now,
				finished_at: now,
				answered_by: by
			});
			note(made.change);
		}

		await scoped.update(
			schema.booking,
			{ attendance: 'no-show', after_done: true },
			eq(schema.booking.source_key, bookingKey)
		);

		let keptTyped = false;
		if (writesWorkbook(org.mode)) {
			const own = await queueOwnRow(t, org.id, bookingKey, { Status: 'No-show' });
			if (own.queued.length > 0) sent.queued = true;
			// A cell nobody has read yet is not a typed one (the local preview has no copy of a workbook).
			for (const k of own.skipped)
				if (k.why === 'typed-by-hand' && filled(await knownCell(t, org.id, 'Shifts', rowIdOf(ctx.booking) ?? '', k.header))) keptTyped = true;
		}

		if (ctx.plan?.stack_id) {
			const [st] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, ctx.plan.stack_id));
			if (st && st.closed_at === null) {
				const closed = await updateTracked(t, org.id, { by, batch, words }, 'sheet_stack', st.id, { closed_at: now });
				note(closed?.change);
			}
		}

		const finalWords = keptTyped ? `${words} The Status typed by hand in the spreadsheet stays as typed.` : words;
		return { ok: true, words: finalWords, ...(change ? { change } : {}) };
	});
	if (sent.queued) await flushIfReady(db, org, now);
	return result;
};

const planCompleted: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };
	const bookingKey = text(form.get('booking'));
	if (!bookingKey) return { ok: false, why: 'Choose a booking before planning completed sheets.' };
	const dayParsed = parseDay(form.get('day'));
	if (!dayParsed.ok) return { ok: false, why: 'Choose a valid collection date for completed sheets.' };
	const day = dayParsed.day;
	const where = text(form.get('where'));

	const sent = { queued: false };
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const ctx = await loadBookingContext(t, org.id, bookingKey);
		if (!ctx || !HOLDS_SPOT.includes(ctx.booking.state)) {
			return { ok: false, why: 'Choose an active booking before planning completed sheets.' };
		}

		const byParsed = await parseBy(t, org.id, ctx.person.source_key, ctx.personName, form.get('by'), 'completed');
		if (!byParsed.ok) return byParsed;
		const collector = byParsed.value;

		const sheetIdBefore = ctx.stack?.sheet_log_id?.trim() || ctx.booking.stack_sheet_id?.trim() || null;
		const knownCollected =
			writesWorkbook(org.mode) && sheetIdBefore
				? await knownCell(t, org.id, SHEET_LOG_TAB, sheetIdBefore, COLLECTED_HEADER)
				: '';
		if (ctx.backHandoff || filled(knownCollected)) {
			return { ok: false, why: `${possessive(ctx.personName)} completed sheets already arrived at the campaign.` };
		}
		const scopedForRuns = forOrg(t, org.id);
		const pickupRuns = await scopedForRuns.select(
			schema.sheet_run,
			and(eq(schema.sheet_run.person_key, ctx.person.source_key), eq(schema.sheet_run.kind, 'pickup'))
		);
		const heldRun = pickupRuns.find(
			(r) =>
				isLiveRun(r) &&
				isSignedPickup(r) &&
				r.done_at !== null &&
				(r.booking_key ? r.booking_key === bookingKey : r.date >= ctx.shift.date)
		);
		if (heldRun) {
			const holder = heldRun.runner?.trim() || ctx.req?.who_picks_up?.trim() || 'A runner';
			return { ok: false, why: `${holder} already has ${possessive(ctx.personName)} completed sheets.` };
		}

		const returnHow: schema.ReturnHow = collector.kind === 'volunteer' ? 'dropoff' : 'pickup';
		const returnWhere =
			where ??
			ctx.report?.return_where ??
			ctx.plan?.return_where ??
			(returnHow === 'pickup' ? homeOf(ctx.person) : null);

		const words =
			collector.kind === 'volunteer'
				? `${ctx.personName} will drop off completed sheets${returnWhere ? ` at ${returnWhere}` : ''}${day ? ` on ${shortDayWords(day)}` : ''}.`
				: `${collector.display} will pick up ${possessive(ctx.personName)} completed sheets${returnWhere ? ` at ${returnWhere}` : ''}${day ? ` on ${shortDayWords(day)}` : ''}.`;

		// Idempotency check.
		const planMatches =
			ctx.plan !== null &&
			ctx.plan.collector === collector.stored &&
			(ctx.plan.collect_on ?? null) === day &&
			ctx.plan.return_how === returnHow &&
			(ctx.plan.return_where ?? null) === returnWhere;
		if (planMatches) {
			if (!writesWorkbook(org.mode)) return { ok: true, words };
			if (sheetIdBefore) {
				const curWho = await knownCell(t, org.id, SHEET_LOG_TAB, sheetIdBefore, WHO_COLLECTS_HEADER);
				const curDay = day ? await knownCell(t, org.id, SHEET_LOG_TAB, sheetIdBefore, COLLECTION_HEADER) : '';
				const curAt = returnWhere ? await knownCell(t, org.id, SHEET_LOG_TAB, sheetIdBefore, COLLECT_AT_HEADER) : '';
				if (same(curWho, collector.display) && (!day || same(curDay, day)) && (!returnWhere || same(curAt, returnWhere))) {
					return { ok: true, words };
				}
			}
		}

		// Moved groups with a runner reuse `nameCollector` for pickup run creation.
		if (appEdits(org.mode) && collector.kind === 'runner') {
			return { ok: false, why: 'USE_MOVED_COLLECTOR' };
		}

		const batch = newBatch();
		let change: string | null = null;
		const note = (id: string | null | undefined) => {
			if (!change && id) change = id;
		};

		// Answer the sheets question automatically in the same batch if never answered.
		const ensured = await ensureBookingStack(
			t,
			org,
			by,
			ctx,
			now,
			batch,
			{ has: 'have', sheets: ctx.report?.sheets ?? DEFAULT_BLANK_SHEETS, deliverTo: null, wantBy: null, pickupAt: null },
			sent
		);
		if (!ensured.ok) return ensured;
		note(ensured.change);

		const scoped = forOrg(t, org.id);
		const stackId = ensured.stack.id;
		const plansOnStack = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stackId));
		const ordered = [
			...plansOnStack.filter((p) => p.booking_key !== bookingKey),
			...plansOnStack.filter((p) => p.booking_key === bookingKey)
		];
		for (const p of ordered) {
			const set: Partial<typeof schema.sheet_plan.$inferInsert> = {
				collector: collector.stored,
				collect_on: day,
				...(p.booking_key === bookingKey ? { return_how: returnHow, return_where: returnWhere, return_answered_at: now } : {})
			};
			const upd = await updateTracked(t, org.id, { by, batch, words }, 'sheet_plan', p.id, set);
			note(upd?.change);
		}

		if (ctx.report) {
			const updRep = await updateTracked(t, org.id, { by, batch, words }, 'shift_report', ctx.report.id, {
				return_how: returnHow,
				return_where: returnWhere,
				return_when: day
			});
			note(updRep?.change);
		}

		let keptTyped = false;
		if (writesWorkbook(org.mode)) {
			const [curStack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, stackId));
			const needsClaim = !curStack?.sheet_log_id;
			const cells: Record<string, string> = {
				...(needsClaim ? { Circulator: ctx.personName } : {}),
				[WHO_COLLECTS_HEADER]: collector.display,
				...(day ? { [COLLECTION_HEADER]: day } : {}),
				...(returnWhere ? { [COLLECT_AT_HEADER]: returnWhere } : {})
			};
			const q = await queueSheetLog(t, org.id, stackId, cells, { allowBlankSheets: true });
			if (q.queued.length > 0) sent.queued = true;
			if (q.skipped.some((s) => s.why === 'typed-by-hand')) keptTyped = true;

			if (q.sheetId) {
				const [reqRow] = await scoped.select(schema.sheet_request, eq(schema.sheet_request.sheet_id, q.sheetId));
				const whoSkipped = q.skipped.some((s) => s.header === WHO_COLLECTS_HEADER && s.why === 'typed-by-hand');
				const daySkipped = q.skipped.some((s) => s.header === COLLECTION_HEADER && s.why === 'typed-by-hand');
				if (reqRow) {
					const reqSet: Partial<typeof schema.sheet_request.$inferInsert> = {};
					if (!whoSkipped) reqSet.who_picks_up = collector.display;
					if (day && !daySkipped) reqSet.next_pickup = day;
					if (Object.keys(reqSet).length > 0) {
						const upd = await updateTracked(t, org.id, { by, batch, words }, 'sheet_request', reqRow.source_key, reqSet);
						note(upd?.change);
					}
				}
			}
			if ((await queuePlanCells(t, org.id, bookingKey)).length > 0) sent.queued = true;
		}

		const finalWords = keptTyped ? `${words} A cell typed by hand in the spreadsheet stays as typed.` : words;
		return { ok: true, words: finalWords, ...(change ? { change } : {}) };
	});

	if (!result.ok && result.why === 'USE_MOVED_COLLECTOR') {
		const ctx = await loadBookingContext(db, org.id, bookingKey);
		if (!ctx) return { ok: false, why: 'Choose an active booking before planning completed sheets.' };
		const byParsed = await parseBy(db, org.id, ctx.person.source_key, ctx.personName, form.get('by'), 'completed');
		if (!byParsed.ok || byParsed.value.kind !== 'runner') return { ok: false, why: 'Choose a runner to pick up completed sheets.' };
		const moved = await nameCollector(
			db,
			org.id,
			by,
			bookingKey,
			{ who: byParsed.value.key, whoKind: 'runner', where, day, when: null },
			{ now }
		);
		if (!moved.ok) return moved;
		const words = `${byParsed.value.display} will pick up ${possessive(ctx.personName)} completed sheets${where ? ` at ${where}` : ''}${day ? ` on ${shortDayWords(day)}` : ''}.`;
		return { ok: true, words, change: moved.change };
	}

	if (sent.queued) await flushIfReady(db, org, now);
	return result;
};

const runnerHas: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };
	const bookingKey = text(form.get('booking'));
	if (!bookingKey) return { ok: false, why: 'Choose a booking before recording runner custody.' };
	const dayParsed = parseDay(form.get('day'), todayFor(org, now));
	if (!dayParsed.ok || !dayParsed.day) return { ok: false, why: 'Choose a valid date for runner custody.' };
	const day = dayParsed.day;

	return inGroup(db, org.id, async (t): Promise<Saved> => {
		const ctx = await loadBookingContext(t, org.id, bookingKey);
		if (!ctx || !HOLDS_SPOT.includes(ctx.booking.state)) {
			return { ok: false, why: 'Choose an active booking before recording runner custody.' };
		}

		const scoped = forOrg(t, org.id);
		const sheetId = ctx.stack?.sheet_log_id?.trim() || ctx.booking.stack_sheet_id?.trim() || null;

		const knownCollected =
			writesWorkbook(org.mode) && sheetId ? await knownCell(t, org.id, SHEET_LOG_TAB, sheetId, COLLECTED_HEADER) : '';
		if (ctx.backHandoff || filled(knownCollected) || filled(ctx.booking.retriever)) {
			return { ok: false, why: `${possessive(ctx.personName)} completed sheets already arrived at the campaign.` };
		}

		// Resolve runner name (and runner_key when the runner is a person on People).
		let runnerName: string | null = null;
		let runnerKey: string | null = null;
		if (writesWorkbook(org.mode) && sheetId) {
			const wbWho = await knownCell(t, org.id, SHEET_LOG_TAB, sheetId, WHO_COLLECTS_HEADER);
			if (filled(wbWho)) runnerName = wbWho.trim();
		}
		if (!runnerName && filled(ctx.req?.who_picks_up)) runnerName = ctx.req.who_picks_up.trim();
		if (filled(ctx.plan?.collector)) {
			const c = ctx.plan.collector.trim();
			const [p] = await scoped.select(schema.person, eq(schema.person.source_key, c));
			if (p?.name) {
				if (!runnerName) runnerName = p.name.trim();
				if (norm(p.name) === norm(runnerName)) runnerKey = p.source_key;
			} else if (!runnerName) {
				const [m] = await scoped.select(schema.member, eq(schema.member.email, c.toLowerCase()));
				runnerName = m ? memberDisplayName(m) : c;
			}
		}
		if (!runnerName || isVolunteerDropoff(runnerName)) {
			return { ok: false, why: `Choose a runner to pick up ${possessive(ctx.personName)} completed sheets first.` };
		}
		if (!runnerKey) {
			const allPeople = await scoped.select(schema.person, eq(schema.person.archived, false));
			const matches = allPeople.filter((p) => p.name && norm(p.name) === norm(runnerName));
			if (matches.length === 1) runnerKey = matches[0].source_key;
		}

		const words = `${runnerName} has ${possessive(ctx.personName)} completed sheets as of ${shortDayWords(day)}.`;
		const livePickups = (
			await scoped.select(
				schema.sheet_run,
				and(eq(schema.sheet_run.person_key, ctx.person.source_key), eq(schema.sheet_run.kind, 'pickup'))
			)
		).filter((r) => isLiveRun(r) && isSignedPickup(r));

		const existingDone =
			livePickups
				.filter((r) => r.done_at !== null && (r.booking_key ? r.booking_key === bookingKey : r.date >= ctx.shift.date))
				.sort((a, b) => Number(b.booking_key === bookingKey) - Number(a.booking_key === bookingKey) || b.date.localeCompare(a.date))[0] ??
			null;

		if (existingDone && existingDone.date === day && norm(existingDone.runner ?? '') === norm(runnerName)) {
			return { ok: true, words };
		}

		const openRun =
			livePickups
				.filter((r) => r.done_at === null && (!r.booking_key || r.booking_key === bookingKey))
				.sort((a, b) => Number(b.booking_key === bookingKey) - Number(a.booking_key === bookingKey) || a.date.localeCompare(b.date))[0] ??
			null;

		const whereText = ctx.report?.return_where ?? ctx.plan?.return_where ?? homeOf(ctx.person);
		const sheetsCount = ctx.report?.sheets ?? ctx.req?.sheets_needed ?? ctx.stack?.sheets ?? DEFAULT_BLANK_SHEETS;
		const batch = newBatch();

		const targetRun = openRun ?? existingDone;
		if (targetRun) {
			const upd = await updateTracked(t, org.id, { by, batch, words }, 'sheet_run', targetRun.id, {
				done_at: now,
				date: day,
				runner: runnerName,
				runner_key: runnerKey,
				booking_key: bookingKey,
				runner_knows: true,
				...(whereText && !targetRun.where_text ? { where_text: whereText } : {}),
				...(targetRun.sheets === null ? { sheets: sheetsCount } : {})
			});
			return { ok: true, words, ...(upd?.change ? { change: upd.change } : {}) };
		}

		const made = await insertTracked(t, org.id, { by, batch, words }, 'sheet_run', {
			kind: 'pickup',
			blank: false,
			person_key: ctx.person.source_key,
			booking_key: bookingKey,
			runner: runnerName,
			runner_key: runnerKey,
			date: day,
			where_text: whereText,
			sheets: sheetsCount,
			done_at: now,
			runner_knows: true
		});
		return { ok: true, words, change: made.change };
	});
};

const completedReceived: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };
	const bookingKey = text(form.get('booking'));
	if (!bookingKey) return { ok: false, why: 'Choose a booking before confirming completed sheets.' };
	const dayParsed = parseDay(form.get('day'), todayFor(org, now));
	if (!dayParsed.ok || !dayParsed.day) return { ok: false, why: 'Choose a valid collection date for completed sheets.' };
	const day = dayParsed.day;

	if (appEdits(org.mode)) {
		const ctx = await loadBookingContext(db, org.id, bookingKey);
		if (!ctx) return { ok: false, why: 'Choose an active booking before confirming completed sheets.' };
		if (filled(ctx.booking.retriever)) {
			return { ok: true, words: `Received ${possessive(ctx.personName)} completed sheets on ${shortDayWords(day)}.` };
		}
		const rec = await receiveSigned(db, org.id, by, [bookingKey], null);
		if (!rec || !rec.ok) {
			return { ok: false, why: rec && !rec.ok ? rec.why : `Could not record ${possessive(ctx.personName)} completed sheets.` };
		}
		return {
			ok: true,
			words: `Received ${possessive(ctx.personName)} completed sheets on ${shortDayWords(day)}.`,
			change: rec.change
		};
	}

	const sent = { queued: false };
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const ctx = await loadBookingContext(t, org.id, bookingKey);
		if (!ctx || !HOLDS_SPOT.includes(ctx.booking.state)) {
			return { ok: false, why: 'Choose an active booking before confirming completed sheets.' };
		}

		const sheetIdBefore = ctx.stack?.sheet_log_id?.trim() || ctx.booking.stack_sheet_id?.trim() || null;
		if (sheetIdBefore) {
			const knownCollected = await knownCell(t, org.id, SHEET_LOG_TAB, sheetIdBefore, COLLECTED_HEADER);
			if (filled(knownCollected)) {
				const last = await lastAppValue(t, org.id, SHEET_LOG_TAB, sheetIdBefore, COLLECTED_HEADER);
				const existingDay = isoFromCell(knownCollected);
				if (last === null || !same(knownCollected, last)) {
					return {
						ok: false,
						why: existingDay
							? `${possessive(ctx.personName)} completed sheets were already marked collected on ${shortDayWords(existingDay)} in the spreadsheet.`
							: `${possessive(ctx.personName)} completed sheets were already marked collected in the spreadsheet.`
					};
				}
				if (same(knownCollected, day) && ctx.backHandoff) {
					return { ok: true, words: `Received ${possessive(ctx.personName)} completed sheets on ${shortDayWords(day)}.` };
				}
			}
		}

		const words = `Received ${possessive(ctx.personName)} completed sheets on ${shortDayWords(day)}.`;
		const batch = newBatch();
		let change: string | null = null;
		const note = (id: string | null | undefined) => {
			if (!change && id) change = id;
		};

		const ensured = await ensureBookingStack(
			t,
			org,
			by,
			ctx,
			now,
			batch,
			{ has: 'have', sheets: ctx.report?.sheets ?? DEFAULT_BLANK_SHEETS, deliverTo: null, wantBy: null, pickupAt: null },
			sent
		);
		if (!ensured.ok) return ensured;
		note(ensured.change);

		const scoped = forOrg(t, org.id);
		const stack = ensured.stack;
		const needsClaim = !stack.sheet_log_id;
		const cells = needsClaim
			? { Circulator: ctx.personName, [COLLECTED_HEADER]: day }
			: { [COLLECTED_HEADER]: day };
		const q = await queueSheetLog(t, org.id, stack.id, cells, { allowBlankSheets: true });
		if (q.skipped.some((s) => s.header === COLLECTED_HEADER && s.why === 'typed-by-hand')) {
			const known = q.sheetId ? await knownCell(t, org.id, SHEET_LOG_TAB, q.sheetId, COLLECTED_HEADER) : '';
			const existingDay = isoFromCell(known);
			return {
				ok: false,
				why: existingDay
					? `${possessive(ctx.personName)} completed sheets were already marked collected on ${shortDayWords(existingDay)} in the spreadsheet.`
					: `${possessive(ctx.personName)} completed sheets were already marked collected in the spreadsheet.`
			};
		}
		if (q.queued.length > 0) sent.queued = true;
		const sheetId = q.sheetId;
		if (!sheetId) return { ok: false, why: `Could not link a Sheet log row for ${ctx.personName}.` };

		const reqKey = `sheetlog:${sheetId}`;
		const [existingReq] = await scoped.select(schema.sheet_request, eq(schema.sheet_request.sheet_id, sheetId));
		const whoCollects = existingReq?.who_picks_up ?? (ctx.report?.return_how === 'dropoff' ? 'Volunteer drops off' : null);
		if (existingReq) {
			if (existingReq.next_pickup !== null || existingReq.signatures_on_hand !== null) {
				const upd = await updateTracked(t, org.id, { by, batch, words }, 'sheet_request', existingReq.source_key, {
					next_pickup: null,
					signatures_on_hand: null
				});
				note(upd?.change);
			}
		} else {
			const madeReq = await insertTracked(t, org.id, { by, batch, words }, 'sheet_request', {
				source_key: reqKey,
				source_row: 0,
				sheet_id: sheetId,
				person_key: ctx.person.source_key,
				volunteer: ctx.personName,
				sheets_needed: stack.sheets ?? DEFAULT_BLANK_SHEETS,
				delivered: true,
				who_picks_up: whoCollects,
				next_pickup: null,
				signatures_on_hand: null
			});
			note(madeReq.change);
		}

		const backKey = `${existingReq?.source_key ?? reqKey}:back`;
		const [existingBack] = await scoped.select(schema.handoff, eq(schema.handoff.source_key, backKey));
		if (existingBack) {
			const upd = await updateTracked(t, org.id, { by, batch, words }, 'handoff', backKey, { date: day });
			note(upd?.change);
		} else {
			const what = isVolunteerDropoff(whoCollects) ? HANDOFF_KINDS['dropped-at-office'] : HANDOFF_KINDS['picked-up'];
			const madeBack = await insertTracked(t, org.id, { by, batch, words }, 'handoff', {
				source_key: backKey,
				source_row: 0,
				person_key: ctx.person.source_key,
				date: day,
				what_happened: what,
				volunteer: ctx.personName,
				handed_by_or_to: whoCollects,
				sheets: ctx.report?.sheets ?? stack.sheets ?? DEFAULT_BLANK_SHEETS,
				signatures: null,
				where_text: ctx.report?.return_where ?? ensured.plan.return_where ?? null,
				notes: null
			});
			note(madeBack.change);
		}

		if (!stack.closed_at) {
			const updStack = await updateTracked(t, org.id, { by, batch, words }, 'sheet_stack', stack.id, { closed_at: now });
			note(updStack?.change);
		}
		if ((await queuePlanCells(t, org.id, bookingKey)).length > 0) sent.queued = true;

		return { ok: true, words, ...(change ? { change } : {}) };
	});
	if (sent.queued) await flushIfReady(db, org, now);
	return result;
};

const count: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };
	const bookingKey = text(form.get('booking'));
	if (!bookingKey) return { ok: false, why: 'Choose a booking before entering a signature count.' };
	const signatures = parseNonNegInt(form.get('signatures'));
	if (signatures === null) return { ok: false, why: 'Enter a whole number of counted signatures.' };

	const sent = { queued: false };
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const ctx = await loadBookingContext(t, org.id, bookingKey);
		if (!ctx || !HOLDS_SPOT.includes(ctx.booking.state)) {
			return { ok: false, why: 'Choose an active booking before entering a signature count.' };
		}

		const sheetId = ctx.stack?.sheet_log_id?.trim() || ctx.booking.stack_sheet_id?.trim() || null;
		const knownCollected =
			writesWorkbook(org.mode) && sheetId ? await knownCell(t, org.id, SHEET_LOG_TAB, sheetId, COLLECTED_HEADER) : '';
		if (!ctx.backHandoff && !filled(knownCollected)) {
			return {
				ok: false,
				why: `Confirm that ${possessive(ctx.personName)} completed sheets arrived before counting signatures.`
			};
		}

		const shiftLabels = await stackShiftLabels(t, org.id, ctx.stack?.id ?? null, sheetId, {
			booking: ctx.booking,
			shift: ctx.shift,
			placeName: ctx.placeName
		});
		const words =
			shiftLabels.length > 1
				? `Counted ${signaturesCountWords(signatures)} for ${possessive(ctx.personName)} stack covering ${joinNames(shiftLabels)}.`
				: `Counted ${signaturesCountWords(signatures)} from ${ctx.personName}.`;

		if (writesWorkbook(org.mode) && sheetId) {
			const knownCount = await knownCell(t, org.id, SHEET_LOG_TAB, sheetId, 'Signatures counted');
			if (filled(knownCount)) {
				const last = await lastAppValue(t, org.id, SHEET_LOG_TAB, sheetId, 'Signatures counted');
				if (last === null || !same(knownCount, last)) {
					const num = Number(knownCount.trim());
					return {
						ok: false,
						why: Number.isFinite(num)
							? `Not saved. The spreadsheet already lists ${signaturesCountWords(num)} counted for ${possessive(ctx.personName)} stack.`
							: `Not saved. The spreadsheet already has a counted number typed by hand for ${possessive(ctx.personName)} stack.`
					};
				}
				if (same(knownCount, String(signatures)) && ctx.backHandoff?.signatures === signatures) {
					return { ok: true, words };
				}
			}
		} else if (!writesWorkbook(org.mode) && ctx.backHandoff?.signatures === signatures) {
			return { ok: true, words };
		}

		const scoped = forOrg(t, org.id);
		const batch = newBatch();
		let change: string | null = null;
		const note = (id: string | null | undefined) => {
			if (!change && id) change = id;
		};

		let stack = ctx.stack;
		if (!stack && sheetId) {
			const made = await insertTracked(
				t,
				org.id,
				{ by, batch, words: `Linked ${possessive(ctx.personName)} sheet stack.` },
				'sheet_stack',
				{
					person_key: ctx.person.source_key,
					sheet_log_id: sheetId,
					sheets: ctx.req?.sheets_needed ?? DEFAULT_BLANK_SHEETS,
					opened_at: now,
					closed_at: now
				}
			);
			stack = made.row as typeof schema.sheet_stack.$inferSelect;
			note(made.change);
		}

		if (writesWorkbook(org.mode)) {
			if (!stack) return { ok: false, why: `Could not find the Sheet log stack for ${ctx.personName}.` };
			const q = await queueSheetLog(
				t,
				org.id,
				stack.id,
				{ 'Signatures counted': String(signatures) },
				{ allowCount: true }
			);
			if (q.skipped.some((s) => s.header === 'Signatures counted' && s.why === 'typed-by-hand')) {
				const known = q.sheetId ? await knownCell(t, org.id, SHEET_LOG_TAB, q.sheetId, 'Signatures counted') : '';
				const num = Number(known.trim());
				return {
					ok: false,
					why: Number.isFinite(num)
						? `Not saved. The spreadsheet already lists ${signaturesCountWords(num)} counted for ${possessive(ctx.personName)} stack.`
						: `Not saved. The spreadsheet already has a counted number typed by hand for ${possessive(ctx.personName)} stack.`
				};
			}
			if (q.queued.length > 0) sent.queued = true;
		}

		if (ctx.backHandoff) {
			const upd = await updateTracked(t, org.id, { by, batch, words }, 'handoff', ctx.backHandoff.source_key, {
				signatures
			});
			note(upd?.change);
		} else if (sheetId) {
			const backKey = `sheetlog:${sheetId}:back`;
			const collectedDate = isoFromCell(knownCollected) ?? todayFor(org, now);
			const madeBack = await insertTracked(t, org.id, { by, batch, words }, 'handoff', {
				source_key: backKey,
				source_row: 0,
				person_key: ctx.person.source_key,
				date: collectedDate,
				what_happened: HANDOFF_KINDS['picked-up'],
				volunteer: ctx.personName,
				handed_by_or_to: ctx.req?.who_picks_up ?? null,
				sheets: ctx.req?.sheets_needed ?? stack?.sheets ?? DEFAULT_BLANK_SHEETS,
				signatures,
				where_text: null,
				notes: null
			});
			note(madeBack.change);
		}

		if (appEdits(org.mode)) {
			await scoped.update(schema.booking, { in_field_hands: signatures }, eq(schema.booking.source_key, bookingKey));
		}

		return { ok: true, words, ...(change ? { change } : {}) };
	});
	if (sent.queued) await flushIfReady(db, org, now);
	return result;
};

const checkResult: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };
	const checked = parsePosInt(form.get('checked'));
	if (checked === null) return { ok: false, why: 'Enter how many signatures the signature checker reviewed.' };
	const verified = parseNonNegInt(form.get('verified'));
	if (verified === null) return { ok: false, why: 'Enter how many signatures were verified.' };
	if (verified > checked) return { ok: false, why: 'Verified signatures cannot be more than checked signatures.' };
	const dayParsed = parseDay(form.get('day'), todayFor(org, now));
	if (!dayParsed.ok || !dayParsed.day) return { ok: false, why: 'Choose a valid date for the signature check.' };
	const day = dayParsed.day;

	const words = `Recorded signature check for ${shortDayWords(day)}: ${verified} verified of ${checked} checked.`;

	// Idempotency: pressing Save twice with the same day, checked, and verified counts creates one row.
	const existing = await forOrg(db, org.id).select(schema.signature_batch);
	if (existing.some((b) => b.date === day && b.checked === checked && b.good === verified)) {
		return { ok: true, words };
	}

	const saved = await recordCheck(db, org.id, by, { date: day, checked, good: verified });
	return { ok: true, words, change: saved.change };
};

/** Saves on a booking, its report, and its sheets. */
export const sheetSaves: Partial<Record<SaveName, SaveRun>> = {
	book,
	cancelBooking,
	planBlank,
	blankReceived,
	report,
	noShow,
	planCompleted,
	runnerHas,
	completedReceived,
	count,
	checkResult
};
