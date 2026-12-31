/**
 * Data shapes for `/next/schedule`. Built on the server by
 * `src/lib/server/next/schedule.ts` and drawn by `src/lib/next/schedule/*`.
 */
import type { TaskForm } from '../saves';
import type { StepId } from '../types';

export type ScheduleView = 'calendar' | 'list';
export type ScheduleSort = 'time' | 'place';
export type ScheduleFilter = 'all' | 'open' | 'nobody' | 'going' | 'priority' | 'sheets';

export type ScheduleParams = {
	view: ScheduleView;
	week: string;
	day: string | null;
	ward: string | null;
	priorityOnly: boolean;
	filter: ScheduleFilter;
	q: string;
	sort: ScheduleSort;
};

export type ScheduleBooking = {
	bookingKey: string;
	personKey: string;
	name: string;
	href: string;
	step: StepId;
	stepWords: string;
	hasSheets: boolean;
	sheetsSummary: string;
	taskTitle: string | null;
	emailNotified: boolean;
	noShow: boolean;
	reportedCount: number | null;
};

export type ScheduleShift = {
	key: string;
	date: string;
	dateWords: string;
	fullDateWords: string;
	start: string;
	end: string;
	startHour: number;
	endHour: number;
	startLabel: string;
	timeWords: string;
	placeKey: string;
	placeName: string;
	placeHref: string;
	placeWard: string | null;
	placeQuadrant: string | null;
	placeBookable: boolean;
	placePriority: boolean;
	shiftPriority: boolean;
	isPriority: boolean;
	spots: number;
	bookedCount: number;
	openSpots: number;
	openSpotsWords: string;
	bookedRatioWords: string;
	chipWhoText: string;
	isPast: boolean;
	leftEmpty: boolean;
	sheetsNote: string;
	sheetsNeeded: boolean;
	bookings: ScheduleBooking[];
	fillShiftForm: Extract<TaskForm, { kind: 'fillShift' }>;
};

export type PlacedHourShift = ScheduleShift & {
	lane: number;
	leftPct: number;
	widthPct: number;
};

export type ScheduleLocationRow = {
	placeKey: string;
	name: string;
	href: string;
	ward: string | null;
	quadrant: string | null;
	bookable: boolean;
	isPriorityPlace: boolean;
	hasPriority: boolean;
	byDay: Record<string, ScheduleShift[]>;
	dayLanes: {
		placed: PlacedHourShift[];
		laneCount: number;
	};
};

export type CalendarGroupItem =
	| { kind: 'heading'; key: string; label: string }
	| { kind: 'row'; row: ScheduleLocationRow };

export type WeekDaySummary = {
	iso: string;
	shortWeekday: string;
	dayNum: string;
	shortDate: string;
	fullDate: string;
	dateWords: string;
	isToday: boolean;
	isPast: boolean;
	shiftCount: number;
	goingCount: number;
	openCount: number;
	emptyPriorityCount: number;
	goingPreview: { startLabel: string; name: string; placeName: string }[];
	goingMoreCount: number;
	dayHref: string;
	listDayHref: string;
};

export type ListShiftGroup = {
	key: string;
	heading: string;
	placeKey: string | null;
	placeHref: string | null;
	placePriority: boolean;
	summary: string;
	shifts: ScheduleShift[];
};

export type ElsewhereHit = {
	shiftKey: string;
	date: string;
	dateWords: string;
	timeWords: string;
	placeName: string;
	personName: string | null;
	href: string;
};

export type ElsewhereUnbooked = {
	personKey: string;
	name: string;
	href: string;
};

export type PlaceChoice = {
	key: string;
	name: string;
	kind: 'place' | 'event';
	ward: string | null;
	eventDate: string | null;
};

export type DayChoice = {
	iso: string;
	label: string;
	shortLabel: string;
};

export type ScheduleData = {
	today: string;
	canEdit: boolean;
	upcomingCount: number;
	params: ScheduleParams;
	weekStart: string;
	weekEnd: string;
	weekRangeWords: string;
	activeDay: string | null;
	phoneDay: string;
	listDay: string;
	activeDayFullWords: string;
	listDayFullWords: string;
	weekDays: WeekDaySummary[];
	prevHref: string | null;
	nextHref: string | null;
	backToWeekHref: string | null;
	calendarViewHref: string;
	listViewHref: string;
	clearFiltersHref: string;
	filtered: boolean;
	matchCount: number;
	wards: string[];
	calendarGroups: CalendarGroupItem[];
	dayGroups: ListShiftGroup[];
	elsewhere: {
		found: ElsewhereHit[];
		moreCount: number;
		without: ElsewhereUnbooked[];
	};
	places: PlaceChoice[];
	upcomingDays: DayChoice[];
};
