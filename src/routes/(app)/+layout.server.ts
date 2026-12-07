import type { LayoutServerLoad } from './$types';
import { member, takeFlash, workbookLink } from '../../lib/server/app/guard';
import { keepsReading } from '../../lib/server/app/mode';
import { getDb } from '../../lib/server/db/client';
import { readGroup, rowsToFix } from '../../lib/server/mirror/screens';
import { waitingFor } from '../../lib/server/app/waiting';
import { lastMatchedWords, parseReadError, readErrorWords } from '../../lib/words';

export const load: LayoutServerLoad = async (event) => {
	const { member: m, org } = member(event);
	const group = (await readGroup(getDb(), org.id)) ?? org;
	const organizer = m.role === 'organizer';
	const stored = group.last_read_error ? parseReadError(group.last_read_error) : null;
	return {
		frame: {
			orgName: group.name,
			who: m.email,
			role: m.role,
			mode: group.mode,
			petitionOn: group.petition_on,
			// After the move the workbook is not read, so the line says so.
			lastMatched:
				!keepsReading(group.mode)
					? 'You work in the app now. The workbook is no longer read.'
					: lastMatchedWords(group.last_matched_at, group.time_zone),
			readError: organizer && stored ? readErrorWords(stored.kind, stored.detail) : null,
			toFix:
				organizer && keepsReading(group.mode) && group.workbook_id && group.last_matched_at
					? await rowsToFix(getDb(), org.id)
					: null,
			workbook: organizer ? workbookLink(group.workbook_id) : null,
			/** Emails waiting across the four steps, for the pill after Messages (spec 5.1). Organizers only; no pill when it fails. */
			waiting: organizer ? await waitingFor(event, group, new Date()) : null,
			flash: takeFlash(event.cookies)
		}
	};
};
