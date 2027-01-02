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
};

export type SignatureTotals = {
	/** The headline on the workbook's Home tab, not verified; null with nothing counted yet. */
	collected: number | null;
	/** Good signatures in the signature checker's results: part of `collected`, never added to it. */
	verified: number | null;
	reported: number | null;
	checked: number | null;
	collectedMissing: string | null;
	verifiedMissing: string | null;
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
	/** Average collected signatures per day over the last seven days, or null with no daily history. */
	perDayLately: number | null;
	/** Estimated signatures counted per volunteer shift. */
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
	collected: number;
	evenPace: number | null;
	/** True for the last seven days ending on today. */
	recent: boolean;
};

export type HistorySeries = {
	/** First day with a dated count (ISO), or null when none exist. */
	startDate: string | null;
	/** "Thursday, January 7", or null when no dated count exists. */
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
	/** Shown when some collected signatures have no date, so no daily graph is drawn. */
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

/** What is known about the collected signatures. Reports nobody has counted are left out, as on Home. */
export type CollectedBreakdown = {
	total: number;
	verified: number;
	notValid: number;
	toCheck: number;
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
	goalFromSpreadsheet: boolean;
	readsWorkbook: boolean;
	goal: GoalInfo;
	totals: SignatureTotals;
	pace: PaceInfo;
	history: HistorySeries;
	volunteers: VolunteersBreakdown;
	collected: CollectedBreakdown;
	week: WeekCoverage;
};
