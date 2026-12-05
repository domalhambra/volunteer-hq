import { inArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT, type SheetHas } from '../db/schema';
import { forOrg } from '../db/scope';
import { count, dateField } from './forms';
import { firstName } from './petition';
import { saveSheetPlan, type PlanResult } from './sheetPlan';
import { members } from './settings';

export const HAS_ANSWERS: readonly SheetHas[] = ['have', 'print', 'pickup', 'dropoff', 'unsure'];

const text = (v: FormDataEntryValue | null) => (String(v ?? '').trim() === '' ? null : String(v).trim());

/** What the team calls a member, as Settings does. */
async function memberName(db: Db, orgId: string, email: string): Promise<string> {
	const m = (await members(db, orgId)).find((x) => x.email === email);
	return m?.name?.trim() || email.split('@')[0];
}

/**
 * The organizer answering the sheets questions for a volunteer (8.2): the
 * sheets form's fields, saved with the member as author. The bookings must all
 * be this person's. Answers the words for the flash, which name who answered.
 */
export async function answerForPerson(db: Db, orgId: string, by: string, personKey: string, form: FormData): Promise<PlanResult> {
	const keys = [...new Set(form.getAll('booking').map((k) => String(k).trim()).filter(Boolean))];
	if (keys.length === 0) return { ok: false, why: 'Choose a shift first.' };
	const rows = await forOrg(db, orgId).select(schema.booking, inArray(schema.booking.source_key, keys));
	if (rows.length !== keys.length || rows.some((b) => b.person_key !== personKey || !HOLDS_SPOT.includes(b.state))) {
		return { ok: false, why: 'That shift is not one of this person\'s.' };
	}
	const has = HAS_ANSWERS.find((h) => h === String(form.get('has') ?? ''));
	if (!has) return { ok: false, why: 'Choose one of the answers.' };
	const typed = text(form.get('sheets'));
	const sheets = typed === null ? null : count(typed);
	if (typed !== null && sheets === null) return { ok: false, why: 'Type a number of sheets.' };
	const done = await saveSheetPlan(db, orgId, by, keys, {
		has,
		sheets: has === 'unsure' ? null : sheets,
		deliverTo: has === 'dropoff' ? text(form.get('deliver_to')) : null,
		wantBy: dateField(form.get('want_by')),
		pickupAt: has === 'pickup' ? text(form.get('pickup_at')) : null
	});
	if (!done.ok) return done;
	const [person] = await forOrg(db, orgId).select(schema.person, inArray(schema.person.source_key, [personKey]));
	const who = await memberName(db, orgId, by);
	return { ...done, words: `Saved. Answered for ${firstName(person?.name)} by ${who}. ${done.words.replace(/^Saved\. /, '')}` };
}
