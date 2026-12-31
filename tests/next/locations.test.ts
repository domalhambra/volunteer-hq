import { afterEach, describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/next/schedule/locations'),
		data: {},
		state: {}
	}
}));

import { seedNewLook } from '../../src/lib/server/devNewLook';
import { choices } from '../../src/lib/server/next/choices';
import {
	formatAreaLabel,
	locationDetailPage,
	locationsListPage,
	mapLinkFor,
	scheduleLocationCounts
} from '../../src/lib/server/next/locations';
import { matchesLocation, withFind } from '../../src/lib/next/locations/find';
import { findSimilarPlaces } from '../../src/lib/next/locations/match';
import { locationsListUrl } from '../../src/lib/next/locations/urls';
import AddLocationForm from '../../src/lib/next/locations/AddLocationForm.svelte';
import EditLocationForm from '../../src/lib/next/locations/EditLocationForm.svelte';
import EditTimesForm from '../../src/lib/next/locations/EditTimesForm.svelte';
import LocationCalendar from '../../src/lib/next/locations/LocationCalendar.svelte';
import LocationList from '../../src/lib/next/locations/LocationList.svelte';
import LocationResults from '../../src/lib/next/locations/LocationResults.svelte';
import LocationTimeGrid from '../../src/lib/next/locations/LocationTimeGrid.svelte';
import ScheduleTabs from '../../src/lib/next/locations/ScheduleTabs.svelte';
import VisibilityToggle from '../../src/lib/next/locations/VisibilityToggle.svelte';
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

describe('pure location helpers', () => {
	test('formatAreaLabel puts Ward and Quadrant with no comma', () => {
		expect(formatAreaLabel('3', 'NW')).toBe('Ward 3 NW');
		expect(formatAreaLabel('6', null)).toBe('Ward 6');
		expect(formatAreaLabel(null, 'SE')).toBe('SE');
		expect(formatAreaLabel(null, null)).toBeNull();
	});

	test('mapLinkFor builds a Google Maps search URL', () => {
		expect(mapLinkFor('By the front steps on Elm Street.')).toBe(
			'https://www.google.com/maps/search/?api=1&query=By%20the%20front%20steps%20on%20Elm%20Street.'
		);
		expect(mapLinkFor('   ')).toBeNull();
	});

	test('findSimilarPlaces flags exact, abbreviated, substring, and typo matches', () => {
		const existing = [
			{ key: 'place:elm_street_library', name: 'Elm Street Library', href: '/next/schedule/locations/place%3Aelm_street_library', areaLabel: 'Ward 3 NW' },
			{ key: 'place:harbor_station', name: 'Harbor Station', href: '/next/schedule/locations/place%3Aharbor_station', areaLabel: 'Ward 6 SE' },
			{ key: 'place:cedar_park', name: 'Cedar Park', href: '/next/schedule/locations/place%3Acedar_park', areaLabel: 'Ward 4 NW' }
		];

		const exact = findSimilarPlaces('  elm street library ', existing);
		expect(exact).toHaveLength(1);
		expect(exact[0]).toMatchObject({ name: 'Elm Street Library', exact: true });

		const abbrev = findSimilarPlaces('Elm St Library', existing);
		expect(abbrev).toHaveLength(1);
		expect(abbrev[0]).toMatchObject({ name: 'Elm Street Library', exact: false });

		const typo = findSimilarPlaces('Harbor Staton', existing);
		expect(typo).toHaveLength(1);
		expect(typo[0]).toMatchObject({ name: 'Harbor Station', exact: false });

		const partial = findSimilarPlaces('Elm Street', existing);
		expect(partial.some((m) => m.name === 'Elm Street Library')).toBe(true);

		expect(findSimilarPlaces('Maple Plaza', existing)).toEqual([]);
	});

	test('locationsListUrl builds clean real links for tabs and sorts', () => {
		expect(locationsListUrl({ tab: 'recurring', sort: 'name', dir: 'asc' })).toBe('/next/schedule/locations');
		expect(locationsListUrl({ tab: 'oneoff', sort: 'name', dir: 'asc' })).toBe('/next/schedule/locations?tab=oneoff');
		expect(locationsListUrl({ tab: 'recurring', sort: 'ward', dir: 'asc' })).toBe('/next/schedule/locations?sort=ward');
		expect(locationsListUrl({ tab: 'recurring', sort: 'open', dir: 'desc' })).toBe('/next/schedule/locations?sort=open');
		expect(locationsListUrl({ tab: 'recurring', sort: 'signatures', dir: 'asc' })).toBe(
			'/next/schedule/locations?sort=signatures&dir=asc'
		);
	});
});

describe('finding a location', () => {
	const cedar = { name: 'Cedar Park', address: '100 Main Street', areaLabel: 'Ward 4 NW' };

	test('matches name, address, ward and quadrant, with or without a comma', () => {
		for (const q of ['', ' cedar ', 'MAIN', 'ward 4', 'ward 4, nw', 'nw']) expect(matchesLocation(cedar, q)).toBe(true);
		for (const q of ['ward 1', 'pier', 'se']) expect(matchesLocation(cedar, q)).toBe(false);
		expect(matchesLocation({ name: 'Pier Nine', address: null, areaLabel: null }, 'ward')).toBe(false);
	});

	test('a sort link keeps the search', () => {
		expect(withFind('/next/schedule/locations', ' ')).toBe('/next/schedule/locations');
		expect(withFind('/next/schedule/locations', 'a&b')).toBe('/next/schedule/locations?q=a%26b');
		expect(withFind('/next/schedule/locations?tab=oneoff', 'fair')).toBe('/next/schedule/locations?tab=oneoff&q=fair');
	});

	test('all three lists narrow on the server, so the search works without JavaScript', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const rec = await locationsListPage(db, org, { tab: 'recurring', q: 'cedar' });
		expect(rec.items.length).toBeGreaterThan(1);
		const recHtml = render(LocationList, { props: { data: rec } }).body;
		expect(recHtml.match(/class="loc-name /g) ?? recHtml.match(/class="loc-name"/g)).toHaveLength(1);
		const res = render(LocationResults, { props: { data: await locationsListPage(db, org, { tab: 'results', q: 'cedar' }) } }).body;
		expect(res).toContain('Cedar Park');
		expect(res).not.toContain('Market Hall');
		const none = render(LocationList, { props: { data: await locationsListPage(db, org, { tab: 'oneoff', q: 'zzz' }) } }).body;
		expect(none).toContain('No one-off location matches “zzz”.');
	});
});

describe('locationsListPage data loader', () => {
	test('loads Recurring Locations and One-Off Locations with Ward + Quadrant (no comma), times, next 7 days, and signatures', async () => {
		const { db, org } = await seeded();
		const counts = await scheduleLocationCounts(db, org);
		expect(counts.recurringCount).toBe(15);
		expect(counts.oneOffCount).toBe(3);

		const rec = await locationsListPage(db, org, { tab: 'recurring' });
		expect(rec.tab).toBe('recurring');
		expect(rec.items).toHaveLength(15);
		expect(rec.recurringCount).toBe(15);
		expect(rec.oneOffCount).toBe(3);
		expect(rec.upcomingShiftsCount).toBeGreaterThan(0);

		const elm = rec.items.find((i) => i.name === 'Elm Street Library');
		expect(elm).toBeDefined();
		expect(elm!.areaLabel).toBe('Ward 3 NW');
		expect(elm!.areaLabel).not.toContain(',');
		expect(elm!.timesSummary).toContain('4 to 6 pm');
		expect(elm!.href).toBe('/next/schedule/locations/place%3Aelm_street_library');
		expect(elm!.reported).toBeGreaterThan(0);
		expect(elm!.perShift).not.toBeNull();

		const oneOff = await locationsListPage(db, org, { tab: 'oneoff' });
		expect(oneOff.tab).toBe('oneoff');
		expect(oneOff.items).toHaveLength(3);
		expect(oneOff.items.some((i) => i.name === 'Winter Fair at Union Square')).toBe(true);
	});

	test('sorts accurately by name, ward, open spots, and signatures', async () => {
		const { db, org } = await seeded();

		const byWard = await locationsListPage(db, org, { sort: 'ward', dir: 'asc' });
		const wards = byWard.items.map((i) => Number(i.ward ?? 999));
		expect(wards).toEqual([...wards].sort((a, b) => a - b));

		const byOpen = await locationsListPage(db, org, { sort: 'open', dir: 'desc' });
		const opens = byOpen.items.map((i) => i.openNext7);
		expect(opens).toEqual([...opens].sort((a, b) => b - a));

		const bySigs = await locationsListPage(db, org, { sort: 'signatures', dir: 'desc' });
		const sigs = bySigs.items.map((i) => i.reported);
		expect(sigs).toEqual([...sigs].sort((a, b) => b - a));
	});
});

describe('locationDetailPage data loader', () => {
	test('loads detail data with address + map link, signatures, 4-week calendar, volunteer profile links, and time grid', async () => {
		const { db, org } = await seeded();
		const detail = await locationDetailPage(db, org, 'place:elm_street_library');
		expect(detail).not.toBeNull();
		if (!detail) return;

		expect(detail.name).toBe('Elm Street Library');
		expect(detail.areaLabel).toBe('Ward 3 NW');
		expect(detail.kindSummary).toBe('Ward 3 NW. Recurring, every week.');
		expect(detail.address).toContain('Elm Street');
		expect(detail.mapHref).toContain('google.com/maps');
		expect(detail.reported).toBeGreaterThan(0);
		expect(detail.perShift).not.toBeNull();
		expect(detail.weeks.length).toBeGreaterThanOrEqual(4);
		expect(detail.timeGrid.hasTimes).toBe(true);
		expect(detail.timeGrid.heading).toBe('Recurring Time Settings');
		expect(detail.timeGrid.columns).toHaveLength(7);

		const allShifts = detail.weeks.flatMap((w) => w.days.flatMap((d) => d.shifts));
		expect(allShifts.length).toBeGreaterThan(0);
		const bookedShift = allShifts.find((s) => s.bookings.length > 0);
		expect(bookedShift).toBeDefined();
		expect(bookedShift!.bookings[0].href).toMatch(/^\/next\/people\/.+/);

		expect(await locationDetailPage(db, org, 'place:does_not_exist')).toBeNull();
	});

	test('loads one-off event detail page with One-Off Time Settings', async () => {
		const { db, org } = await seeded();
		const detail = await locationDetailPage(db, org, 'event:winter_fair_union_square');
		expect(detail).not.toBeNull();
		if (!detail) return;

		expect(detail.kind).toBe('event');
		expect(detail.timeGrid.heading).toBe('One-Off Time Settings');
		expect(detail.timeGrid.isRecurring).toBe(false);
		expect(detail.allLocationsHref).toBe('/next/schedule/locations?tab=oneoff');
	});
});

describe('SSR rendering of location components', () => {
	test('renders ScheduleTabs, LocationList, AddLocationForm, EditLocationForm, VisibilityToggle, LocationCalendar, and LocationTimeGrid cleanly', async () => {
		const { db, org } = await seeded();
		const listData = await locationsListPage(db, org, { tab: 'recurring' });
		const detail = (await locationDetailPage(db, org, 'place:elm_street_library'))!;
		const formChoices = await choices(db, org);

		const tabsHtml = render(ScheduleTabs, {
			props: { active: 'recurring', upcomingShiftsCount: 40, recurringCount: 15, oneOffCount: 3 }
		}).body;
		expect(tabsHtml).toContain('Shifts');
		expect(tabsHtml).toContain('Recurring Locations');
		expect(tabsHtml).toContain('One-Off Locations');
		expect(tabsHtml).toContain('Results by Location');

		const resultsData = await locationsListPage(db, org, { tab: 'results', sort: 'reported' });
		expect(resultsData.tab).toBe('results');
		expect(resultsData.items.length).toBe(18);
		expect(resultsData.items[0].rank).toBe(1);
		const resultsHtml = render(LocationResults, { props: { data: resultsData } }).body;
		expect(resultsHtml).toContain('Most signatures');
		expect(resultsHtml).toContain('Most signatures per report');
		expect(resultsHtml).toContain('After-shift reports');
		expect(resultsHtml).not.toContain('—');

		const listHtml = render(LocationList, { props: { data: listData } }).body;
		expect(listHtml).toContain('Elm Street Library');
		expect(listHtml).toContain('Ward 3 NW');
		expect(listHtml).toContain('Add a Location');
		expect(listHtml).toContain('/next/schedule/locations?sort=ward');
		expect(listHtml).toContain('/next/schedule/locations?sort=open');
		expect(listHtml).toContain('/next/schedule/locations?sort=signatures');
		expect(listHtml).not.toContain('—');

		const addHtml = render(AddLocationForm, { props: { existingLocations: listData.existingLocations } }).body;
		expect(addHtml).toContain('action="/next/save?/addPlace"');
		expect(addHtml).toContain('name="name"');
		expect(addHtml).toContain('name="address"');
		expect(addHtml).toContain('name="ward"');
		expect(addHtml).toContain('name="quadrant"');
		expect(addHtml).toContain('name="notes"');

		const editHtml = render(EditLocationForm, {
			props: {
				locationKey: detail.key,
				kind: 'place',
				name: detail.name,
				address: detail.address,
				ward: detail.ward,
				quadrant: detail.quadrant,
				notes: detail.notes,
				conflicts: { address: false, ward: false, quadrant: false, notes: true },
				canSyncUpdate: true
			}
		}).body;
		expect(editHtml).toContain('To rename a location, use the Places tab of the spreadsheet.');
		expect(editHtml).toContain('hold different Notes values');

		const eventEditHtml = render(EditLocationForm, {
			props: {
				locationKey: 'event:winter_fair_union_square',
				kind: 'event',
				name: 'Winter Fair at Union Square',
				address: 'South tent',
				ward: '1',
				quadrant: null,
				notes: null,
				conflicts: { address: false, ward: false, quadrant: false, notes: false },
				canSyncUpdate: true
			}
		}).body;
		expect(eventEditHtml).not.toContain('name="quadrant"');

		const visHtml = render(VisibilityToggle, {
			props: {
				locationKey: detail.key,
				name: detail.name,
				shown: true,
				upcomingOpenShiftsCount: 4,
				upcomingBookedNames: ['Bram Sato', 'Priya Nair'],
				canSyncUpdate: true
			}
		}).body;
		expect(visHtml).toContain('Within about five minutes, the spreadsheet removes the open shifts at Elm Street Library.');
		expect(visHtml).toContain('Everyone booked (Bram Sato and Priya Nair) stays booked.');
		expect(visHtml).not.toContain('Display Shifts');
		expect(visHtml).not.toContain('Priority stars on single shifts');
		expect(visHtml).not.toContain('—');

		const visPinnedHtml = render(VisibilityToggle, {
			props: {
				locationKey: detail.key,
				name: detail.name,
				shown: true,
				upcomingOpenShiftsCount: 4,
				hasPinnedPriorityShift: true,
				upcomingBookedNames: [],
				canSyncUpdate: true
			}
		}).body;
		expect(visPinnedHtml).toContain('Everyone booked stays booked.');
		expect(visPinnedHtml).toContain('Priority stars on single shifts that are removed do not come back.');

		const restoreHtml = render(VisibilityToggle, {
			props: {
				locationKey: detail.key,
				name: detail.name,
				shown: false,
				upcomingOpenShiftsCount: 0,
				upcomingBookedNames: [],
				canSyncUpdate: true
			}
		}).body;
		expect(restoreHtml).toContain('Putting Elm Street Library back on the schedule adds the open shifts within about five minutes.');
		expect(restoreHtml).not.toContain('tick Display Shifts');
		expect(restoreHtml).not.toContain('—');

		const calHtml = render(LocationCalendar, {
			props: {
				locationKey: detail.key,
				locationName: detail.name,
				canEdit: true,
				choices: formChoices,
				weeks: detail.weeks,
				phoneDays: detail.phoneDays,
				calendarRangeEndWords: detail.calendarRangeEndWords
			}
		}).body;
		expect(calHtml).toContain('/next/people/');
		expect(calHtml).not.toContain('—');

		const gridHtml = render(LocationTimeGrid, {
			props: { grid: detail.timeGrid, locationName: detail.name }
		}).body;
		expect(gridHtml).toContain('4 to 6 pm');
		expect(gridHtml).toContain('3 spots');

		const timesEditHtml = render(EditTimesForm, {
			props: {
				locationKey: detail.key,
				kind: 'place',
				name: detail.name,
				today: detail.today,
				timeLines: detail.timeLines,
				upcomingBookedShifts: detail.upcomingBookedShifts,
				timesStatus: detail.timesStatus,
				upcomingDays: detail.upcomingDays
			}
		}).body;
		expect(timesEditHtml).toContain('action="/next/save?/placeTimes"');
		expect(timesEditHtml).toContain('Edit the Weekly Times for Elm Street Library');
		expect(timesEditHtml).toContain('Week After Saving');
		expect(timesEditHtml).toContain('Add Another Time');
		expect(timesEditHtml).toContain('Makes 1 shift a day: 4 to 6 pm');
		expect(timesEditHtml).not.toContain('—');

		const oneOffDetail = (await locationDetailPage(db, org, 'event:winter_fair_union_square'))!;
		const oneOffTimesHtml = render(EditTimesForm, {
			props: {
				locationKey: oneOffDetail.key,
				kind: 'event',
				name: oneOffDetail.name,
				today: oneOffDetail.today,
				timeLines: oneOffDetail.timeLines,
				upcomingBookedShifts: oneOffDetail.upcomingBookedShifts,
				timesStatus: oneOffDetail.timesStatus,
				upcomingDays: oneOffDetail.upcomingDays
			}
		}).body;
		expect(oneOffTimesHtml).toContain('Edit the Date and Times for Winter Fair at Union Square');
		expect(oneOffTimesHtml).toContain('Choose a Date');
		expect(oneOffTimesHtml).not.toContain('—');
	});
});
