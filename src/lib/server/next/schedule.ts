/**
 * Server data loader for `/next/schedule`. Reads the group's state once through
 * `forOrg` and builds both the Calendar view (week grid, one-day hour grid, and
 * phone day strip) and the tighter List view by day, with real URLs for every
 * navigation link and filter so the page works without JavaScript.
 */
import { gt } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { canChange } from '../app/mode';
import { addDays, mondayOf, shortDateWords, shortWeekdayWords, zonedInstant } from '../../schedule/dates';
import { wardsIn } from '../../schedule/wards';
import { shiftEnd } from '../../workbook/cells';
import { stepWords } from '../../next/steps';
import { scheduleUrl } from '../../next/schedule/urls';
import type {
	CalendarGroupItem,
	DayChoice,
	ElsewhereHit,
	ElsewhereUnbooked,
	ListShiftGroup,
	PlaceChoice,
	PlacedHourShift,
	ScheduleBooking,
	ScheduleData,
	ScheduleFilter,
	ScheduleLocationRow,
	ScheduleParams,
	ScheduleShift,
	ScheduleSort,
	ScheduleView,
	WeekDaySummary
} from '../../next/schedule/types';
import { emailChips, loadNextState, type BookingStateView, type Group, type PersonView } from './state';
import { SNOOZE_PREFIX } from './saves/shifts';
import { fullDayHeading, plural, shiftRangeWords, shortDayWords, shortHourWords } from './words';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const HOLDS = new Set<string>(HOLDS_SPOT);
const HOUR_START = 8;
const HOUR_END = 21;
const HOUR_SPAN = HOUR_END - HOUR_START;
const VALID_FILTERS = new Set<ScheduleFilter>(['all', 'open', 'nobody', 'going', 'priority', 'sheets']);

const filled = (s: string | null | undefined): s is string => s != null && s.trim() !== '';
const isVolunteerPickup = (who: string | null | undefined) => (who ?? '').trim().toLowerCase() === 'volunteer picks up';

function parseIsoDay(raw: string | null | undefined): string | null {
	const s = (raw ?? '').trim();
	if (!ISO_DAY.test(s)) return null;
	const [y, m, d] = s.split('-').map(Number);
	const dt = new Date(Date.UTC(y, m - 1, d));
	if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return null;
	return s;
}

function toHourNumber(hhmm: string): number {
	const [h, m] = hhmm.split(':').map(Number);
	return (Number.isFinite(h) ? h : 0) + (Number.isFinite(m) ? m : 0) / 60;
}

/** Assigns overlapping shifts on one day to horizontal lanes so bars never collide. */
export function packDayLanes(shifts: readonly ScheduleShift[]): { placed: PlacedHourShift[]; laneCount: number } {
	const sorted = [...shifts].sort((a, b) => a.startHour - b.startHour || a.endHour - b.endHour || a.key.localeCompare(b.key));
	const laneEnds: number[] = [];
	const placed: PlacedHourShift[] = [];
	for (const sh of sorted) {
		let lane = laneEnds.findIndex((endH) => endH <= sh.startHour);
		if (lane === -1) {
			lane = laneEnds.length;
			laneEnds.push(sh.endHour);
		} else {
			laneEnds[lane] = sh.endHour;
		}
		const visStart = Math.max(HOUR_START, Math.min(HOUR_END - 0.5, sh.startHour));
		const visEnd = Math.max(visStart + 0.5, Math.min(HOUR_END, sh.endHour));
		const leftPct = ((visStart - HOUR_START) / HOUR_SPAN) * 100;
		const widthPct = ((visEnd - visStart) / HOUR_SPAN) * 100;
		placed.push({ ...sh, lane, leftPct, widthPct });
	}
	return { placed, laneCount: Math.max(1, laneEnds.length) };
}

function firstWardOf(area: string | null | undefined): string | null {
	const found = wardsIn(area);
	return found.length > 0 ? found[0].replace(/^Ward\s*/i, '').trim() : null;
}

function pastSummaryText(bookings: readonly ScheduleBooking[]): string {
	const active = bookings.filter((b) => !b.noShow);
	if (active.length === 0) return 'Nobody';
	const reports = active.filter((b) => b.reportedCount !== null);
	if (reports.length > 0) {
		const total = reports.reduce((n, b) => n + (b.reportedCount ?? 0), 0);
		return plural(total, 'signature', 'signatures');
	}
	return 'No report yet';
}

function bookingSheetsSummary(b: BookingStateView): string {
	if (b.hasSheets) return 'Has blank sheets.';
	if (b.blankHandOff.state === 'nobody') return 'Needs blank sheets.';
	if (isVolunteerPickup(b.whoDelivers)) return 'Picks up blank sheets from you.';
	if (b.whoDelivers) return `${b.whoDelivers} delivers blank sheets.`;
	return 'Blank sheets arranged.';
}

function shiftSheetsInfo(bookings: readonly BookingStateView[], isPast: boolean): { note: string; needed: boolean } {
	if (bookings.length === 0) return { note: '', needed: false };
	if (isPast) {
		const noShows = bookings.filter((b) => b.booking.attendance === 'no-show').length;
		return noShows > 0 ? { note: plural(noShows, 'no-show', 'no-shows'), needed: false } : { note: '', needed: false };
	}
	const needing = bookings.filter((b) => !b.hasSheets && b.booking.attendance !== 'no-show');
	if (needing.length === 0) return { note: '', needed: false };
	const unassigned = needing.filter((b) => b.blankHandOff.state === 'nobody');
	if (unassigned.length > 0) {
		return {
			note: unassigned.length === 1 ? 'Needs blank sheets' : `${unassigned.length} need blank sheets`,
			needed: true
		};
	}
	if (needing.length === 1) {
		if (isVolunteerPickup(needing[0].whoDelivers)) {
			return { note: 'Picks up blank sheets from you', needed: false };
		}
		if (needing[0].whoDelivers) {
			return { note: `${needing[0].whoDelivers} delivers blank sheets`, needed: false };
		}
	}
	return { note: 'Blank sheets arranged', needed: false };
}

function matchesFilter(sh: ScheduleShift, filter: ScheduleFilter, priorityOnly: boolean): boolean {
	if (priorityOnly && !sh.isPriority) return false;
	switch (filter) {
		case 'all':
			return true;
		case 'open':
			return !sh.isPast && sh.openSpots > 0;
		case 'nobody':
			return sh.bookedCount === 0;
		case 'going':
			return sh.bookedCount > 0;
		case 'priority':
			return sh.isPriority;
		case 'sheets':
			return !sh.isPast && sh.bookings.some((b) => !b.hasSheets && !b.noShow);
	}
}

export type ScheduleQuery = {
	view?: string | null;
	week?: string | null;
	day?: string | null;
	ward?: string | null;
	priority?: string | null;
	filter?: string | null;
	q?: string | null;
	sort?: string | null;
};

/** Loads all data for `/next/schedule`. */
export async function schedulePage(db: Db, group: Group, query: ScheduleQuery = {}): Promise<ScheduleData> {
	const scoped = forOrg(db, group.id);
	const state = await loadNextState(db, group);
	const { today, now } = state;
	const zone = group.time_zone;

	const [places, events, shifts, snoozes] = await Promise.all([
		scoped.select(schema.place),
		scoped.select(schema.event),
		scoped.select(schema.shift),
		scoped.select(schema.snooze, gt(schema.snooze.until, now))
	]);

	const leftEmptyKeys = new Set(
		snoozes.filter((s) => s.item.startsWith(SNOOZE_PREFIX)).map((s) => s.item.slice(SNOOZE_PREFIX.length))
	);

	// Index person's first open task title from Today's Checklist so open shift rows can display each person's task.
	const taskByPerson = new Map<string, string>();
	for (const entry of state.tasks) {
		const pk = entry.task.who?.key;
		if (pk && !taskByPerson.has(pk)) taskByPerson.set(pk, entry.task.title);
	}

	// Index active bookings (with full state) by shift key.
	const bookingsByShift = new Map<string, { pv: PersonView; bv: BookingStateView }[]>();
	for (const pv of state.people) {
		for (const bv of [...pv.upcoming, ...pv.past]) {
			const list = bookingsByShift.get(bv.shift.source_key) ?? [];
			list.push({ pv, bv });
			bookingsByShift.set(bv.shift.source_key, list);
		}
	}

	type PlaceMeta = {
		key: string;
		name: string;
		kind: 'place' | 'event';
		ward: string | null;
		quadrant: string | null;
		bookable: boolean;
		priority: boolean;
		archived: boolean;
		eventDate: string | null;
		sourceRow: number;
	};
	const placeMeta = new Map<string, PlaceMeta>();
	for (const pl of places) {
		placeMeta.set(pl.source_key, {
			key: pl.source_key,
			name: pl.name,
			kind: 'place',
			ward: firstWardOf(pl.area),
			quadrant: pl.quadrant?.trim() || null,
			bookable: pl.send_volunteers,
			priority: pl.priority,
			archived: pl.archived,
			eventDate: null,
			sourceRow: pl.source_row
		});
	}
	for (const ev of events) {
		placeMeta.set(ev.source_key, {
			key: ev.source_key,
			name: ev.event?.trim() || 'Event',
			kind: 'event',
			ward: firstWardOf(ev.area),
			quadrant: null,
			bookable: ev.bookable,
			priority: ev.priority,
			archived: ev.archived,
			eventDate: ev.date,
			sourceRow: ev.source_row
		});
	}

	const allShifts: ScheduleShift[] = [];
	const shiftByKey = new Map<string, ScheduleShift>();
	let upcomingCount = 0;

	for (const sh of shifts) {
		const metaKey = sh.place_key ?? sh.event_key ?? '';
		const meta = placeMeta.get(metaKey);
		const placeName = meta?.name ?? 'Location';
		const placeKey = meta?.key ?? metaKey;
		const endTime = shiftEnd(sh.start_time, sh.end_time);
		const startInstant = zonedInstant(sh.date, sh.start_time, zone);
		const isPast = startInstant <= now;
		if (!isPast) upcomingCount += 1;

		const rawBookings = (bookingsByShift.get(sh.source_key) ?? []).filter((x) => HOLDS.has(x.bv.booking.state));
		rawBookings.sort((a, b) => a.pv.who.name.localeCompare(b.pv.who.name));

		const bookings: ScheduleBooking[] = rawBookings.map(({ pv, bv }) => ({
			bookingKey: bv.booking.source_key,
			personKey: pv.who.key,
			name: pv.who.name,
			href: pv.who.href,
			step: pv.step,
			stepWords: stepWords(pv.step),
			hasSheets: bv.hasSheets,
			sheetsSummary: bookingSheetsSummary(bv),
			taskTitle: taskByPerson.get(pv.who.key) ?? null,
			emailNotified: emailChips(bv.booking.emails_sent).has('confirmation'),
			noShow: bv.booking.attendance === 'no-show',
			reportedCount: bv.reportedCount
		}));

		const bookedCount = bookings.length;
		const openSpots = Math.max(0, sh.spots - bookedCount);
		const leftEmpty = !isPast && bookedCount === 0 && leftEmptyKeys.has(sh.source_key);
		const placePriority = sh.place_priority ?? meta?.priority ?? false;
		const shiftPriority = Boolean(sh.priority);
		const isPriority = shiftPriority || placePriority;
		const placeBookable = sh.offered ?? meta?.bookable ?? true;
		const sheetsInfo = shiftSheetsInfo(
			rawBookings.map((x) => x.bv),
			isPast
		);

		const openSpotsWords = isPast
			? 'Finished'
			: leftEmpty
				? 'Left empty'
				: openSpots === 0
					? 'Full'
					: plural(openSpots, 'open spot', 'open spots');

		const activeNames = bookings.filter((b) => !b.noShow).map((b) => b.name);
		let chipWhoText: string;
		if (isPast) {
			chipWhoText = pastSummaryText(bookings);
		} else if (bookedCount === 0) {
			chipWhoText = leftEmpty ? 'Left empty' : `Nobody, ${openSpots} open`;
		} else if (activeNames.length === 1) {
			chipWhoText = activeNames[0];
		} else {
			chipWhoText = `${activeNames[0]} +${activeNames.length - 1}`;
		}

		const item: ScheduleShift = {
			key: sh.source_key,
			date: sh.date,
			dateWords: shortDayWords(sh.date),
			fullDateWords: fullDayHeading(sh.date),
			start: sh.start_time,
			end: endTime,
			startHour: toHourNumber(sh.start_time),
			endHour: toHourNumber(endTime),
			startLabel: shortHourWords(sh.start_time),
			timeWords: shiftRangeWords(sh.start_time, endTime),
			placeKey,
			placeName,
			placeHref: `/next/schedule/locations/${encodeURIComponent(placeKey)}`,
			placeWard: meta?.ward ?? null,
			placeQuadrant: meta?.quadrant ?? null,
			placeBookable,
			placePriority,
			shiftPriority,
			isPriority,
			spots: sh.spots,
			bookedCount,
			openSpots,
			openSpotsWords,
			bookedRatioWords: `${bookedCount} of ${sh.spots} booked`,
			chipWhoText,
			isPast,
			leftEmpty,
			sheetsNote: sheetsInfo.note,
			sheetsNeeded: sheetsInfo.needed,
			bookings,
			fillShiftForm: { kind: 'fillShift', shift: sh.source_key }
		};
		allShifts.push(item);
		shiftByKey.set(item.key, item);
	}

	allShifts.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.placeName.localeCompare(b.placeName));

	// Week bounds from all shifts (including at least the current week).
	const baseMonday = mondayOf(today);
	let minDay = today;
	let maxDay = today;
	for (const sh of allShifts) {
		if (sh.date < minDay) minDay = sh.date;
		if (sh.date > maxDay) maxDay = sh.date;
	}
	const minWeek = mondayOf(minDay) < baseMonday ? mondayOf(minDay) : baseMonday;
	const maxWeek = mondayOf(maxDay) > baseMonday ? mondayOf(maxDay) : baseMonday;
	const minBoundDay = minWeek;
	const maxBoundDay = addDays(maxWeek, 6);

	// Resolve query parameters.
	const view: ScheduleView = query.view === 'list' ? 'list' : 'calendar';
	const sort: ScheduleSort = query.sort === 'place' ? 'place' : 'time';
	const rawFilter = (query.filter ?? 'all').trim().toLowerCase() as ScheduleFilter;
	const filter: ScheduleFilter = VALID_FILTERS.has(rawFilter) ? rawFilter : 'all';
	const priorityOnly = query.priority === '1' || query.priority === 'true' || query.priority === 'on';
	const rawWard = (query.ward ?? '').trim().replace(/^Ward\s*/i, '');
	const ward = rawWard && state.wards.includes(rawWard) ? rawWard : null;
	const q = (query.q ?? '').trim();

	const askedDay = parseIsoDay(query.day);
	const askedWeekRaw = (query.week ?? '').trim();
	let weekStart = baseMonday;
	if (parseIsoDay(askedWeekRaw)) {
		weekStart = mondayOf(askedWeekRaw);
	} else if (/^-?\d+$/.test(askedWeekRaw)) {
		weekStart = addDays(baseMonday, Number(askedWeekRaw) * 7);
	} else if (askedDay) {
		weekStart = mondayOf(askedDay);
	}
	if (weekStart < minWeek) weekStart = minWeek;
	if (weekStart > maxWeek) weekStart = maxWeek;

	const weekDaysIso = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
	const weekEnd = weekDaysIso[6];

	const shiftsByDate = new Map<string, ScheduleShift[]>();
	for (const sh of allShifts) {
		const list = shiftsByDate.get(sh.date) ?? [];
		list.push(sh);
		shiftsByDate.set(sh.date, list);
	}

	const defaultDayInWeek = () => {
		if (weekDaysIso.includes(today) && (shiftsByDate.get(today)?.length ?? 0) > 0) return today;
		return (
			weekDaysIso.find((d) => d >= today && (shiftsByDate.get(d)?.length ?? 0) > 0) ??
			weekDaysIso.find((d) => (shiftsByDate.get(d)?.length ?? 0) > 0) ??
			(weekDaysIso.includes(today) ? today : weekDaysIso[0])
		);
	};

	// In calendar view, `activeDay` is non-null only when the user explicitly opened a single day (`?day=`).
	const activeDay =
		view === 'calendar' && askedDay && askedDay >= minBoundDay && askedDay <= maxBoundDay ? askedDay : null;
	const phoneDay = activeDay && weekDaysIso.includes(activeDay) ? activeDay : defaultDayInWeek();
	const listDay = askedDay && weekDaysIso.includes(askedDay) ? askedDay : defaultDayInWeek();

	const params: ScheduleParams = {
		view,
		week: weekStart,
		day: view === 'calendar' ? activeDay : listDay,
		ward,
		priorityOnly,
		filter,
		q,
		sort
	};

	// Build 7-day summaries for calendar column headers and list week bar.
	const weekDays: WeekDaySummary[] = weekDaysIso.map((iso) => {
		const list = shiftsByDate.get(iso) ?? [];
		const isPast = iso < today;
		const going: { startLabel: string; name: string; placeName: string }[] = [];
		let openCount = 0;
		let emptyPriorityCount = 0;
		for (const sh of list) {
			if (!sh.isPast) {
				openCount += sh.openSpots;
				if (sh.isPriority && sh.bookedCount === 0) emptyPriorityCount += 1;
			}
			for (const b of sh.bookings) {
				if (!b.noShow) going.push({ startLabel: sh.startLabel, name: b.name, placeName: sh.placeName });
			}
		}
		const showMax = 3;
		const preview = going.length > showMax + 1 ? going.slice(0, showMax) : going;
		return {
			iso,
			shortWeekday: shortWeekdayWords(iso),
			dayNum: String(Number(iso.slice(8, 10))),
			shortDate: shortDateWords(iso),
			fullDate: fullDayHeading(iso),
			dateWords: shortDayWords(iso),
			isToday: iso === today,
			isPast,
			shiftCount: list.length,
			goingCount: going.length,
			openCount,
			emptyPriorityCount,
			goingPreview: preview,
			goingMoreCount: Math.max(0, going.length - preview.length),
			dayHref: scheduleUrl(params, { view: 'calendar', week: weekStart, day: iso }),
			listDayHref: scheduleUrl(params, { view: 'list', week: weekStart, day: iso })
		};
	});

	// Navigation links (real links, no JS required).
	let prevHref: string | null = null;
	let nextHref: string | null = null;
	if (view === 'calendar' && activeDay) {
		const prevDay = addDays(activeDay, -1);
		const nextDay = addDays(activeDay, 1);
		if (prevDay >= minBoundDay) {
			prevHref = scheduleUrl(params, { week: mondayOf(prevDay), day: prevDay });
		}
		if (nextDay <= maxBoundDay) {
			nextHref = scheduleUrl(params, { week: mondayOf(nextDay), day: nextDay });
		}
	} else {
		const prevW = addDays(weekStart, -7);
		const nextW = addDays(weekStart, 7);
		if (prevW >= minWeek) {
			prevHref = scheduleUrl(params, { week: prevW, day: null });
		}
		if (nextW <= maxWeek) {
			nextHref = scheduleUrl(params, { week: nextW, day: null });
		}
	}

	const backToWeekHref =
		view === 'calendar' && activeDay ? scheduleUrl(params, { view: 'calendar', week: mondayOf(activeDay), day: null }) : null;
	const calendarViewHref = scheduleUrl(params, { view: 'calendar', week: weekStart, day: null });
	const listViewHref = scheduleUrl(params, { view: 'list', week: weekStart, day: listDay });
	const clearFiltersHref = scheduleUrl(params, { ward: null, priorityOnly: false, filter: 'all', q: '' });

	// ---- Calendar view rows & grouping ----
	const qLower = q.toLowerCase();
	const filtered = Boolean(ward !== null || priorityOnly || filter !== 'all' || qLower !== '');
	const calQueryDays = activeDay ? [activeDay] : weekDaysIso;
	const calDaySet = new Set(calQueryDays);

	const calShiftsByPlace = new Map<string, ScheduleShift[]>();
	for (const sh of allShifts) {
		if (!calDaySet.has(sh.date)) continue;
		if (ward !== null && sh.placeWard !== ward) continue;
		if (!matchesFilter(sh, filter, priorityOnly)) continue;
		if (qLower) {
			const hitPlace = sh.placeName.toLowerCase().includes(qLower);
			const hitPerson = sh.bookings.some((b) => b.name.toLowerCase().includes(qLower));
			if (!hitPlace && !hitPerson) continue;
		}
		const list = calShiftsByPlace.get(sh.placeKey) ?? [];
		list.push(sh);
		calShiftsByPlace.set(sh.placeKey, list);
	}

	const locationRows: ScheduleLocationRow[] = [];
	let matchCount = 0;

	const orderedPlaces = [...placeMeta.values()]
		.filter((m) => !m.archived)
		.sort((a, b) => a.sourceRow - b.sourceRow || a.name.localeCompare(b.name));

	for (const meta of orderedPlaces) {
		if (ward !== null && meta.ward !== ward) continue;
		const entries = calShiftsByPlace.get(meta.key) ?? [];
		if (filtered && entries.length === 0) continue;
		if (!filtered && entries.length === 0 && !meta.bookable) continue;

		entries.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
		const byDay: Record<string, ScheduleShift[]> = {};
		let hasPriorityShift = false;
		for (const sh of entries) {
			if (sh.isPriority) hasPriorityShift = true;
			(byDay[sh.date] ??= []).push(sh);
		}
		matchCount += entries.length;

		const dayEntries = byDay[activeDay ?? phoneDay] ?? [];
		locationRows.push({
			placeKey: meta.key,
			name: meta.name,
			href: `/next/schedule/locations/${encodeURIComponent(meta.key)}`,
			ward: meta.ward,
			quadrant: meta.quadrant,
			bookable: meta.bookable,
			isPriorityPlace: meta.priority,
			hasPriority: meta.priority || hasPriorityShift,
			byDay,
			dayLanes: packDayLanes(dayEntries)
		});
	}

	locationRows.sort((a, b) => {
		const priDiff =
			Number(b.isPriorityPlace) - Number(a.isPriorityPlace) || Number(b.hasPriority) - Number(a.hasPriority);
		if (priDiff !== 0) return priDiff;
		const wA = a.ward ? Number(a.ward) : 999;
		const wB = b.ward ? Number(b.ward) : 999;
		if (wA !== wB) return wA - wB;
		return a.name.localeCompare(b.name);
	});

	const calendarGroups: CalendarGroupItem[] = [];
	const showWardHeads = ward === null;
	let lastHeadKey: string | null = null;
	for (const row of locationRows) {
		let headKey: string;
		let label = '';
		if (row.hasPriority) {
			headKey = 'priority';
			label = showWardHeads ? '★ Priority' : '';
		} else {
			headKey = row.ward ? `ward-${row.ward}` : 'ward-none';
			label = showWardHeads && row.ward ? `Ward ${row.ward}` : '';
		}
		if (label && headKey !== lastHeadKey) {
			calendarGroups.push({ kind: 'heading', key: headKey, label });
		}
		lastHeadKey = headKey;
		calendarGroups.push({ kind: 'row', row });
	}

	// ---- List view day groups ----
	const listAllOnDay = shiftsByDate.get(listDay) ?? [];
	const listPast = listDay < today;
	const listMatches = listAllOnDay.filter((sh) => {
		if (ward !== null && sh.placeWard !== ward) return false;
		if (priorityOnly && !sh.isPriority) return false;
		if (!listPast && !matchesFilter(sh, filter, false)) return false;
		if (qLower) {
			const hitPlace = sh.placeName.toLowerCase().includes(qLower);
			const hitPerson = sh.bookings.some((b) => b.name.toLowerCase().includes(qLower));
			if (!hitPlace && !hitPerson) return false;
		}
		return true;
	});
	if (view === 'list') matchCount = listMatches.length;

	const grouped = new Map<string, ScheduleShift[]>();
	for (const sh of listMatches) {
		const gk = sort === 'time' ? sh.start : sh.placeKey;
		const list = grouped.get(gk) ?? [];
		list.push(sh);
		grouped.set(gk, list);
	}

	const groupKeys = [...grouped.keys()].sort((a, b) => {
		if (sort === 'time') return a.localeCompare(b);
		const plA = placeMeta.get(a);
		const plB = placeMeta.get(b);
		return (
			Number(Boolean(plB?.priority)) - Number(Boolean(plA?.priority)) ||
			(plA?.name ?? '').localeCompare(plB?.name ?? '')
		);
	});

	const dayGroups: ListShiftGroup[] = groupKeys.map((gk) => {
		const rows = grouped.get(gk)!;
		rows.sort(
			(a, b) =>
				Number(b.isPriority) - Number(a.isPriority) ||
				Number(b.bookedCount > 0) - Number(a.bookedCount > 0) ||
				a.start.localeCompare(b.start) ||
				a.placeName.localeCompare(b.placeName)
		);
		const open = rows.reduce((n, sh) => n + sh.openSpots, 0);
		const summary = listPast
			? `(${rows.length})`
			: `${plural(rows.length, 'shift', 'shifts')}, ${open === 0 ? 'full' : plural(open, 'open spot', 'open spots')}`;
		if (sort === 'time') {
			return {
				key: `time:${gk}`,
				heading: `Starts at ${shortHourWords(gk)}`,
				placeKey: null,
				placeHref: null,
				placePriority: false,
				summary,
				shifts: rows
			};
		}
		const first = rows[0];
		return {
			key: `place:${gk}`,
			heading: first.placeName,
			placeKey: first.placeKey,
			placeHref: first.placeHref,
			placePriority: first.placePriority,
			summary,
			shifts: rows
		};
	});

	// ---- Elsewhere search matches (on days not currently on screen) ----
	const elsewhereFound: ElsewhereHit[] = [];
	const elsewhereWithout: ElsewhereUnbooked[] = [];
	if (qLower.length >= 2) {
		const onScreen = new Set(view === 'list' ? [listDay] : calQueryDays);
		for (const pv of state.people) {
			if (!pv.who.name.toLowerCase().includes(qLower)) continue;
			const theirShifts = [...pv.upcoming, ...pv.past]
				.map((b) => shiftByKey.get(b.shift.source_key))
				.filter((x): x is ScheduleShift => Boolean(x))
				.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
			if (theirShifts.length === 0) {
				elsewhereWithout.push({ personKey: pv.who.key, name: pv.who.name, href: pv.who.href });
				continue;
			}
			const away = theirShifts.filter((sh) => !onScreen.has(sh.date));
			const next = away.filter((sh) => !sh.isPast).slice(0, 3);
			const chosen = next.length > 0 ? next : away.length === theirShifts.length && away.length > 0 ? [away[away.length - 1]] : [];
			for (const sh of chosen) {
				elsewhereFound.push({
					shiftKey: sh.key,
					date: sh.date,
					dateWords: sh.dateWords,
					timeWords: sh.timeWords,
					placeName: sh.placeName,
					personName: pv.who.name,
					href: scheduleUrl(params, {
						week: mondayOf(sh.date),
						day: view === 'list' ? sh.date : activeDay ? sh.date : null,
						ward: null,
						priorityOnly: false,
						filter: 'all'
					})
				});
			}
		}
		for (const meta of orderedPlaces) {
			if (!meta.name.toLowerCase().includes(qLower)) continue;
			const here = allShifts.filter((sh) => sh.placeKey === meta.key);
			if (here.some((sh) => onScreen.has(sh.date))) continue;
			const next = here.find((sh) => !sh.isPast);
			if (next) {
				elsewhereFound.push({
					shiftKey: next.key,
					date: next.date,
					dateWords: next.dateWords,
					timeWords: next.timeWords,
					placeName: next.placeName,
					personName: null,
					href: scheduleUrl(params, {
						week: mondayOf(next.date),
						day: view === 'list' ? next.date : activeDay ? next.date : null,
						ward: null,
						priorityOnly: false,
						filter: 'all'
					})
				});
			}
		}
		elsewhereFound.sort(
			(a, b) => Number(a.date < today) - Number(b.date < today) || a.date.localeCompare(b.date)
		);
	}

	// ---- Choices for "Add Shifts" ----
	const placeChoices: PlaceChoice[] = orderedPlaces
		.filter((m) => m.kind === 'place' || (m.eventDate !== null && m.eventDate >= today))
		.map((m) => ({
			key: m.key,
			name: m.name,
			kind: m.kind,
			ward: m.ward,
			eventDate: m.eventDate
		}))
		.sort((a, b) => a.name.localeCompare(b.name));

	const upcomingDays: DayChoice[] = Array.from({ length: 21 }, (_, i) => {
		const iso = addDays(today, i);
		return {
			iso,
			label: shortDayWords(iso),
			shortLabel: `${shortWeekdayWords(iso)}, ${shortDateWords(iso)}`
		};
	});

	return {
		today,
		canEdit: canChange(group.mode),
		upcomingCount,
		params,
		weekStart,
		weekEnd,
		weekRangeWords: `${shortDayWords(weekStart)} to ${shortDayWords(weekEnd)}`,
		activeDay,
		phoneDay,
		listDay,
		activeDayFullWords: fullDayHeading(activeDay ?? phoneDay),
		listDayFullWords: fullDayHeading(listDay),
		weekDays,
		prevHref,
		nextHref,
		backToWeekHref,
		calendarViewHref,
		listViewHref,
		clearFiltersHref,
		filtered,
		matchCount,
		wards: state.wards,
		calendarGroups,
		dayGroups,
		elsewhere: {
			found: elsewhereFound.slice(0, 6),
			moreCount: Math.max(0, elsewhereFound.length - 6),
			without: elsewhereWithout.slice(0, 3)
		},
		places: placeChoices,
		upcomingDays
	};
}
