import type { PageServerLoad } from './$types';
import { requireMember } from '../../lib/server/auth/google';
import { getDb } from '../../lib/server/db/client';
import { serviceAccountEmailOrNull } from '../../lib/server/mirror/fetch';
import { rowsToFix } from '../../lib/server/mirror/screens';
import { lastMatchedWords, parseReadError, readErrorWords } from '../../lib/words';

export const load: PageServerLoad = async (event) => {
	const { member, org } = requireMember(event);
	const lastMatched = lastMatchedWords(org.last_matched_at, org.time_zone);
	// A viewer sees the name and the last-matched line, nothing else.
	if (member.role !== 'organizer') return { orgName: org.name, role: member.role, lastMatched };
	const stored = org.last_read_error ? parseReadError(org.last_read_error) : null;
	const connected = Boolean(org.workbook_id);
	return {
		orgName: org.name,
		role: member.role,
		lastMatched,
		connected,
		readError: stored ? readErrorWords(stored.kind, stored.detail) : null,
		// The not-shared words say "the address below", so the address is shown with them.
		shareAddress: stored?.kind === 'not-shared' ? serviceAccountEmailOrNull() : null,
		toFix: connected && org.last_matched_at ? await rowsToFix(getDb(), org.id) : null
	};
};
