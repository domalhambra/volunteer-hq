import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { shortName } from '../../schedule/dates';
import { deleteTracked, inGroup, insertTracked, newBatch, updateTracked } from './history';

export const CONTACT_KINDS = {
	talked: 'We talked',
	'left-message': 'Left a message',
	'no-answer': 'No answer',
	'cant-help': "Can't help now",
	texted: 'Sent a text',
	emailed: 'Sent an email'
} as const;
export type ContactKind = keyof typeof CONTACT_KINDS;

/** The fields an organizer can change on a person, with their labels. */
export const PERSON_FIELDS = {
	name: 'Name',
	phone: 'Phone',
	email: 'Email',
	status: 'Status',
	next_step: 'Next step',
	home_address: 'Home address',
	unit: 'Unit',
	home_quadrant: 'Part of town',
	zip: 'ZIP',
	usual_days: 'Usual days',
	usual_times: 'Usual times',
	wants_to_petition_near: 'Preferred areas to volunteer',
	drop_off_instructions: 'Drop-off instructions',
	van_id: 'VAN ID',
	notes: 'Notes from the workbook'
} as const;
export type PersonField = keyof typeof PERSON_FIELDS;

async function nameOf(t: Db, orgId: string, key: string) {
	const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, key));
	return p ? shortName(p.name ?? p.email) : null;
}

/** One tap on "What happened just now?". Today's date is written down. */
export async function logContact(db: Db, orgId: string, by: string, key: string, kind: ContactKind) {
	return inGroup(db, orgId, async (t) => {
		const name = await nameOf(t, orgId, key);
		if (!name) return null;
		const words = `${CONTACT_KINDS[kind]}: ${name}.`;
		const { change } = await insertTracked(t, orgId, { by, words }, 'contact', {
			person_key: key,
			at: new Date(),
			kind,
			by
		});
		return { words: `Saved. ${words}`, change };
	});
}

/** Sets or clears the reminder to reach out again. */
export async function setFollowUp(
	db: Db,
	orgId: string,
	by: string,
	key: string,
	due: string | null,
	text: string
) {
	return inGroup(db, orgId, async (t) => {
		const name = await nameOf(t, orgId, key);
		if (!name) return null;
		const open = (
			await forOrg(t, orgId).select(schema.follow_up, eq(schema.follow_up.person_key, key))
		).filter((f) => !f.done_at);
		let change = '';
		for (const f of open) {
			change = (await updateTracked(t, orgId, { by, words: `Reminder for ${name} cleared.` }, 'follow_up', f.id, { done_at: new Date() }))!.change;
		}
		if (due) {
			const words = `Reminder set for ${name} on ${due}.`;
			change = (await insertTracked(t, orgId, { by, words }, 'follow_up', { person_key: key, due, text: text || 'Reach out again' })).change;
			return { words: `Saved. ${words}`, change };
		}
		return { words: `Saved. No reminder for ${name}.`, change: change || undefined };
	});
}

export async function addNote(db: Db, orgId: string, by: string, key: string, text: string) {
	return inGroup(db, orgId, async (t) => {
		const name = await nameOf(t, orgId, key);
		if (!name || !text.trim()) return null;
		const words = `Note added for ${name}.`;
		const { change } = await insertTracked(t, orgId, { by, words }, 'note', {
			person_key: key,
			at: new Date(),
			by,
			text: text.trim()
		});
		return { words: `Saved. ${words}`, change };
	});
}

/** Puts a person in or out of a label. Makes the label when a new name is given. */
export async function setLabel(
	db: Db,
	orgId: string,
	by: string,
	key: string,
	label: { id?: string; kind?: 'good-to-know' | 'group' | 'area'; name?: string },
	on: boolean
) {
	return inGroup(db, orgId, async (t) => {
		const name = await nameOf(t, orgId, key);
		if (!name) return null;
		const scoped = forOrg(t, orgId);
		let found = label.id
			? (await scoped.select(schema.label, eq(schema.label.id, label.id)))[0]
			: undefined;
		if (!found && label.name?.trim() && label.kind) {
			const all = await scoped.select(schema.label, eq(schema.label.kind, label.kind));
			found = all.find((l) => l.name.toLowerCase() === label.name!.trim().toLowerCase());
			if (!found) {
				found = (
					await insertTracked(t, orgId, { by, words: `New label: ${label.name.trim()}.` }, 'label', {
						kind: label.kind,
						name: label.name.trim()
					})
				).row as typeof schema.label.$inferSelect;
			}
		}
		if (!found) return null;
		const [link] = await scoped.select(
			schema.person_label,
			and(eq(schema.person_label.person_key, key), eq(schema.person_label.label_id, found.id))
		);
		if (on && !link) {
			const words = `${name} is marked ${found.name}.`;
			const { change } = await insertTracked(t, orgId, { by, words }, 'person_label', {
				person_key: key,
				label_id: found.id
			});
			return { words: `Saved. ${words}`, change };
		}
		if (!on && link) {
			const words = `${name} is no longer marked ${found.name}.`;
			const change = await deleteTracked(t, orgId, { by, words }, 'person_label', link.id);
			return { words: `Saved. ${words}`, change: change ?? undefined };
		}
		return { words: 'Nothing changed.' };
	});
}

/** Changes a person's fields. Only the fields in `PERSON_FIELDS`, plus the runner tick. */
export async function updatePerson(
	db: Db,
	orgId: string,
	by: string,
	key: string,
	fields: Partial<Record<PersonField, string | null>> & { can_run_sheets?: boolean; archived?: boolean }
) {
	return inGroup(db, orgId, async (t) => {
		const name = await nameOf(t, orgId, key);
		if (!name) return null;
		const set: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(fields)) {
			if (k in PERSON_FIELDS) set[k] = typeof v === 'string' ? v.trim() || null : null;
		}
		if (fields.can_run_sheets !== undefined) set.can_run_sheets = fields.can_run_sheets;
		if (fields.archived !== undefined) set.archived = fields.archived;
		if ('name' in set && !set.name) return { words: 'A person needs a name.', error: true };
		const words = fields.archived
			? `${name} is off the list.`
			: fields.can_run_sheets !== undefined && Object.keys(set).length === 1
				? fields.can_run_sheets
					? `${name} can deliver and pick up petition sheets.`
					: `${name} no longer delivers or picks up petition sheets.`
				: `Saved changes to ${name}.`;
		const done = await updateTracked(t, orgId, { by, words }, 'person', key, set);
		return { words: `Saved. ${words}`, change: done?.change };
	});
}

/** Adds a person by hand. Returns the new key. */
export async function addPerson(
	db: Db,
	orgId: string,
	by: string,
	fields: { name: string; phone?: string | null; email?: string | null; source?: string }
) {
	return inGroup(db, orgId, async (t) => {
		const key = `app:${randomUUID()}`;
		const words = `Added ${fields.name.trim()}.`;
		const { change } = await insertTracked(t, orgId, { by, words }, 'person', {
			source_key: key,
			source_row: 0,
			name: fields.name.trim(),
			phone: fields.phone?.trim() || null,
			email: fields.email?.trim().toLowerCase() || null,
			source_tab: fields.source ?? 'App',
			is_new: true
		});
		return { key, words: `Saved. ${words}`, change };
	});
}

/**
 * Where a person came in by a sign-up a stranger can make: the web form tabs the
 * workbook reader names ("Signups", "Form responses (raw)") and the moved
 * group's own sign-up page. Anything else (People, App, Imported list, Phone &
 * text signups) was put there by an organizer.
 */
export const HELD_SOURCES: readonly string[] = ['Signups', 'Form responses (raw)', 'Sign-up page'];

/** Held on the sign-up link: not yet reviewed, and they came in through the Onboarding form or the sign-up page. */
export function isHeld(p: Pick<typeof schema.person.$inferSelect, 'reviewed_at' | 'source_tab'>): boolean {
	return !p.reviewed_at && HELD_SOURCES.includes(p.source_tab);
}

/** An organizer has looked at a new sign-up. One tracked write, so Undo puts the hold back. */
export async function markReviewed(db: Db, orgId: string, by: string, key: string) {
	return inGroup(db, orgId, async (t) => {
		const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, key));
		if (!p) return null;
		const name = shortName(p.name ?? p.email);
		// A second mark changes nothing: the first reviewer and time stay.
		if (p.reviewed_at) return { words: `${name} is already reviewed.` };
		const words = `Marked ${name} reviewed.`;
		const done = await updateTracked(t, orgId, { by, words, batch: newBatch() }, 'person', key, {
			reviewed_at: new Date(),
			reviewed_by: by
		});
		return done ? { words: `Saved. ${words}`, change: done.change } : null;
	});
}
