import {
	boolean,
	integer,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core';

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

// Minimal for now. A later migration adds the rest of the columns.
export const person = pgTable(
	'person',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		org_id: uuid('org_id')
			.notNull()
			.references(() => org.id),
		name: text('name').notNull(),
		source_key: text('source_key').notNull(),
		source_row: integer('source_row').notNull()
	},
	(t) => [uniqueIndex('person_org_source_key_idx').on(t.org_id, t.source_key)]
);
