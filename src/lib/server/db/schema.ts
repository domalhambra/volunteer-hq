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
import type { TabCount } from '../../workbook/read';
import type { Cell } from '../../workbook/shape';
import type { ProblemKind } from '../../workbook/tabs/common';

export const org = pgTable('org', {
	id: uuid('id').primaryKey().defaultRandom(),
	name: text('name').notNull(),
	time_zone: text('time_zone').notNull().default('America/New_York'),
	mode: text('mode', { enum: ['mirror', 'moved'] })
		.notNull()
		.default('mirror'),
	workbook_id: text('workbook_id'),
	last_matched_at: timestamp('last_matched_at', { withTimezone: true }),
	last_read_error: text('last_read_error'),
	petition_on: boolean('petition_on').notNull().default(false)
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
		sees_private: boolean('sees_private').notNull().default(false),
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

const STATUS = ['pencilled', 'booked', 'confirmed', 'moved', 'cancelled'] as const;

/** The columns every mirrored table starts with. */
const mirrored = () => ({
	id: uuid('id').primaryKey().defaultRandom(),
	org_id: uuid('org_id')
		.notNull()
		.references(() => org.id),
	source_key: text('source_key').notNull(),
	source_row: integer('source_row').notNull()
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
		ankits_category: text('ankits_category'),
		volunteer_prospect: boolean('volunteer_prospect'),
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
		is_new: boolean('is_new').notNull().default(false)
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
		people_wanted: doublePrecision('people_wanted')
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
		// The Status cell reads Going.
		bookable: boolean('bookable').notNull(),
		// Confidential is ticked.
		private: boolean('private').notNull()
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
		spots: doublePrecision('spots').notNull()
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
		deliverer: text('deliverer'),
		campaign_contact: text('campaign_contact'),
		notes: text('notes'),
		wants_to_petition_near: text('wants_to_petition_near')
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
		estimate_as_of: date('estimate_as_of', { mode: 'string' })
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
		notes: text('notes')
	},
	(t) => [uniqueIndex('handoff_org_source_key_idx').on(t.org_id, t.source_key)]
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
		counts: jsonb('counts').$type<Record<string, TabCount>>()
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
