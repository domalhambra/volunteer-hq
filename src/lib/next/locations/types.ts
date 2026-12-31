/**
 * Shared data shapes for `/next/schedule/locations` and
 * `/next/schedule/locations/[key]`.
 */
import type { DayChoice, PlaceChoice, ScheduleShift } from '../schedule/types';
import type { PlaceNameEntry } from './match';
import type { BookedShiftCheck } from './times';

export type LocationTimeLine = {
	sheetId: string | null;
	weekdays: number[];
	date: string | null;
	start: string;
	end: string;
	spots: number;
};

export type PlaceTimesStatus = {
	canEditTimes: boolean;
	cannotEditWhy: string | null;
	tickPending: boolean;
	scriptIssues: { label: string; reason: string }[];
};

export type LocationTab = 'recurring' | 'oneoff' | 'results';
export type LocationSortField = 'name' | 'ward' | 'open' | 'signatures';
export type ResultsSortField = 'reported' | 'perShift';
export type SortDir = 'asc' | 'desc';

export type LocationFieldConflicts = {
	address: boolean;
	ward: boolean;
	quadrant: boolean;
	notes: boolean;
};

export type LocationListItem = {
	key: string;
	kind: 'place' | 'event';
	name: string;
	href: string;
	ward: string | null;
	quadrant: string | null;
	/** "Ward 3 NW" (no comma), "Ward 3", "NW", or null. */
	areaLabel: string | null;
	address: string | null;
	mapHref: string | null;
	notes: string | null;
	priority: boolean;
	shown: boolean;
	visibilityLabel: 'Visible' | 'Off schedule' | 'No times';
	visibilityOff: boolean;
	timesSummary: string;
	spotsSummary: string;
	shiftsNext7: number;
	openNext7: number;
	volunteersNext7: number;
	openNext7Words: string;
	volunteersNext7Words: string;
	upcomingOpenShiftsCount: number;
	hasPinnedPriorityShift?: boolean;
	upcomingBookedNames: string[];
	reported: number;
	counted: number;
	reportsCount: number;
	perShift: number | null;
	rank: number | null;
	conflicts: LocationFieldConflicts;
	canSyncUpdate: boolean;
	timeLines: LocationTimeLine[];
	upcomingBookedShifts: BookedShiftCheck[];
	timesStatus: PlaceTimesStatus;
};

export type LocationSortLink = {
	field: LocationSortField;
	label: string;
	href: string;
	active: boolean;
	dir: SortDir;
};

export type LocationsListData = {
	today: string;
	canEdit: boolean;
	tab: LocationTab;
	sort: LocationSortField;
	dir: SortDir;
	resultsSort: ResultsSortField;
	/** What the search field holds. The list itself is whole: the page narrows it. */
	q: string;
	upcomingShiftsCount: number;
	recurringCount: number;
	oneOffCount: number;
	items: LocationListItem[];
	sortLinks: LocationSortLink[];
	existingLocations: PlaceNameEntry[];
	upcomingDays: DayChoice[];
};

export type TimeGridBlock = {
	key: string;
	startHour: number;
	endHour: number;
	topPct: number;
	heightPct: number;
	timeText: string;
	spotsText: string;
};

export type TimeGridColumn = {
	key: string;
	kind: 'weekly' | 'once';
	label: string;
	shortLabel: string;
	blocks: TimeGridBlock[];
};

export type LocationTimeGrid = {
	isRecurring: boolean;
	heading: string;
	hasTimes: boolean;
	startHour: number;
	endHour: number;
	hours: { hour: number; label: string; topPct: number }[];
	columns: TimeGridColumn[];
};

export type LocationCalendarDay = {
	iso: string;
	monthShort: string;
	showMonth: boolean;
	dayNum: string;
	fullDate: string;
	isToday: boolean;
	isPast: boolean;
	shifts: ScheduleShift[];
};

export type LocationCalendarWeek = {
	weekStart: string;
	days: LocationCalendarDay[];
};

export type LocationSignaturePiece = {
	key: 'counted' | 'toCount' | 'toPickUp' | 'missing';
	label: string;
	count: number;
	pct: number;
};

export type LocationDetailData = {
	today: string;
	canEdit: boolean;
	canSyncUpdate: boolean;
	key: string;
	kind: 'place' | 'event';
	name: string;
	ward: string | null;
	quadrant: string | null;
	/** "Ward 3 NW" (no comma), "Ward 3", "NW", or null. */
	areaLabel: string | null;
	/** "Ward 3 NW. Recurring, every week." */
	kindSummary: string;
	address: string | null;
	mapHref: string | null;
	notes: string | null;
	priority: boolean;
	shown: boolean;
	visibilityLine: string;
	allLocationsHref: string;
	conflicts: LocationFieldConflicts;
	upcomingOpenShiftsCount: number;
	hasPinnedPriorityShift?: boolean;
	upcomingBookedNames: string[];
	// Signatures
	reported: number;
	counted: number;
	reportsCount: number;
	perShift: number | null;
	rank: number | null;
	rankWords: string | null;
	totalLocations: number;
	signaturePieces: LocationSignaturePiece[];
	signatureExtra: number;
	// Who's going
	openNext7: number;
	volunteersNext7: number;
	openSummary: string;
	volSummary: string;
	calendarRangeEndWords: string;
	weeks: LocationCalendarWeek[];
	phoneDays: LocationCalendarDay[];
	// Time settings
	timeGrid: LocationTimeGrid;
	timeLines: LocationTimeLine[];
	upcomingBookedShifts: BookedShiftCheck[];
	timesStatus: PlaceTimesStatus;
	// For Add Shifts at this location
	placeChoice: PlaceChoice;
	upcomingDays: DayChoice[];
};
