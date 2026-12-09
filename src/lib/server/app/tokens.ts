import { and, eq, isNull, inArray } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';

/** A long random token: 32 bytes, base64url. */
export const newToken = () => randomBytes(32).toString('base64url');

/** The person's scheduling link, made on first ask. */
export async function personToken(db: Db, orgId: string, personKey: string): Promise<string> {
	const scoped = forOrg(db, orgId);
	const [found] = await scoped.select(
		schema.token,
		and(eq(schema.token.person_key, personKey), eq(schema.token.kind, 'person'), isNull(schema.token.revoked_at))
	);
	if (found) return found.token;
	const [made] = await scoped.insert(schema.token, {
		token: newToken(),
		kind: 'person',
		person_key: personKey,
		created_at: new Date()
	});
	return made.token;
}

/** The person's live scheduling link, or null: never makes one (an old runner link must not mint a link the organizer turned off). */
export async function livePersonToken(db: Db, orgId: string, personKey: string): Promise<string | null> {
	const [found] = await forOrg(db, orgId).select(
		schema.token,
		and(eq(schema.token.person_key, personKey), eq(schema.token.kind, 'person'), isNull(schema.token.revoked_at))
	);
	return found?.token ?? null;
}

/**
 * Turns off the person's link and makes a new one. The runner links issued to
 * the person stop too: each leads to the scheduling link, so leaving them on would
 * undo "New link".
 */
export async function replacePersonToken(db: Db, orgId: string, personKey: string): Promise<string> {
	await forOrg(db, orgId).update(
		schema.token,
		{ revoked_at: new Date() },
		and(eq(schema.token.person_key, personKey), inArray(schema.token.kind, ['person', 'runner']), isNull(schema.token.revoked_at))
	);
	return personToken(db, orgId, personKey);
}

/** A one-use link for an ask or a runner's errand. */
export async function answerToken(
	db: Db,
	orgId: string,
	kind: 'ask' | 'runner',
	ref: { personKey?: string; bookingKey?: string; runId?: string }
): Promise<string> {
	const [made] = await forOrg(db, orgId).insert(schema.token, {
		token: newToken(),
		kind,
		person_key: ref.personKey ?? null,
		booking_key: ref.bookingKey ?? null,
		run_id: ref.runId ?? null,
		created_at: new Date()
	});
	return made.token;
}

/**
 * Finds a live token anywhere. The one lookup that is not scoped by group: the
 * token is how a volunteer, who has no sign-in, is known. It returns the token's
 * own group, and every later query is scoped to that group.
 */
export async function findToken(db: Db, token: string) {
	if (!/^[A-Za-z0-9_-]{40,}$/.test(token)) return null;
	const [row] = await db.select().from(schema.token).where(eq(schema.token.token, token));
	if (!row || row.revoked_at) return null;
	return row;
}

/** The ask link made when this booking was pencilled in, if it is still unused. */
export async function askTokenFor(db: Db, orgId: string, bookingKey: string): Promise<string | null> {
	const [row] = await forOrg(db, orgId).select(
		schema.token,
		and(eq(schema.token.booking_key, bookingKey), eq(schema.token.kind, 'ask'), isNull(schema.token.revoked_at))
	);
	return row?.token ?? null;
}

/**
 * The runner link for one planned run, made once, issued to the run's runner
 * at the time (`person_key`), so it only ever leads to that runner's scheduling link.
 */
export async function runnerTokenFor(db: Db, orgId: string, runId: string): Promise<string> {
	const scoped = forOrg(db, orgId);
	const [row] = await scoped.select(
		schema.token,
		and(eq(schema.token.run_id, runId), eq(schema.token.kind, 'runner'), isNull(schema.token.revoked_at))
	);
	if (row) return row.token;
	const [run] = await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, runId));
	return answerToken(db, orgId, 'runner', { runId, personKey: run?.runner_key ?? undefined });
}

/** C1: a run's runner changed, so its runner links stop working (they were the old runner's). */
export async function revokeRunnerTokens(t: Db, orgId: string, runId: string): Promise<void> {
	await forOrg(t, orgId).update(
		schema.token,
		{ revoked_at: new Date() },
		and(eq(schema.token.run_id, runId), eq(schema.token.kind, 'runner'), isNull(schema.token.revoked_at))
	);
}

/**
 * The group of a link that was turned off (its `revoked_at` is set), or null for
 * a token the app never made. The lookup is not scoped by group, for the same
 * reason `findToken` is not: the token is all a volunteer has.
 */
export async function turnedOff(db: Db, token: string) {
	if (!/^[A-Za-z0-9_-]{40,}$/.test(token)) return null;
	const [row] = await db.select().from(schema.token).where(eq(schema.token.token, token));
	if (!row || !row.revoked_at) return null;
	const [group] = await db.select().from(schema.org).where(eq(schema.org.id, row.org_id));
	return group ? { group } : null;
}

/**
 * Each person's scheduling link, in one read: live tokens are found together, and one
 * is made only for a person who has none yet. Pass only the people a link is
 * about to be written for.
 */
export async function personTokens(db: Db, orgId: string, personKeys: string[]): Promise<Map<string, string>> {
	const keys = [...new Set(personKeys)];
	if (!keys.length) return new Map();
	const scoped = forOrg(db, orgId);
	const found = await scoped.select(
		schema.token,
		and(inArray(schema.token.person_key, keys), eq(schema.token.kind, 'person'), isNull(schema.token.revoked_at))
	);
	const out = new Map(found.map((t) => [t.person_key!, t.token]));
	for (const key of keys) {
		if (out.has(key)) continue;
		const [made] = await scoped.insert(schema.token, { token: newToken(), kind: 'person', person_key: key, created_at: new Date() });
		out.set(key, made.token);
	}
	return out;
}
