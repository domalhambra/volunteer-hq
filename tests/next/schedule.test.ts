import { afterEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/next/schedule'),
		data: {},
		state: {}
	}
}));
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import { choices } from '../../src/lib/server/next/choices';
import { packDayLanes, schedulePage } from '../../src/lib/server/next/schedule';
import { RUNS } from '../../src/lib/server/next/saves';
import { TRIAL_NOW } from '../../src/lib/server/next/clock';
import { scheduleUrl } from '../../src/lib/next/schedule/urls';
import type { ScheduleShift } from '../../src/lib/next/schedule/types';
import CalendarView from '../../src/lib/next/schedule/CalendarView.svelte';
import ListView from '../../src/lib/next/schedule/ListView.svelte';
import AddShiftsForm from '../../src/lib/next/schedule/AddShiftsForm.svelte';
import ShiftDetail from '../../src/lib/next/schedule/ShiftDetail.svelte';
import { testDb } from '../helpers/db';

afterEach(() => {
	vi.restoreAllMocks();
	delete process.env.VHQ_DEV;
});

async function seeded() {
	process.env.VHQ_DEV = 'newlook';
	const db = await testDb();
	const { org } = await seedNewLook(db);
	return { db, org };
}

describe('schedulePage data loader', () => {
	test('loads the week calendar with 7 days, priority locations first, ward groups, and real links', async () => {
		const { db, org } = await seeded();
		const data = await schedulePage(db, org);

		expect(data.today).toBe('2027-01-14');
		expect(data.params.view).toBe('calendar');
		expect(data.weekStart).toBe('2027-01-11');
		expect(data.weekEnd).toBe('2027-01-17');
		expect(data.weekDays).toHaveLength(7);
		expect(data.weekDays[3].iso).toBe('2027-01-14');
		expect(data.weekDays[3].isToday).toBe(true);
		expect(data.weekDays[3].shiftCount).toBe(37);
		expect(data.activeDay).toBeNull();
		expect(data.prevHref).toContain('week=2027-01-04');
		expect(data.nextHref).toContain('week=2027-01-18');
		expect(data.listViewHref).toContain('view=list');

		const rows = data.calendarGroups.filter((g) => g.kind === 'row');
		expect(rows.length).toBeGreaterThan(10);
		// Every location links to /next/schedule/locations/<key>
		for (const item of rows) {
			expect(item.row.href).toMatch(/^\/next\/schedule\/locations\/.+/);
		}
		// Priority heading appears before Ward headings when priority shifts exist, and Fern Hill Market is a priority location
		const headings = data.calendarGroups.filter((g) => g.kind === 'heading').map((h) => h.label);
		expect(headings[0]).toBe('★ Priority');
		expect(headings.some((h) => h.startsWith('Ward '))).toBe(true);
		const fern = rows.find((g) => g.row.name === 'Fern Hill Market');
		expect(fern?.row.isPriorityPlace).toBe(true);
		const firstWardIdx = data.calendarGroups.findIndex((g) => g.kind === 'heading' && g.label.startsWith('Ward '));
		const fernIdx = data.calendarGroups.findIndex((g) => g.kind === 'row' && g.row.name === 'Fern Hill Market');
		expect(fernIdx).toBeGreaterThan(-1);
		expect(fernIdx).toBeLessThan(firstWardIdx);
	});

	test('supports single-day hour view (?day=), Back to the Week link, and lane packing', async () => {
		const { db, org } = await seeded();
		const data = await schedulePage(db, org, { view: 'calendar', day: '2027-01-14' });

		expect(data.activeDay).toBe('2027-01-14');
		expect(data.activeDayFullWords).toBe('Thursday, January 14');
		expect(data.backToWeekHref).toBe('/next/schedule?week=2027-01-11');
		expect(data.prevHref).toContain('day=2027-01-13');
		expect(data.nextHref).toContain('day=2027-01-15');

		const withPlaced = data.calendarGroups
			.filter((g) => g.kind === 'row')
			.filter((g) => g.row.dayLanes.placed.length > 0);
		expect(withPlaced.length).toBeGreaterThan(5);
		for (const item of withPlaced) {
			for (const bar of item.row.dayLanes.placed) {
				expect(bar.leftPct).toBeGreaterThanOrEqual(0);
				expect(bar.widthPct).toBeGreaterThan(0);
				expect(bar.leftPct + bar.widthPct).toBeLessThanOrEqual(100.01);
			}
		}
	});

	test('filters by ward, Show Only Priority Shifts, search query, and List view sort', async () => {
		const { db, org } = await seeded();

		const byWard = await schedulePage(db, org, { ward: '3' });
		const wardRows = byWard.calendarGroups.filter((g) => g.kind === 'row');
		expect(wardRows.length).toBeGreaterThan(0);
		for (const item of wardRows) expect(item.row.ward).toBe('3');
		// Single-ward filter suppresses redundant ward headings
		expect(byWard.calendarGroups.filter((g) => g.kind === 'heading')).toHaveLength(0);

		const priOnly = await schedulePage(db, org, { priority: '1' });
		expect(priOnly.params.priorityOnly).toBe(true);
		const priShifts = priOnly.calendarGroups
			.filter((g) => g.kind === 'row')
			.flatMap((g) => Object.values(g.row.byDay).flat());
		expect(priShifts.length).toBeGreaterThan(0);
		for (const sh of priShifts) expect(sh.isPriority).toBe(true);

		const listByTime = await schedulePage(db, org, { view: 'list', day: '2027-01-14', sort: 'time' });
		expect(listByTime.dayGroups.length).toBeGreaterThan(0);
		expect(listByTime.dayGroups[0].heading).toMatch(/^Starts at /);

		const listByPlace = await schedulePage(db, org, { view: 'list', day: '2027-01-14', sort: 'place' });
		expect(listByPlace.dayGroups.length).toBeGreaterThan(0);
		expect(listByPlace.dayGroups[0].placeHref).toMatch(/^\/next\/schedule\/locations\//);
	});

	test('reflects leaveEmpty snooze and volunteer blank-sheets needs on shift rows', async () => {
		const { db, org } = await seeded();
		const before = await schedulePage(db, org, { view: 'list', day: '2027-01-14' });
		const allToday = before.dayGroups.flatMap((g) => g.shifts);
		const emptyShift = allToday.find((sh) => !sh.isPast && sh.bookedCount === 0)!;
		expect(emptyShift).toBeDefined();
		expect(emptyShift.leftEmpty).toBe(false);

		const fd = new FormData();
		fd.set('shift', emptyShift.key);
		fd.set('on', '1');
		const saved = await RUNS.leaveEmpty!({ db, org, by: 'maya@example.org', now: TRIAL_NOW }, fd);
		expect(saved.ok).toBe(true);

		const after = await schedulePage(db, org, { view: 'list', day: '2027-01-14' });
		const updated = after.dayGroups.flatMap((g) => g.shifts).find((sh) => sh.key === emptyShift.key)!;
		expect(updated.leftEmpty).toBe(true);
		expect(updated.openSpotsWords).toBe('Left empty');

		// Verify bookings carry step words, profile links, and sheets summaries
		const bookedShift = allToday.find((sh) => sh.bookings.length > 0)!;
		expect(bookedShift).toBeDefined();
		for (const b of bookedShift.bookings) {
			expect(b.href).toMatch(/^\/next\/people\//);
			expect(b.stepWords).toMatch(/^(Step \d of 8:|Temporarily Unavailable)/);
			expect(b.sheetsSummary.length).toBeGreaterThan(0);
		}
	});

	test('packDayLanes puts overlapping shifts into separate lanes', () => {
		const mk = (key: string, startHour: number, endHour: number) =>
			({ key, startHour, endHour }) as ScheduleShift;
		const { placed, laneCount } = packDayLanes([mk('a', 9, 12), mk('b', 10, 13), mk('c', 12, 14)]);
		expect(laneCount).toBe(2);
		expect(placed.find((p) => p.key === 'a')?.lane).toBe(0);
		expect(placed.find((p) => p.key === 'b')?.lane).toBe(1);
		expect(placed.find((p) => p.key === 'c')?.lane).toBe(0);
	});

	test('scheduleUrl preserves active filters and drops defaults', () => {
		const base = {
			view: 'calendar' as const,
			week: '2027-01-11',
			day: null,
			ward: '3',
			priorityOnly: true,
			filter: 'all' as const,
			q: '',
			sort: 'time' as const
		};
		expect(scheduleUrl(base, { view: 'list', day: '2027-01-14' })).toBe(
			'/next/schedule?view=list&week=2027-01-11&day=2027-01-14&ward=3&priority=1'
		);
		expect(scheduleUrl(base, { ward: null, priorityOnly: false, week: null })).toBe('/next/schedule');
	});

	test('Add Shifts choices list active places and 21 upcoming days starting today', async () => {
		const { db, org } = await seeded();
		const data = await schedulePage(db, org);
		expect(data.places.length).toBeGreaterThan(10);
		expect(data.upcomingDays).toHaveLength(21);
		expect(data.upcomingDays[0].iso).toBe('2027-01-14');
		expect(data.upcomingDays[0].label).toBe('Thursday, Jan 14');

		// Archived places are excluded from Add Shifts choices
		const first = data.places[0];
		await forOrg(db, org.id).update(schema.place, { archived: true }, eq(schema.place.source_key, first.key));
		const after = await schedulePage(db, org);
		expect(after.places.some((p) => p.key === first.key)).toBe(false);
	});

	test('SSR renders CalendarView, one-day hour grid, ListView, AddShiftsForm, and ShiftDetail without JavaScript', async () => {
		const { db, org } = await seeded();
		const [calData, dayData, listData, formChoices] = await Promise.all([
			schedulePage(db, org, { view: 'calendar' }),
			schedulePage(db, org, { view: 'calendar', day: '2027-01-14' }),
			schedulePage(db, org, { view: 'list', day: '2027-01-14' }),
			choices(db, org)
		]);

		const calHtml = render(CalendarView, { props: { data: calData, choices: formChoices } }).body;
		expect(calHtml).toContain('Previous Week');
		expect(calHtml).toContain('Next Week');
		expect(calHtml).toContain('Filter shifts');
		expect(calHtml).toContain('Priority');
		expect(calHtml).toContain('/next/schedule/locations/');
		expect(calHtml).not.toContain('—');

		const dayHtml = render(CalendarView, { props: { data: dayData, choices: formChoices } }).body;
		expect(dayHtml).toContain('Back to the Week');
		expect(dayHtml).toContain('Thursday, January 14');
		expect(dayHtml).toContain('8 am');

		const listHtml = render(ListView, { props: { data: listData, choices: formChoices } }).body;
		expect(listHtml).toContain('Show Only Priority Shifts');
		expect(listHtml).toContain('Who’s Going');
		expect(listHtml).toContain('By Time');
		expect(listHtml).toContain('By Location');
		expect(listHtml).toContain('Open Shift');
		expect(listHtml).not.toContain('—');

		const addHtml = render(AddShiftsForm, {
			props: { places: calData.places, upcomingDays: calData.upcomingDays, defaultDay: calData.today }
		}).body;
		expect(addHtml).toContain('Add Shifts');
		expect(addHtml).toContain('name="place"');
		expect(addHtml).toContain('name="day"');
		expect(addHtml).toContain('name="start"');
		expect(addHtml).toContain('name="end"');
		expect(addHtml).toContain('name="spots"');

		const bookedShift = listData.dayGroups.flatMap((g) => g.shifts).find((sh) => sh.bookings.length > 0 && !sh.isPast)!;
		const detailHtml = render(ShiftDetail, {
			props: { shift: bookedShift, canEdit: true, choices: formChoices }
		}).body;
		expect(detailHtml).toContain('Cancel the Shift');
		expect(detailHtml).toContain('No email goes out');
		expect(detailHtml).toContain('Edit Time');
		expect(detailHtml).toContain('− Spot');
		expect(detailHtml).toContain('+ Spot');
		expect(detailHtml).not.toContain('—');
	});
});
