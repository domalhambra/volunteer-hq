/**
 * What the Overview page (`/next/overview`) shows. Made for the campaign
 * manager and the candidate: no volunteer name, phone number, email address,
 * or person key may appear anywhere in these types or their values.
 */

export type GoalInfo = {
	signatures: number | null;
	/** ISO date YYYY-MM-DD, or null when no deadline is set. */
	deadline: string | null;
	/** "Friday, February 12", or null when no deadline is set. */
	deadlineWords: string | null;
	daysLeft: number | null;
	/** Where the active goal came from. */
	source: 'workbook' | 'app' | 'none';
	/** Shown when the app holds a goal while the connected workbook's Home tab holds another. */
	workbookNote: string | null;
};

export type SignatureTotals = {
	verified: number | null;
	counted: number | null;
	reported: number | null;
	checked: number | null;
	verifiedMissing: string | null;
	countedMissing: string | null;
	reportedMissing: string | null;
};

export type PaceInfo = {
	/** "249 behind an even pace", "120 ahead of an even pace", "On an even pace", "Goal reached", or null. */
	statusWords: string | null;
	/** Compact form for narrow graph widths: "249 behind", "120 ahead", "On an even pace", "Goal reached". */
	statusShort: string | null;
	evenPace: number | null;
	behindBy: number;
	aheadBy: number;
	toGo: number | null;
	neededPerDay: number | null;
	/** Average verified signatures per day over the last seven days, or null with no verified history. */
	perDayLately: number | null;
	/** Estimated verified signatures per volunteer shift. */
	perShift: number;
	/** Estimated volunteer shifts needed to reach the goal. */
	shiftsNeeded: number;
};

export type HistoryPoint = {
	/** ISO date YYYY-MM-DD. */
	date: string;
	/** "Thursday, Jan 14" (always carries weekday). */
	label: string;
	/** "Jan 14" (for compact axis ticks). */
	shortLabel: string;
	verified: number;
	evenPace: number | null;
	/** True for the last seven days ending on today. */
	recent: boolean;
};

export type HistorySeries = {
	/** First day with a dated verified record (ISO), or null when none exist. */
	startDate: string | null;
	/** "Thursday, January 7", or null when no dated verified record exists. */
	startWords: string | null;
	/** Start of the even-pace line (campaign_start if set and earlier, else startDate). */
	paceStartDate: string | null;
	paceStartShort: string | null;
	/** End of the graph x-axis (deadline when after today, else today). */
	endDate: string | null;
	endShort: string | null;
	endFull: string | null;
	/** First day of the last-seven-days band (ISO), or null. */
	recentStartDate: string | null;
	points: HistoryPoint[];
	/** Shown when some verified signatures lack a date and are excluded from daily points. */
	undatedNote: string | null;
};

export type BarPiece = {
	id: string;
	n: number;
	label: string;
	tone: 's4' | 's3' | 's2' | 's1' | 'muted';
	note: string;
};

export type VolunteersBreakdown = {
	total: number;
	engaged: number;
	aboutTo: number;
	askAgain: number;
	resting: number;
	pieces: BarPiece[];
};

export type NotVerifiedBreakdown = {
	total: number;
	toCheck: number;
	toCount: number;
	toPickUp: number;
	pieces: BarPiece[];
};

export type WeekDay = {
	date: string;
	/** "Thursday, Jan 14". */
	label: string;
	shifts: number;
	withSomeone: number;
	open: number;
	priorityEmpty: number;
};

export type WeekCoverage = {
	shifts: number;
	withSomeone: number;
	open: number;
	priorityEmpty: number;
	days: WeekDay[];
};

export type Overview = {
	campaignName: string;
	today: string;
	/** "Thursday, January 14". */
	todayWords: string;
	canEditGoal: boolean;
	readsWorkbook: boolean;
	goal: GoalInfo;
	totals: SignatureTotals;
	pace: PaceInfo;
	history: HistorySeries;
	volunteers: VolunteersBreakdown;
	notVerified: NotVerifiedBreakdown;
	week: WeekCoverage;
};
