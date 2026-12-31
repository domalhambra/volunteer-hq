import { error, json } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { RequestHandler } from './$types';
import { member } from '../../../../../lib/server/app/guard';
import { getDb } from '../../../../../lib/server/db/client';
import * as schema from '../../../../../lib/server/db/schema';
import { forOrg } from '../../../../../lib/server/db/scope';
import { nextOpen } from '../../../../../lib/server/next/gate';
import { parsePhone } from '../../../../../lib/workbook/cells';

export type PersonMatch = {
	key: string;
	name: string;
	href: string;
	by: 'phone' | 'email' | 'both';
};

/**
 * Checks whether a typed phone number or email address already belongs to a
 * volunteer in this group. Same gate and group checks as the `/next` pages.
 * The number and the address come in the body, never in the web address, which
 * servers and browsers keep.
 */
export const POST: RequestHandler = async (event) => {
	if (!nextOpen()) error(404, 'Not found');
	const { org } = member(event);

	const asked = (await event.request.json().catch(() => null)) as { phone?: unknown; email?: unknown } | null;
	const rawPhone = typeof asked?.phone === 'string' ? asked.phone.trim() : '';
	const rawEmail = typeof asked?.email === 'string' ? asked.email.trim().toLowerCase() : '';

	const parsedPhone = rawPhone ? parsePhone(rawPhone) : { digits: null, short: false };
	const wantPhone = parsedPhone.digits && !parsedPhone.short ? parsedPhone.digits : null;
	const wantEmail = rawEmail.includes('@') ? rawEmail : null;

	if (!wantPhone && !wantEmail) {
		return json({ matches: [] satisfies PersonMatch[] });
	}

	const rows = await forOrg(getDb(), org.id).select(schema.person, eq(schema.person.archived, false));
	const matches: PersonMatch[] = [];

	for (const p of rows) {
		const phoneMatch = Boolean(wantPhone && p.phone && parsePhone(p.phone).digits === wantPhone);
		const emailMatch = Boolean(wantEmail && (p.email ?? '').trim().toLowerCase() === wantEmail);
		if (!phoneMatch && !emailMatch) continue;
		matches.push({
			key: p.source_key,
			name: (p.name ?? '').trim() || 'Someone',
			href: `/next/people/${encodeURIComponent(p.source_key)}`,
			by: phoneMatch && emailMatch ? 'both' : phoneMatch ? 'phone' : 'email'
		});
	}

	return json({ matches });
};
