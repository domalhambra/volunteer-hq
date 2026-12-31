import { sql } from 'drizzle-orm';
import {
	boolean,
	date,
	doublePrecision,
	index,
	integer,
	jsonb,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core';
import type { StoredHiddenPage } from '../../pages';
import type { TabCount } from '../../workbook/read';
import type { Cell } from '../../workbook/shape';
import type { ProblemKind } from '../../workbook/tabs/common';

/** A place the group sets sheets aside; `taker` is the member's email who takes sheets there, or null. */
export type DropSpot = { name: string; taker: string | null };
export type SheetHas = 'have' | 'print' | 'pickup' | 'dropoff' | 'unsure';
export type ReturnHow = 'pickup' | 'dropoff' | 'handover' | 'later';
export type ReportReturn = 'pickup' | 'dropoff' | 'handover' | 'keep' | 'none' | 'unsure';
export type GiverKind = 'runner' | 'spot' | 'member' | 'own';
/** `cancelled`, `moved:<date>`, `not_come`, `replaced`; `dropped` while a run its runner could not do waits for another (S11). */
/** `cancelled-kept`: a cancelled delivery the organizer settled, the runner keeping the sheets (S11); still off the plan. */
export type RunFlag = 'cancelled' | 'cancelled-kept' | 'not_come' | 'replaced' | 'dropped' | `moved:${string}`;

export const org = pgTable('org', {
	id: uuid('id').primaryKey().defaultRandom(),
	name: text('name').notNull(),
	time_zone: text('time_zone').notNull().default('America/New_York'),
	// mirror: the app reads the workbook. synced: it reads and writes it. moved: the app is the record.
	mode: text('mode', { enum: ['mirror', 'moved', 'synced'] })
		.notNull()
		.default('mirror'),
	workbook_id: text('workbook_id'),
	last_matched_at: timestamp('last_matched_at', { withTimezone: true }),
	last_read_error: text('last_read_error'),
	petition_on: boolean('petition_on').notNull().default(false),
	// Hideable pages other than Petition (`petition_on` is Petition's single source of truth).
	hidden_pages: jsonb('hidden_pages').$type<StoredHiddenPage[]>().notNull().default([]),
	// When the group moved over, and when the app first changed a record after it.
	// The move can be undone while first_change_at is null.
	moved_at: timestamp('moved_at', { withTimezone: true }),
	first_change_at: timestamp('first_change_at', { withTimezone: true }),
	// The public sign-up pages use this in their address.
	slug: text('slug').unique(),
	// The Onboarding form's address. A synced group sends a volunteer it cannot find there.
	setup_form_url: text('setup_form_url'),
	// How a volunteer reaches the organizer when their link is turned off. Each optional.
	contact_name: text('contact_name'),
	contact_phone: text('contact_phone'),
	contact_email: text('contact_email'),
	// Places sheets are set aside, up to 5 (S10). Empty until the organizer names one.
	drop_spots: jsonb('drop_spots').$type<DropSpot[]>().notNull().default([]),
	// Whether volunteers print their own sheets.
	print_own: boolean('print_own').notNull().default(false),
	// Whether any runner can take an unassigned run (spec 13.2). Off by default; no setting yet.
	runner_pool: boolean('runner_pool').notNull().default(false),
	// When sync was last turned on.
	sync_since: timestamp('sync_since', { withTimezone: true }),
	// A drain of this group's writes runs until then. A drain takes it only when it
	// is null or past, so two never run at once, and one stopped mid-run lets go when it ends.
	drain_until: timestamp('drain_until', { withTimezone: true }),
	// Dennis's words for the "before the shift" and "day contact" emails (Messages by step).
	// An edit clears the ready tick.
	before_shift_words: text('before_shift_words'),
	before_shift_ready: boolean('before_shift_ready').notNull().default(false),
	day_contact_words: text('day_contact_words'),
	day_contact_ready: boolean('day_contact_ready').notNull().default(false),
	// Set when an organizer confirms keeping People, Shifts, or Sheet log after a one-column sort hold; cleared on the next stored read.
	people_sort_accepted_at: timestamp('people_sort_accepted_at', { withTimezone: true }),
	shifts_sort_accepted_at: timestamp('shifts_sort_accepted_at', { withTimezone: true }),
	sheet_log_sort_accepted_at: timestamp('sheet_log_sort_accepted_at', { withTimezone: true })
});

export const member = pgTable(
	'member',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		org_id: uuid('org_id')
			.notNull()
			.references(() => org.id),
		// Stored lowercased. The code that writes a member lowercases it first.
		email: text('email').notNull(),
		role: text('role', { enum: ['organizer', 'viewer'] }).notNull(),
		// What the team calls this member. Optional; the part of the email before the @ stands in.
		name: text('name'),
		sees_private: boolean('sees_private').notNull().default(false),
		// When this member last opened Updates, and the start of the list they were shown.
		updates_seen_at: timestamp('updates_seen_at', { withTimezone: true }),
		updates_since: timestamp('updates_since', { withTimezone: true }),
		// The Pipeline view this organizer last chose (spec 8.1); null opens Highlights.
		pipeline_view: text('pipeline_view', { enum: ['highlights', 'board'] }),
		// Decides which group an address signs into when it belongs to more than one.
		created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [uniqueIndex('member_org_email_idx').on(t.org_id, t.email)]
);

export const session = pgTable('session', {
	id: uuid('id').primaryKey().defaultRandom(),
	org_id: uuid('org_id')
		.notNull()
		.references(() => org.id),
	member_id: uuid('member_id')
		.notNull()
		.references(() => member.id),
	token_hash: text('token_hash').notNull().unique(),
	expires_at: timestamp('expires_at', { withTimezone: true }).notNull()
});

// A system table like `org`: no org_id, because the operator is not in a group.
export const operator_session = pgTable('operator_session', {
	id: uuid('id').primaryKey().defaultRandom(),
	email: text('email').notNull(),
	token_hash: text('token_hash').notNull().unique(),
	expires_at: timestamp('expires_at', { withTimezone: true }).notNull()
});

// ---- The mirror: one table per kind of workbook record ----
//
// Every mirrored table carries org_id, the record's key from the reader
// (`source_key`, unique within a group) and the sheet row it came from. A
// reference to another mirrored record is that record's key (`person_key`,
// `shift_key`, ...), not its id, so a read can write the tables in any order.
// Workbook numbers are double precision: a cell may hold a fraction, and a read
// must not fail where the reader did not. Dates are ISO strings, times "HH:MM".

const STATUS = [
	'pencilled',
	'booked',
	'confirmed',
	'moved',
	'cancelled',
	'declined'
] as const;
export type BookingState = (typeof STATUS)[number];
/** The states that hold a spot. */
export const HOLDS_SPOT: readonly BookingState[] = ['pencilled', 'booked', 'confirmed'];
/** States whose Shifts row the app cleared (a no): its spot reads open again. */
export const CLEARED: readonly BookingState[] = ['declined'];

/** The columns every mirrored table starts with. */
const mirrored = () => ({
	id: uuid('id').primaryKey().defaultRandom(),
	org_id: uuid('org_id')
		.notNull()
		.references(() => org.id),
	source_key: text('source_key').notNull(),
	source_row: integer('source_row').notNull(),
	// The row's hidden ID cell, when the tab has one; null otherwise.
	sheet_id: text('sheet_id')
});

export const person = pgTable(
	'person',
	{
		...mirrored(),
		// Null only for a new person from a signup row with an email or phone and no name.
		name: text('name'),
		phone: text('phone'),
		email: text('email'),
		status: text('status'),
		last_contact: date('last_contact', { mode: 'string' }),
		next_step: text('next_step'),
		priority: text('priority'),
		follow_up_on: date('follow_up_on', { mode: 'string' }),
		interaction_notes: text('interaction_notes'),
		ankits_category: text('ankits_category'),
		volunteer_prospect: boolean('volunteer_prospect'),
		away_until: date('away_until', { mode: 'string' }),
		wants_to_petition_near: text('wants_to_petition_near'),
		home_quadrant: text('home_quadrant'),
		home_address: text('home_address'),
		zip: text('zip'),
		dc_resident: boolean('dc_resident'),
		notes: text('notes'),
		ward: doublePrecision('ward'),
		list_year: doublePrecision('list_year'),
		van_id: text('van_id'),
		unit: text('unit'),
		drop_off_instructions: text('drop_off_instructions'),
		usual_days: text('usual_days'),
		usual_times: text('usual_times'),
		// `People`, or the signup tab that first named a person not on People.
		source_tab: text('source_tab').notNull().default('People'),
		is_new: boolean('is_new').notNull().default(false),
		can_run_sheets: boolean('can_run_sheets').notNull().default(false),
		// People's "Onboarding form on file" (formerly "Setup form on file"; Yes, Staff or "Staff, not needed"). A synced group books no one without it.
		setup_on_file: boolean('setup_on_file').notNull().default(false),
		// People's "Requested buddy": the name as typed, by an organizer or the volunteer on their scheduling link.
		requested_buddy: text('requested_buddy'),
		// People's "Buddy" column (2026-12-10): Wants Buddy is true, No Buddy Wanted false, null when blank/unanswered.
		wants_buddy: boolean('wants_buddy'),
		// People's "Welcome email sent", as the workbook's script stamped it. Read only: the app never writes it.
		welcome_sent: text('welcome_sent'),
		// A buddy request the workbook does not show yet: the value saved (null: a removal) and when. App-only:
		// a read keeps it and puts it back over the cell until the cell says the same (2026-12-07).
		buddy_pending: text('buddy_pending'),
		buddy_pending_at: timestamp('buddy_pending_at', { withTimezone: true }),
		// When an organizer looked at a new sign-up, and who. Null holds a sign-up on the sign-up link. App-only: a read keeps it.
		reviewed_at: timestamp('reviewed_at', { withTimezone: true }),
		reviewed_by: text('reviewed_by'),
		// When the organizer first saw this person on Messages. The app's own: a read never writes it.
		first_seen_at: timestamp('first_seen_at', { withTimezone: true }),
		archived: boolean('archived').notNull().default(false)
	},
	(t) => [uniqueIndex('person_org_source_key_idx').on(t.org_id, t.source_key)]
);

export const place = pgTable(
	'place',
	{
		...mirrored(),
		// A Locations row with no name is listed, never placed.
		name: text('name').notNull(),
		area: text('area'),
		quadrant: text('quadrant'),
		days: text('days'),
		// No longer read from the workbook (Places lost the column, 2026-12-07); the app's own places still set it.
		people_wanted: doublePrecision('people_wanted'),
		address: text('address'),
		// The workbook's Places Send volunteers tick box: unticked, the place's open spots are offered nowhere.
		send_volunteers: boolean('send_volunteers').notNull().default(true),
		// The place is not set yet; a volunteer sees "Place to be confirmed".
		to_confirm: boolean('to_confirm').notNull().default(false),
		// The workbook's Places Priority tick box: its shifts are ◆ priorities, unless `shift.place_priority` says otherwise.
		priority: boolean('priority').notNull().default(false),
		archived: boolean('archived').notNull().default(false)
	},
	(t) => [uniqueIndex('place_org_source_key_idx').on(t.org_id, t.source_key)]
);

export const event = pgTable(
	'event',
	{
		...mirrored(),
		date: date('date', { mode: 'string' }).notNull(),
		event: text('event'),
		address: text('address'),
		// Places' Area: its ward, which volunteers filter by. Null on the old Events tab.
		area: text('area'),
		start_time: text('start_time'),
		end_time: text('end_time'),
		est_crowd: doublePrecision('est_crowd'),
		est_dc_residents: doublePrecision('est_dc_residents'),
		whos_going: text('whos_going'),
		// The Status cell as typed (Going, Maybe, ...): not the Shifts status words.
		status: text('status'),
		notes: text('notes'),
		shifts_placed: doublePrecision('shifts_placed'),
		confidential: boolean('confidential'),
		// Places' Send volunteers is ticked (the old Events tab: its Status reads Going).
		bookable: boolean('bookable').notNull(),
		// The old Events tab's Confidential is ticked. An event from Places is never private.
		private: boolean('private').notNull(),
		// The workbook's Places Priority tick box: its shifts are ◆ priorities, unless `shift.place_priority` says otherwise.
		priority: boolean('priority').notNull().default(false),
		archived: boolean('archived').notNull().default(false)
	},
	(t) => [uniqueIndex('event_org_source_key_idx').on(t.org_id, t.source_key)]
);

export const shift = pgTable(
	'shift',
	{
		...mirrored(),
		// Exactly one of place_key and event_key is set.
		place_key: text('place_key'),
		event_key: text('event_key'),
		date: date('date', { mode: 'string' }).notNull(),
		start_time: text('start_time').notNull(),
		end_time: text('end_time').notNull(),
		spots: doublePrecision('spots').notNull(),
		// Shifts' optional Priority checkbox: any non-cancelled, non-rescheduled row ticked marks the shift ★.
		priority: boolean('priority').notNull().default(false),
		// The IDs of the shift's open rows on Shifts (no Volunteer, no Status), in
		// sheet order, as the last read saw them. A synced booking fills one; null
		// for a shift read before this was kept.
		open_sheet_ids: jsonb('open_sheet_ids').$type<string[]>(),
		// Set when the place has several Places rows and their Info is in Order boxes disagree: whether the
		// row this shift belongs to is offered. Null: the place's or event's own switch decides (2026-12-30).
		offered: boolean('offered'),
		// The same for the Places rows' Priority boxes. Null: the place's or event's own tick decides (2026-12-30).
		place_priority: boolean('place_priority'),
		// The organizer's note from After a shift. The app's own: a read never writes it.
		after_note: text('after_note')
	},
	(t) => [uniqueIndex('shift_org_source_key_idx').on(t.org_id, t.source_key)]
);

export const booking = pgTable(
	'booking',
	{
		...mirrored(),
		person_key: text('person_key').notNull(),
		shift_key: text('shift_key').notNull(),
		state: text('state', { enum: STATUS }).notNull(),
		signatures: doublePrecision('signatures'),
		with_circulator: doublePrecision('with_circulator'),
		in_field_hands: doublePrecision('in_field_hands'),
		validated: doublePrecision('validated'),
		retriever: text('retriever'),
		campaign_contact: text('campaign_contact'),
		notes: text('notes'),
		wants_to_petition_near: text('wants_to_petition_near'),
		// Shifts' optional "Wants a buddy": true for Yes, false for No, null when not asked or the column is missing.
		// The volunteer answers it when booking; a synced group writes it to the row (2026-12-07 call, S3-25).
		wants_buddy: boolean('wants_buddy'),
		// Shifts' "Going with a friend" (2026-12-11). Unused since 2026-12-12 (B8): nothing reads or writes it; the column stays.
		going_with_friend: boolean('going_with_friend'),
		// Shifts' hidden Stack ID (2026-12-08): the Sheet log ID (column A) of the stack this shift's signatures go on.
		stack_sheet_id: text('stack_sheet_id'),
		// Shifts' optional Emails sent chips (Confirmation, Day-before, After-shift, No report).
		emails_sent: text('emails_sent'),
		// Bringing one more person, who takes no spot.
		plus_one: boolean('plus_one').notNull().default(false),
		// After the shift: showed, late or no-show.
		attendance: text('attendance', { enum: ['showed', 'late', 'no-show'] }),
		// When the organizer asked (pencilled in), and when the person answered.
		asked_at: timestamp('asked_at', { withTimezone: true }),
		answered_at: timestamp('answered_at', { withTimezone: true }),
		// workbook, organizer, volunteer, signup.
		source: text('source').notNull().default('workbook'),
		// The after-shift record was saved or skipped.
		after_done: boolean('after_done').notNull().default(false),
		// Who last changed the state: organizer or volunteer. A change by an
		// organizer to a booked person offers the "Shift changed" message.
		changed_by: text('changed_by'),
		// Why a booking was cancelled when the app has a word for it: 'swapped'
		// is a volunteer's old spot, released when a new one was booked.
		cancel_reason: text('cancel_reason'),
		// When the organizer first saw this booking on Messages. The app's own: a read never writes it.
		booked_seen_at: timestamp('booked_seen_at', { withTimezone: true })
	},
	(t) => [uniqueIndex('booking_org_source_key_idx').on(t.org_id, t.source_key)]
);

export const availability = pgTable(
	'availability',
	{
		...mirrored(),
		person_key: text('person_key').notNull(),
		name: text('name'),
		week_of: date('week_of', { mode: 'string' }).notNull(),
		mon: boolean('mon'),
		tue: boolean('tue'),
		wed: boolean('wed'),
		thu: boolean('thu'),
		fri: boolean('fri'),
		sat: boolean('sat'),
		sun: boolean('sun'),
		times_they_can_do: text('times_they_can_do'),
		areas_theyd_go_to: text('areas_theyd_go_to'),
		asked_on: date('asked_on', { mode: 'string' }),
		placed_that_week: doublePrecision('placed_that_week'),
		notes: text('notes')
	},
	(t) => [uniqueIndex('availability_org_source_key_idx').on(t.org_id, t.source_key)]
);

export const priority = pgTable(
	'priority',
	{
		...mirrored(),
		week_of: date('week_of', { mode: 'string' }).notNull(),
		// Each slot as typed, and the place or event key it matched (null when blank or unknown).
		place_or_event_1: text('place_or_event_1'),
		place_or_event_2: text('place_or_event_2'),
		place_or_event_3: text('place_or_event_3'),
		place_or_event_4: text('place_or_event_4'),
		place_or_event_1_key: text('place_or_event_1_key'),
		place_or_event_2_key: text('place_or_event_2_key'),
		place_or_event_3_key: text('place_or_event_3_key'),
		place_or_event_4_key: text('place_or_event_4_key'),
		notes: text('notes')
	},
	(t) => [uniqueIndex('priority_org_source_key_idx').on(t.org_id, t.source_key)]
);

/** No longer read or written (2026-12-22): Shifts' Priority replaced the Priority data tab. A later migration drops it. */
export const priority_star = pgTable(
	'priority_star',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		org_id: uuid('org_id')
			.notNull()
			.references(() => org.id),
		place: text('place').notNull(),
		place_key: text('place_key').notNull(),
		date: date('date', { mode: 'string' }).notNull(),
		row_number: integer('row_number').notNull()
	},
	(t) => [index('priority_star_org_date_idx').on(t.org_id, t.date)]
);

export const sheet_request = pgTable(
	'sheet_request',
	{
		...mirrored(),
		person_key: text('person_key').notNull(),
		date_asked: date('date_asked', { mode: 'string' }),
		volunteer: text('volunteer'),
		home_address: text('home_address'),
		home_quadrant: text('home_quadrant'),
		zip: text('zip'),
		sheets_needed: doublePrecision('sheets_needed'),
		who_delivers: text('who_delivers'),
		delivered: boolean('delivered'),
		notes: text('notes'),
		who_picks_up: text('who_picks_up'),
		next_pickup: date('next_pickup', { mode: 'string' }),
		signatures_on_hand: doublePrecision('signatures_on_hand'),
		estimate_as_of: date('estimate_as_of', { mode: 'string' }),
		// Sheet log's optional "Runner has sheets on": the day a runner took the completed sheets.
		runner_has_on: date('runner_has_on', { mode: 'string' })
	},
	(t) => [uniqueIndex('sheet_request_org_source_key_idx').on(t.org_id, t.source_key)]
);

export const handoff = pgTable(
	'handoff',
	{
		...mirrored(),
		person_key: text('person_key').notNull(),
		date: date('date', { mode: 'string' }).notNull(),
		what_happened: text('what_happened'),
		volunteer: text('volunteer'),
		handed_by_or_to: text('handed_by_or_to'),
		sheets: doublePrecision('sheets'),
		signatures: doublePrecision('signatures'),
		// The Where column. Named so no query has to quote a reserved word.
		where_text: text('where_text'),
		notes: text('notes'),
		// Set on handoffs to or from a runner, which make the runner ledger (C3).
		runner_key: text('runner_key')
	},
	(t) => [uniqueIndex('handoff_org_source_key_idx').on(t.org_id, t.source_key)]
);

/** Home data, history: one logged change to a signature count typed on Home. `change` is null on a starting point. */
export const count_change = pgTable(
	'count_change',
	{
		...mirrored(),
		on: date('on', { mode: 'string' }).notNull(),
		source: text('source').notNull(),
		with_circulator: doublePrecision('with_circulator').notNull().default(0),
		in_field_hands: doublePrecision('in_field_hands').notNull().default(0),
		validated: doublePrecision('validated').notNull().default(0),
		change: doublePrecision('change')
	},
	(t) => [uniqueIndex('count_change_org_source_key_idx').on(t.org_id, t.source_key)]
);

/** Home data, now: one signature count typed on Home (online, paid, an estimate), as it stands. */
export const count_source = pgTable(
	'count_source',
	{
		...mirrored(),
		source: text('source').notNull(),
		with_circulator: doublePrecision('with_circulator').notNull().default(0),
		in_field_hands: doublePrecision('in_field_hands').notNull().default(0),
		validated: doublePrecision('validated').notNull().default(0),
		as_of: date('as_of', { mode: 'string' })
	},
	(t) => [uniqueIndex('count_source_org_source_key_idx').on(t.org_id, t.source_key)]
);

/** The Email templates tab: one email as typed, with what the check made of it. */
export const email_template = pgTable(
	'email_template',
	{
		...mirrored(),
		subject: text('subject').notNull(),
		body: text('body').notNull(),
		tone: text('tone').notNull(),
		check: text('check').notNull(),
		mode: text('mode', { enum: ['off', 'draft', 'send'] })
	},
	(t) => [uniqueIndex('email_template_org_source_key_idx').on(t.org_id, t.source_key)]
);

/** Home data, Settings: one row, the workbook's goal, dates, weekly goal and overdue days. */
export const home_setting = pgTable(
	'home_setting',
	{
		...mirrored(),
		goal: doublePrecision('goal'),
		deadline: date('deadline', { mode: 'string' }),
		weekly_goal: doublePrecision('weekly_goal'),
		campaign_start: date('campaign_start', { mode: 'string' }),
		campaign_end: date('campaign_end', { mode: 'string' }),
		overdue_days: doublePrecision('overdue_days')
	},
	(t) => [uniqueIndex('home_setting_org_source_key_idx').on(t.org_id, t.source_key)]
);

export const signup_answer = pgTable(
	'signup_answer',
	{
		...mirrored(),
		tab: text('tab').notNull(),
		person_key: text('person_key').notNull(),
		name: text('name'),
		email: text('email'),
		phone: text('phone'),
		submitted_on: date('submitted_on', { mode: 'string' }),
		came_in_by: text('came_in_by'),
		answers: jsonb('answers').$type<{ question: string; answer: string }[]>().notNull()
	},
	(t) => [uniqueIndex('signup_answer_org_source_key_idx').on(t.org_id, t.source_key)]
);

/**
 * Columns on a mirrored table that only the app writes, by table name. A read
 * leaves them as they are: the workbook has no place for them.
 */
export const KEPT_ON_READ: Record<string, readonly string[]> = {
	person: ['reviewed_at', 'reviewed_by', 'first_seen_at', 'buddy_pending', 'buddy_pending_at'],
	place: ['to_confirm'],
	shift: ['after_note'],
	booking: ['plus_one', 'attendance', 'asked_at', 'answered_at', 'source', 'after_done', 'changed_by', 'booked_seen_at']
};

// ---- Reads: each run, its original rows, and the rows that need fixing ----

export const import_run = pgTable(
	'import_run',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		org_id: uuid('org_id')
			.notNull()
			.references(() => org.id),
		started_at: timestamp('started_at', { withTimezone: true }).notNull(),
		finished_at: timestamp('finished_at', { withTimezone: true }),
		ok: boolean('ok').notNull(),
		error_kind: text('error_kind'),
		// Rows in, placed and listed, per tab. Null for a run that read nothing.
		counts: jsonb('counts').$type<Record<string, TabCount>>(),
		// Each read tab's located headers and their 0-based columns. Header text only, never a value.
		columns: jsonb('columns').$type<Record<string, Record<string, number>>>()
	},
	(t) => [index('import_run_org_started_idx').on(t.org_id, t.started_at)]
);

// Every non-blank row of the last good read, as it was in the workbook.
export const import_row = pgTable(
	'import_row',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		org_id: uuid('org_id')
			.notNull()
			.references(() => org.id),
		run_id: uuid('run_id')
			.notNull()
			.references(() => import_run.id, { onDelete: 'cascade' }),
		tab: text('tab').notNull(),
		row_number: integer('row_number').notNull(),
		cells: jsonb('cells').$type<Cell[]>().notNull(),
		// Where the row went; both null when it was not placed.
		target_table: text('target_table'),
		target_key: text('target_key')
	},
	(t) => [index('import_row_org_tab_row_idx').on(t.org_id, t.tab, t.row_number)]
);

// The Problems list of the last good read. It never holds a cell value.
export const problem = pgTable(
	'problem',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		org_id: uuid('org_id')
			.notNull()
			.references(() => org.id),
		tab: text('tab').notNull(),
		row_number: integer('row_number').notNull(),
		kind: text('kind').$type<ProblemKind>().notNull(),
		// The exact header text. Named so no query has to quote a reserved word.
		column_name: text('column_name')
	},
	(t) => [index('problem_org_idx').on(t.org_id)]
);

// ---- The app's own records ----
//
// These are not mirrored: a read never touches them. In mirror mode they hold
// only what the workbook has no place for ("I sent it", "Not now", the week's
// recipients). They refer to people and shifts by key, which a read keeps stable.

const own = () => ({
	id: uuid('id').primaryKey().defaultRandom(),
	org_id: uuid('org_id')
		.notNull()
		.references(() => org.id)
});

/** A place's repeating shift: one weekday, one time range. */
export const shift_rule = pgTable('shift_rule', {
	...own(),
	place_key: text('place_key').notNull(),
	// 1 is Monday, 7 is Sunday.
	weekday: integer('weekday').notNull(),
	start_time: text('start_time').notNull(),
	end_time: text('end_time').notNull(),
	spots: integer('spots').notNull()
});

/** Good to know labels, Groups and parts of town. */
export const label = pgTable('label', {
	...own(),
	kind: text('kind', { enum: ['good-to-know', 'group', 'area'] }).notNull(),
	name: text('name').notNull()
});

export const person_label = pgTable('person_label', {
	...own(),
	person_key: text('person_key').notNull(),
	label_id: uuid('label_id')
		.notNull()
		.references(() => label.id, { onDelete: 'cascade' })
});

/** A dated note on a person. */
export const note = pgTable('note', {
	...own(),
	person_key: text('person_key').notNull(),
	at: timestamp('at', { withTimezone: true }).notNull(),
	by: text('by').notNull(),
	text: text('text').notNull()
});

/** Contact history: one line per call, text, email or message sent. */
export const contact = pgTable('contact', {
	...own(),
	person_key: text('person_key').notNull(),
	at: timestamp('at', { withTimezone: true }).notNull(),
	kind: text('kind').notNull(),
	by: text('by').notNull()
});

/** A reminder to get back to a person on a date. */
export const follow_up = pgTable('follow_up', {
	...own(),
	person_key: text('person_key').notNull(),
	due: date('due', { mode: 'string' }).notNull(),
	text: text('text').notNull(),
	how: text('how', { enum: ['call', 'email', 'text'] }),
	set_on: date('set_on', { mode: 'string' }),
	done_at: timestamp('done_at', { withTimezone: true })
});

/** "I sent it": a message the organizer says went out. `about` identifies the message. */
export const message_sent = pgTable(
	'message_sent',
	{
		...own(),
		about: text('about').notNull(),
		kind: text('kind').notNull(),
		person_key: text('person_key'),
		at: timestamp('at', { withTimezone: true }).notNull(),
		by: text('by').notNull()
	},
	(t) => [uniqueIndex('message_sent_org_about_idx').on(t.org_id, t.about)]
);

/** "Not now" on a needs-you item, until the given time. */
export const snooze = pgTable(
	'snooze',
	{
		...own(),
		item: text('item').notNull(),
		until: timestamp('until', { withTimezone: true }).notNull()
	},
	(t) => [uniqueIndex('snooze_org_item_idx').on(t.org_id, t.item)]
);

/** Who gets "The week". */
export const week_recipient = pgTable('week_recipient', {
	...own(),
	name: text('name').notNull(),
	email: text('email').notNull()
});

/**
 * A link: a person's Volunteer Scheduling Page or a runner's errand.
 * The token is kept so the organizer can send the link again; turning a link off
 * sets `revoked_at` and a new one is made.
 */
export const token = pgTable('token', {
	...own(),
	token: text('token').notNull().unique(),
	kind: text('kind', { enum: ['person', 'runner'] }).notNull(),
	person_key: text('person_key'),
	booking_key: text('booking_key'),
	run_id: uuid('run_id'),
	created_at: timestamp('created_at', { withTimezone: true }).notNull(),
	revoked_at: timestamp('revoked_at', { withTimezone: true }),
	used_at: timestamp('used_at', { withTimezone: true })
});

/** One history line. `before` and `after` are the record's fields, for Undo. */
export const change = pgTable(
	'change',
	{
		...own(),
		at: timestamp('at', { withTimezone: true }).notNull(),
		by: text('by').notNull(),
		words: text('words').notNull(),
		table_name: text('table_name').notNull(),
		record_key: text('record_key').notNull(),
		before: jsonb('before').$type<Record<string, unknown> | null>(),
		after: jsonb('after').$type<Record<string, unknown> | null>(),
		undone_at: timestamp('undone_at', { withTimezone: true }),
		// Set on the line an Undo wrote, pointing at the line it reversed.
		undoes: uuid('undoes'),
		// Every tracked write of one save shares one batch; Undo reverses the whole batch (PF9).
		batch: uuid('batch'),
		// Set on an Undo line whose reverse Sheet log writes the guards refused (W11).
		sheet_log_kept: boolean('sheet_log_kept').notNull().default(false)
	},
	(t) => [index('change_org_at_idx').on(t.org_id, t.at)]
);

/** The petition goal. One row per group. */
export const goal = pgTable('goal', {
	...own(),
	signatures: integer('signatures').notNull(),
	by_date: date('by_date', { mode: 'string' }),
	// After the move; while the workbook is read, Home's Settings win.
	weekly_signatures: integer('weekly_signatures'),
	overdue_days: integer('overdue_days')
});

/** "Record a check": how many signatures were checked, how many were good. */
export const signature_batch = pgTable('signature_batch', {
	...own(),
	date: date('date', { mode: 'string' }).notNull(),
	checked: integer('checked').notNull(),
	good: integer('good').notNull()
});

/** A planned delivery or pickup of petition sheets. */
export const sheet_run = pgTable('sheet_run', {
	...own(),
	kind: text('kind', { enum: ['delivery', 'pickup'] }).notNull(),
	// The volunteer the sheets go to or come from.
	person_key: text('person_key').notNull(),
	// Null while a run waits for a runner (S10, S11).
	runner: text('runner'),
	runner_key: text('runner_key'),
	date: date('date', { mode: 'string' }).notNull(),
	where_text: text('where_text'),
	sheets: integer('sheets'),
	signatures: integer('signatures'),
	done_at: timestamp('done_at', { withTimezone: true }),
	runner_knows: boolean('runner_knows').notNull().default(false),
	// The count the runner typed on Done (G13).
	taken: integer('taken'),
	flag: text('flag').$type<RunFlag>(),
	// A pickup's shift (Dom, 2026-12-06): the booking whose signatures it collects,
	// set when the pickup is made. Null on rows made before the link; those keep the date rule.
	booking_key: text('booking_key'),
	// A pickup's drop-off (Dom, 2026-12-06): the delivery run that brought that booking its sheets; null when none did.
	closes_run: uuid('closes_run'),
	// "When and where": one free-text line saved by the runner or an organizer, with who and when (spec 7, 10).
	when_where: text('when_where'),
	when_where_by: text('when_where_by'),
	when_where_at: timestamp('when_where_at', { withTimezone: true }),
	// The organizer who gave the run: their `who.by` identity, the member email, lowercased. "I can't do it" hands the run back to them.
	assigned_by: text('assigned_by'),
	// "Ask the runners": set on one run when the runner pool is on.
	asked: boolean('asked').notNull().default(false),
	// A pickup of blank sheets back (the board's "Get the blank sheets back", spec 8.2), never signed sheets. Read it through `isBlankPickup`.
	blank: boolean('blank').notNull().default(false)
});

/** The plan for the sheets of one booking: what the person has, who gives them, who collects them. */
export const sheet_plan = pgTable(
	'sheet_plan',
	{
		...own(),
		booking_key: text('booking_key').notNull(),
		person_key: text('person_key').notNull(),
		shift_key: text('shift_key').notNull(),
		has: text('has').$type<SheetHas>(),
		// The guess; null when skipped.
		sheets: integer('sheets'),
		deliver_to: text('deliver_to'),
		delivery_instructions: text('delivery_instructions'),
		want_by: date('want_by', { mode: 'string' }),
		pickup_at: text('pickup_at'),
		return_how: text('return_how').$type<ReturnHow>(),
		return_where: text('return_where'),
		// When someone answered the way back; null while it is the app's guess from how the sheets come (P3).
		return_answered_at: timestamp('return_answered_at', { withTimezone: true }),
		answered_at: timestamp('answered_at', { withTimezone: true }).notNull(),
		// `volunteer:<person key>` or the member's email.
		answered_by: text('answered_by').notNull(),
		assigned_at: timestamp('assigned_at', { withTimezone: true }),
		giver_kind: text('giver_kind').$type<GiverKind>(),
		giver: text('giver'),
		giver_day: date('giver_day', { mode: 'string' }),
		assigned_by: text('assigned_by'),
		stack_id: uuid('stack_id'),
		collector: text('collector'),
		collect_on: date('collect_on', { mode: 'string' })
	},
	(t) => [uniqueIndex('sheet_plan_org_booking_idx').on(t.org_id, t.booking_key)]
);

/** The after-event report of one booking. */
export const shift_report = pgTable(
	'shift_report',
	{
		...own(),
		booking_key: text('booking_key').notNull(),
		person_key: text('person_key').notNull(),
		shift_key: text('shift_key').notNull(),
		went: text('went', { enum: ['yes', 'no'] }).notNull(),
		signatures: integer('signatures'),
		sheets: integer('sheets'),
		busy: text('busy', { enum: ['busy', 'some', 'quiet'] }),
		go_back: text('go_back', { enum: ['yes', 'maybe', 'no'] }),
		note: text('note'),
		went_instead_to: text('went_instead_to'),
		return_how: text('return_how').$type<ReportReturn>(),
		return_where: text('return_where'),
		return_who_key: text('return_who_key'),
		return_when: text('return_when'),
		places: text('places'),
		started_at: timestamp('started_at', { withTimezone: true }),
		finished_at: timestamp('finished_at', { withTimezone: true }),
		answered_by: text('answered_by').notNull(),
		// The count the organizer chose when the volunteer's and the runner's differ (G13).
		count_final: integer('count_final'),
		count_from: text('count_from', { enum: ['report', 'run', 'other'] }),
		// Set when W2 skipped this report's count on With circulator, so Signatures reported leaves it out (W10).
		w2_skipped: boolean('w2_skipped').notNull().default(false),
		// Shifts cells skipped for no-row-id when the report ran; queued once the booking gets a row ID, then cleared.
		pending_cells: jsonb('pending_cells').$type<Record<string, string> | null>()
	},
	(t) => [uniqueIndex('shift_report_org_booking_idx').on(t.org_id, t.booking_key)]
);

/** One lot of paper with one person (W4). */
export const sheet_stack = pgTable(
	'sheet_stack',
	{
		...own(),
		person_key: text('person_key').notNull(),
		// The Sheet log row's ID once linked or claimed. Cleared when the row stops being this person's (W5).
		sheet_log_id: text('sheet_log_id'),
		sheets: integer('sheets'),
		opened_at: timestamp('opened_at', { withTimezone: true }).notNull(),
		closed_at: timestamp('closed_at', { withTimezone: true }),
		// Set when the link is dropped or released (W5); the stack claims nothing until "Link again".
		unlinked_at: timestamp('unlinked_at', { withTimezone: true })
	},
	(t) => [
		uniqueIndex('sheet_stack_org_log_idx')
			.on(t.org_id, t.sheet_log_id)
			.where(sql`${t.sheet_log_id} is not null`)
	]
);

/** A suggestion for who could run a run (G18). */
export const run_suggestion = pgTable('run_suggestion', {
	...own(),
	run_id: uuid('run_id').notNull(),
	by: text('by').notNull(),
	person_key: text('person_key'),
	name: text('name'),
	phone: text('phone'),
	note: text('note'),
	created_at: timestamp('created_at', { withTimezone: true }).notNull(),
	closed_at: timestamp('closed_at', { withTimezone: true })
});

/**
 * Own-time sheet requests ("Get sheets without picking a shift"): one row per request.
 * Each request stands alone and never links to a shift. Open until `closed_at`.
 */
export const sheet_ask = pgTable('sheet_ask', {
	...own(),
	person_key: text('person_key').notNull(),
	count: integer('count').notNull(),
	how: text('how', { enum: ['pickup', 'dropoff'] }).notNull(),
	deliver_to: text('deliver_to'),
	delivery_instructions: text('delivery_instructions'),
	plan_text: text('plan_text'),
	return_how: text('return_how', { enum: ['pickup', 'bring'] }),
	return_where: text('return_where'),
	back_by: date('back_by', { mode: 'string' }),
	anything_else: text('anything_else'),
	asked_at: timestamp('asked_at', { withTimezone: true }).notNull(),
	// The new lot of paper, so the request reaches the Sheet log and waits there until collected.
	stack_id: uuid('stack_id'),
	closed_at: timestamp('closed_at', { withTimezone: true })
});

/** Pre-stamped Sheet log rows with an ID and nothing else typed; replaced on each good synced read. */
export const sheet_log_open = pgTable(
	'sheet_log_open',
	{
		...own(),
		sheet_id: text('sheet_id').notNull(),
		row: integer('row').notNull()
	},
	(t) => [uniqueIndex('sheet_log_open_org_sheet_idx').on(t.org_id, t.sheet_id)]
);

// ---- Writes to the workbook (synced groups) ----

/**
 * The outbox: one change the app owes the workbook, found by the row's hidden ID.
 * `cells` are header text to value; `expect` are cells that must still read so
 * before the write (a booking's open row). `record` is the app's own copy of the
 * record as it was when the write was queued, so a read that lands before the
 * write keeps it. A write is pending until `written_at`; `held_at` means the row
 * changed in the sheet first, `given_up_at` that it failed 5 times. Both are
 * listed for an organizer, never dropped, until the organizer dismisses one.
 */
export const sheet_write = pgTable(
	'sheet_write',
	{
		...own(),
		tab: text('tab').notNull(),
		sheet_id: text('sheet_id').notNull(),
		kind: text('kind', { enum: ['update', 'append'] }).notNull(),
		cells: jsonb('cells').$type<Record<string, string>>().notNull(),
		expect: jsonb('expect').$type<Record<string, string>>(),
		record_key: text('record_key').notNull(),
		record: jsonb('record').$type<Record<string, unknown>>(),
		tries: integer('tries').notNull().default(0),
		last_error: text('last_error'),
		// The 1-based sheet row where the guard noticed an identity mismatch, for Problems (never logged with cell values).
		row_number: integer('row_number'),
		created_at: timestamp('created_at', { withTimezone: true }).notNull(),
		// When the next try may start; null until the first try, which may start at once. A drain
		// that takes the write moves it on first, so two drains never both send it.
		next_try_at: timestamp('next_try_at', { withTimezone: true }),
		written_at: timestamp('written_at', { withTimezone: true }),
		given_up_at: timestamp('given_up_at', { withTimezone: true }),
		held_at: timestamp('held_at', { withTimezone: true }),
		// An organizer saw a held or given-up write and set it aside (fixed it by hand,
		// or let it go). It leaves the Problems list; it never blocks turning sync off.
		dismissed_at: timestamp('dismissed_at', { withTimezone: true }),
		// Who and which shift, in words, made when the write was queued: "Casey Placeholder
		// at Test Plaza, Friday, December 5, 4 to 6 pm". Shown on Problems if the write is held
		// or given up, after a read has dropped the booking. Never logged.
		about: text('about'),
		// Set when a read dropped a held or given-up Shifts booking write (the volunteer no longer holds that shift).
		dropped_at: timestamp('dropped_at', { withTimezone: true }),
		// Plain notice for the volunteer's scheduling link ("Your spot on <day> at <place> ..."), built from app booking data only.
		volunteer_notice: text('volunteer_notice'),
		// Set when the volunteer dismisses the notice or books another shift.
		notice_seen_at: timestamp('notice_seen_at', { withTimezone: true })
	},
	(t) => [index('sheet_write_org_idx').on(t.org_id, t.written_at)]
);
