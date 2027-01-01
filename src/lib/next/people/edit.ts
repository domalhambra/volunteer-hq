export type HomeEdit = {
	street: string;
	unit: string;
	quadrant: string;
	zip: string;
};

export type FollowUpEdit = {
	due: string;
	how: 'call' | 'email' | 'text';
	text: string;
};

export type UpcomingShiftEdit = {
	booking: string;
	when: string;
	place: string;
	/** Runner assigned to deliver blank sheets that have not arrived yet, if any. */
	runner: string | null;
};

export type ProfileNote = {
	text: string;
	from: string;
};

/** Raw fields needed to edit a volunteer's profile in place, loaded beside `Profile`. */
export type ProfileEdit = {
	home: HomeEdit;
	/** Full weekday names ("Monday".."Sunday") matching `SAVES.canWork`. */
	usualDays: string[];
	/** Lowercase plural parts ("mornings", "afternoons", "evenings") matching `SAVES.canWork`. */
	usualTimes: string[];
	/** True only when People's Email Status shows a Welcome email waiting for an address. */
	welcomeWaiting: boolean;
	followUp: FollowUpEdit | null;
	awayUntil: string | null;
	uninterested: boolean;
	upcoming: UpcomingShiftEdit[];
	/** Notes newest first, each with its day and who wrote the words. */
	notes: ProfileNote[];
	/** ISO day when the volunteer signed up, if known. */
	signedUpOn?: string | null;
	/** Readable day when the volunteer signed up (e.g. "Wednesday, Jan 13"). */
	signedUpDay?: string | null;
	/** What the volunteer wrote or said at signup, shown in quotation marks in the left card. */
	signupWords?: ProfileNote | null;
};
