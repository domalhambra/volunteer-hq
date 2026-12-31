/**
 * Local preview ONLY (`VHQ_DEV === 'newlook'` in dev).
 *
 * The local preview has no Google Sheets workbook script to turn Places rows
 * into Shifts rows, so this module materializes upcoming made-up shifts at once
 * using the ported `splitShiftWindow` algorithm.
 *
 * Guarded by `import.meta.env.DEV` at every dynamic import site so Vite strips
 * this entire module from production and Sandbox builds, and guarded again here
 * against `VHQ_DEV` and `workbook_id`.
 */
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as schema from '../../db/schema';
import { HOLDS_SPOT } from '../../db/schema';
import { forOrg } from '../../db/scope';
import { deleteTracked, insertTracked, updateTracked } from '../../app/history';
import { addDays, weekday } from '../../../schedule/dates';
import { shiftKey } from '../../../workbook/keys';
import { shiftEnd } from '../../../workbook/cells';
import { minutesToHhmm, splitShiftWindow, type ValidTimeLine } from '../../../next/locations/times';

const PREVIEW_LOOKAHEAD_DAYS = 14;

export async function materializePreviewShifts(
	t: Db,
	org: Pick<typeof schema.org.$inferSelect, 'id' | 'workbook_id'>,
	by: string,
	batch: string,
	today: string,
	target: {
		kind: 'place' | 'event';
		key: string;
		name: string;
		shown: boolean;
		lines: readonly ValidTimeLine[];
	}
): Promise<{ added: number; updated: number; removed: number }> {
	if (!import.meta.env.DEV || process.env.VHQ_DEV !== 'newlook' || org.workbook_id !== 'made-up-newlook') {
		return { added: 0, updated: 0, removed: 0 };
	}

	const scoped = forOrg(t, org.id);
	const horizonEnd = addDays(today, PREVIEW_LOOKAHEAD_DAYS);
	const existing = await scoped.select(
		schema.shift,
		target.kind === 'place' ? eq(schema.shift.place_key, target.key) : eq(schema.shift.event_key, target.key)
	);
	const upcoming = existing.filter((s) =>
		target.kind === 'event' ? s.date > today : s.date > today && s.date <= horizonEnd
	);
	const upcomingKeys = upcoming.map((s) => s.source_key);
	const bookings =
		upcomingKeys.length > 0
			? await scoped.select(schema.booking, inArray(schema.booking.shift_key, upcomingKeys))
			: [];
	const bookedCountByShift = new Map<string, number>();
	for (const b of bookings) {
		if (HOLDS_SPOT.includes(b.state) && b.attendance !== 'no-show') {
			bookedCountByShift.set(b.shift_key, (bookedCountByShift.get(b.shift_key) ?? 0) + 1);
		}
	}

	// Build desired upcoming shift slots from tomorrow through +14 days (matching apps-script/spots/Core.js).
	const desired = new Map<string, { date: string; start: string; end: string; spots: number }>();
	if (target.shown) {
		const horizonDays: string[] = [];
		for (let i = 1; i <= PREVIEW_LOOKAHEAD_DAYS; i++) {
			horizonDays.push(addDays(today, i));
		}
		for (const line of target.lines) {
			const pieces = splitShiftWindow(line.startMin, line.endMin);
			const dates =
				target.kind === 'event'
					? line.date && line.date > today
						? [line.date]
						: []
					: horizonDays.filter((iso) => line.weekdays.includes(weekday(iso)));
			for (const date of dates) {
				for (const piece of pieces) {
					const start = minutesToHhmm(piece.startMin);
					const end = minutesToHhmm(piece.endMin);
					const slotId = `${date}|${start}|${end}`;
					desired.set(slotId, { date, start, end, spots: line.spots });
				}
			}
		}
	}

	const existingBySlot = new Map<string, typeof schema.shift.$inferSelect>();
	const who = { by, batch, words: `Updated shifts for ${target.name}.` };
	let added = 0;
	let updated = 0;
	let removed = 0;

	for (const sh of upcoming) {
		const end = shiftEnd(sh.start_time, sh.end_time);
		const slotId = `${sh.date}|${sh.start_time}|${end}`;
		const booked = bookedCountByShift.get(sh.source_key) ?? 0;
		const want = desired.get(slotId);
		if (want) {
			existingBySlot.set(slotId, sh);
			const nextSpots = Math.max(want.spots, booked);
			const needOpen = Math.max(0, nextSpots - booked);
			const currentOpen = sh.open_sheet_ids ?? [];
			if (sh.spots !== nextSpots || currentOpen.length !== needOpen) {
				const nextOpen = Array.from(
					{ length: needOpen },
					(_, i) => currentOpen[i] ?? `open_${sh.source_key}_${i + 1}`
				);
				await updateTracked(t, org.id, who, 'shift', sh.source_key, {
					spots: nextSpots,
					open_sheet_ids: nextOpen
				});
				updated += 1;
			}
		} else if (booked === 0) {
			await deleteTracked(t, org.id, who, 'shift', sh.source_key);
			removed += 1;
		} else {
			// Volunteers already booked stay booked; drop only leftover open spots.
			if (sh.spots !== booked || (sh.open_sheet_ids?.length ?? 0) > 0) {
				await updateTracked(t, org.id, who, 'shift', sh.source_key, {
					spots: booked,
					open_sheet_ids: []
				});
				updated += 1;
			}
		}
	}

	const usedKeys = new Set(existing.map((s) => s.source_key));
	for (const [slotId, slot] of desired.entries()) {
		if (existingBySlot.has(slotId)) continue;
		const baseKey = shiftKey(target.key, slot.date, slot.start, slot.end);
		let key = baseKey;
		for (let n = 2; usedKeys.has(key); n++) key = `${baseKey}#${n}`;
		usedKeys.add(key);
		const openIds = Array.from({ length: slot.spots }, (_, i) => `open_${key}_${i + 1}`);
		await insertTracked(t, org.id, who, 'shift', {
			source_key: key,
			source_row: 0,
			place_key: target.kind === 'place' ? target.key : null,
			event_key: target.kind === 'event' ? target.key : null,
			date: slot.date,
			start_time: slot.start,
			end_time: slot.end,
			spots: slot.spots,
			open_sheet_ids: openIds,
			priority: false
		});
		added += 1;
	}

	return { added, updated, removed };
}
