import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';

export const weekRecipients = async (db: Db, orgId: string) =>
	(await forOrg(db, orgId).select(schema.week_recipient)).sort((a, b) => a.name.localeCompare(b.name));

export async function addRecipient(db: Db, orgId: string, name: string, email: string) {
	const clean = email.trim().toLowerCase();
	if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return false;
	const scoped = forOrg(db, orgId);
	const all = await scoped.select(schema.week_recipient);
	if (all.some((r) => r.email === clean)) return true;
	await scoped.insert(schema.week_recipient, { name: name.trim(), email: clean });
	return true;
}

export const removeRecipient = (db: Db, orgId: string, id: string) =>
	forOrg(db, orgId).delete(schema.week_recipient, eq(schema.week_recipient.id, id));
