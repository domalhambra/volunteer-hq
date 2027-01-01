/** Shared data shapes for booking a shift in place and filling an open shift. */

export type OpenShiftOption = {
	shift: string;
	date: string;
	dayLabel: string;
	timeLabel: string;
	whenLabel: string;
	place: string;
	ward: string | null;
	wardLabel: string | null;
	openSpots: number;
	priority: boolean;
	suggested: boolean;
	reason: string | null;
	overlap: string | null;
};

export type PersonShiftsData = {
	person: {
		key: string;
		name: string;
		href: string;
		wards: string[];
		wardsLine: string | null;
		canWork: string | null;
		/** What the records say about blank sheets already with the volunteer; null when none. */
		blanks: { count: number; words: string } | null;
	};
	suggested: OpenShiftOption[];
	all: OpenShiftOption[];
	wards: string[];
};

export type FitVolunteer = {
	key: string;
	name: string;
	href: string;
	wardsLine: string | null;
	canWork: string | null;
	reason: string;
	upcomingCount: number;
};

export type ShiftVolunteersData = {
	shift: {
		key: string;
		date: string;
		dayLabel: string;
		timeLabel: string;
		whenLabel: string;
		place: string;
		ward: string | null;
		wardLabel: string | null;
		priority: boolean;
		openSpots: number;
	};
	volunteers: FitVolunteer[];
};
