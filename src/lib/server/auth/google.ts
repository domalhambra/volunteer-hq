import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import { desc, eq } from 'drizzle-orm';
import { Google } from 'arctic';
import type { Db } from '../db/client';
import { member } from '../db/schema';
import type { Member, Org } from './session';

/** A setting the app needs is not set. Names the variable only, never a value. */
export class MissingSettingError extends Error {
	constructor(readonly variable: string) {
		super(`${variable} is not set`);
		this.name = 'MissingSettingError';
	}
}

/** The variable's value, or a `MissingSettingError` naming it when it is unset or empty. */
function required(variable: string): string {
	const value = process.env[variable];
	if (!value) throw new MissingSettingError(variable);
	return value;
}

/**
 * Builds the Google client at request time, so the environment is never read at import.
 * Kit 3 deprecates `$env/dynamic/private`, so this reads `process.env`, as `getDb` does.
 * A missing setting throws `MissingSettingError` rather than sign-in failing later at Google.
 */
export function googleClient(): Google {
	return new Google(
		required('GOOGLE_CLIENT_ID'),
		required('GOOGLE_CLIENT_SECRET'),
		`${required('ORIGIN')}/sign-in/callback`
	);
}

/** Only these two scopes are ever requested. */
export const GOOGLE_SCOPES = ['openid', 'email'];

/** Is this address on the OPERATOR_EMAILS list (comma separated)? */
export function isOperator(
	email: string,
	list: string | undefined = process.env.OPERATOR_EMAILS
): boolean {
	const wanted = email.trim().toLowerCase();
	if (!wanted || !list) return false;
	return list
		.split(',')
		.map((e) => e.trim().toLowerCase())
		.some((e) => e === wanted);
}

/** The operator session's email, only while it is still on the list. De-listing revokes access. */
export function activeOperator(
	email: string | null,
	list: string | undefined = process.env.OPERATOR_EMAILS
): string | null {
	return email && isOperator(email, list) ? email : null;
}

/**
 * The member a verified Google address signs in as, or null. An address in more
 * than one group gets the most recently added membership.
 */
export async function memberForGoogle(
	db: Db,
	claims: { email: string; email_verified: boolean }
): Promise<Member | null> {
	if (!claims.email_verified) return null;
	const rows = await db
		.select()
		.from(member)
		.where(eq(member.email, claims.email.trim().toLowerCase()))
		.orderBy(desc(member.created_at), desc(member.id))
		.limit(1);
	return rows[0] ?? null;
}

/** Guards a page. Signed out goes to `/`; a viewer asking for an organizer page gets 403. */
export function requireMember(
	event: Pick<RequestEvent, 'locals'>,
	role?: 'organizer'
): { member: Member; org: Org } {
	const { member: m, org: o } = event.locals;
	if (!m || !o) redirect(303, '/');
	if (role === 'organizer' && m.role !== 'organizer') error(403, 'This page is for organizers.');
	return { member: m, org: o };
}
