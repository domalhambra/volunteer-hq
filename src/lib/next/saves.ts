/**
 * Every save the new look can make: the contract between the forms and the
 * server. A form posts to `/next/save?/<name>` with these fields, plus `back`
 * (the page to return to). `emails` says whether the save can make the
 * workbook's own scripts email a volunteer:
 *   never: no script watches the cells the save writes.
 *   may:   a script can send an email once the cell changes, if that email's mode is on.
 *   sends: the point of the save is that an email goes out.
 * The server refuses `may` and `sends` until a group is opened for them (`gate.ts`).
 */
export type EmailRisk = 'never' | 'may' | 'sends';
export type SaveSpec = { fields: readonly string[]; emails: EmailRisk; writes: string };

export const SAVES = {
	// A person
	star: { fields: ['person', 'on'], emails: 'never', writes: 'People: Priority' },
	runner: { fields: ['person', 'on'], emails: 'never', writes: 'People: Can deliver' },
	phone: { fields: ['person', 'phone'], emails: 'never', writes: 'People: Phone' },
	email: { fields: ['person', 'email'], emails: 'may', writes: 'People: Email' },
	home: { fields: ['person', 'street', 'unit', 'quadrant', 'zip'], emails: 'never', writes: 'People: Home address, Unit, Home quadrant, ZIP' },
	/** `ward` repeats, "1" to "8". */
	wards: { fields: ['person', 'ward'], emails: 'never', writes: 'People: Preferred areas to volunteer' },
	/** `day` and `time` repeat: "Monday", "evenings". */
	canWork: { fields: ['person', 'day', 'time'], emails: 'never', writes: 'People: Usual days, Usual times' },
	note: { fields: ['person', 'text'], emails: 'never', writes: 'People: Interaction notes' },
	/** `how`: call, email or text. `due`: a day, YYYY-MM-DD. */
	followUp: { fields: ['person', 'due', 'how', 'text'], emails: 'never', writes: 'People: Follow up on, Next step' },
	clearFollowUp: { fields: ['person'], emails: 'never', writes: 'People: Follow up on, Next step' },
	/** `how`: talked, left-message, no-answer, texted or emailed. */
	contacted: { fields: ['person', 'how'], emails: 'never', writes: 'People: Last contact, Status' },
	away: { fields: ['person', 'until'], emails: 'never', writes: 'People: Away until' },
	uninterested: { fields: ['person'], emails: 'never', writes: 'People: Status' },
	interested: { fields: ['person'], emails: 'never', writes: 'People: Status' },
	addPerson: { fields: ['name', 'phone', 'email'], emails: 'never', writes: 'People: a new row' },

	// A shift, for a person
	book: { fields: ['person', 'shift', 'hasSheets'], emails: 'may', writes: 'Shifts: Volunteer, Status' },
	cancelBooking: { fields: ['booking'], emails: 'may', writes: 'Shifts: Status' },

	// Blank sheets. `by`: "runner:<person key>", "team:<email>", "volunteer" (picks up) or "name:<words>".
	planBlank: { fields: ['booking', 'by', 'day', 'where', 'sheets'], emails: 'may', writes: 'Sheet log: Circulator, Sheets, Who delivers, Blank sheets handoff date, Handoff location' },
	blankReceived: { fields: ['booking', 'day'], emails: 'may', writes: 'Sheet log: Delivered on' },

	// After the shift
	report: { fields: ['booking', 'signatures', 'sheets'], emails: 'never', writes: 'Shifts: Status, Signatures' },
	noShow: { fields: ['booking'], emails: 'never', writes: 'Shifts: Status' },

	// Completed sheets. `by` as for blank sheets; "volunteer" drops the sheets off.
	planCompleted: { fields: ['booking', 'by', 'day', 'where'], emails: 'never', writes: 'Sheet log: Who collects, Collection scheduled, Collect at' },
	runnerHas: { fields: ['booking', 'day'], emails: 'never', writes: 'Sheet log: Runner has sheets on (new, hidden)' },
	completedReceived: { fields: ['booking', 'day'], emails: 'never', writes: 'Sheet log: Collected on' },
	count: { fields: ['booking', 'signatures'], emails: 'never', writes: 'Sheet log: Signatures counted' },
	checkResult: { fields: ['checked', 'verified', 'day'], emails: 'never', writes: 'the app only' },

	// Shifts and locations
	/** `day` repeats, YYYY-MM-DD: one shift on each. `start` and `end`: HH:MM. */
	addShift: { fields: ['place', 'day', 'start', 'end', 'spots'], emails: 'never', writes: 'Shifts: new rows' },
	shiftTime: { fields: ['shift', 'start', 'end'], emails: 'may', writes: 'Shifts: Start, End' },
	shiftSpots: { fields: ['shift', 'spots'], emails: 'never', writes: 'Shifts: rows added, or empty rows cancelled' },
	shiftPriority: { fields: ['shift', 'on'], emails: 'never', writes: 'Shifts: Pinned Priority' },
	/** The organizer decides nobody goes. */
	leaveEmpty: { fields: ['shift', 'on'], emails: 'never', writes: 'the app only' },
	addPlace: {
		fields: ['name', 'address', 'ward', 'quadrant', 'notes', 'kind', 'days', 'date', 'start', 'end', 'spots'],
		emails: 'never',
		writes: 'Places: a new row (and optional times with Display Shifts)'
	},
	editPlace: { fields: ['place', 'name', 'address', 'ward', 'quadrant', 'notes'], emails: 'never', writes: 'Places: Name, Address, Area, Quadrant, Notes' },
	/** Weekly or one-off times on Places. Open shifts have no volunteer, so nothing is emailed. */
	placeTimes: {
		fields: ['place', 'rowId', 'days', 'date', 'start', 'end', 'spots'],
		emails: 'never',
		writes: 'Places: Days (locations), Date (events), Start time, End time, Spots per shift, Info is in Order, Display Shifts (in Shifts tab)'
	},
	placePriority: { fields: ['place', 'on'], emails: 'never', writes: 'Places: Priority' },
	/** Off: volunteers no longer see the location; the spot script removes unbooked automatic shifts within about five minutes. Everyone booked stays booked. */
	showPlace: { fields: ['place', 'on'], emails: 'never', writes: 'Places: Info is in Order' },

	// The campaign
	/** The words of one email, in the marks the tab uses. Changes every later email of its kind. */
	emailWords: { fields: ['email', 'subject', 'body'], emails: 'may', writes: 'Email templates: subject, body' },
	goal: { fields: ['goal', 'deadline'], emails: 'never', writes: 'the app only' },

	// A save that could email was refused while emails are off, so there is nothing of its kind to undo.
	// Two guards keep Undo from starting an email: `saves/personUndo.ts` never puts a sending or
	// personal-draft Welcome Status back on People, and `sync/sheetLog.ts` refuses to put a held
	// Status back on Shifts when "How did it go?" could follow while `mayEmail()` is false.
	undo: { fields: ['change'], emails: 'never', writes: 'the cells the save wrote' }
} as const satisfies Record<string, SaveSpec>;

export type SaveName = keyof typeof SAVES;

/** What a save answers. `change` is the history line Undo takes back. */
export type Saved = { ok: true; words: string; change?: string; person?: string } | { ok: false; why: string };

/** The people and locations a form can offer. Read once per page. */
export type Choices = {
	/** Volunteers marked as runners. */
	runners: { key: string; name: string }[];
	team: { email: string; name: string }[];
	/** Where sheets change hands: the campaign's drop spots. */
	spots: string[];
	/** YYYY-MM-DD, the group's own day. */
	today: string;
};

/** The form that finishes a task. Null: nothing to fill in. */
export type TaskForm =
	| { kind: 'report'; booking: string }
	/** Book a shift, or set a day to follow up. */
	| { kind: 'contact'; person: string; first: boolean }
	/** Choose pickup or delivery. `dueDay` is the last useful day, the shift's own. */
	| { kind: 'planBlank'; booking: string; dueDay: string; sheets: number }
	| { kind: 'blankReceived'; booking: string }
	| { kind: 'planCompleted'; booking: string }
	| { kind: 'completedReceived'; booking: string }
	| { kind: 'count'; booking: string; reported: number | null }
	| { kind: 'checkResult'; waiting: number }
	/** Find someone for an open shift. */
	| { kind: 'fillShift'; shift: string };
