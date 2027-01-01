import { eq, isNotNull } from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as schema from '../../db/schema';
import { forOrg } from '../../db/scope';
import { flush } from '../../app/book';
import { writesWorkbook } from '../../app/mode';
import { latestGoodRun } from '../../mirror/latestRun';
import { columnOf, knownCells, queueWrite, replaceUntried, type Writer } from '../../sync/outbox';
import type { Cells } from '../../sync/sheets';
import { statusKey } from '../../../workbook/cells';
import { norm } from '../../../workbook/keys';
import {
	CAN_DELIVER_HEADER,
	FOLLOW_UP_ON_HEADER,
	INTERACTION_NOTES_HEADER,
	PRIORITY_HEADER
} from '../../../workbook/shape';
import { formatPhone } from '../words';

export type Org = typeof schema.org.$inferSelect;
export type Person = typeof schema.person.$inferSelect;

/**
 * People Priority dropdown values. Live's dropdown reads 1 and 2; the Sandbox's still reads 1 High and 2 Medium.
 * Both are understood, and a save uses the spelling the workbook uses (`highWord`): a strict dropdown marks any other.
 */
export const PRIORITY_HIGH = '1';
export const PRIORITY_HIGH_LONG = '1 High';
export const PRIORITY_MEDIUM = '2';
export const PRIORITY_MEDIUM_LONG = '2 Medium';

/** People Can deliver Yes/No help column dropdown values (docs/handbook.md, docs/decisions.md 2026-12-11). */
export const CAN_DELIVER_YES = 'Yes';
export const CAN_DELIVER_NO = 'No';

/** People Status safe values (docs/status-definitions.md). */
export const STATUS_CALL_DONE_NO_WELCOME = "Onboard Call Done, Don't Welcome";
export const STATUS_UNINTERESTED = 'Currently Uninterested';

/** Status values that start a Welcome email (send or personal draft). Never written by any People save or Undo. */
export const SENDING_STATUSES = [
	'Onboard Call Done, Send Welcome',
	'Not Called, Send Welcome',
	'Onboard Call Done, Draft Personal Welcome',
	'Not Called, Draft Personal Welcome'
] as const;
const SENDING_STATUS_KEYS = new Set(SENDING_STATUSES.map(statusKey));

/** People Home quadrant allowed values (blank for outside DC). */
export const QUADRANTS = ['NW', 'NE', 'SE', 'SW'] as const;

export const isSendingStatus = (status: string | null | undefined): boolean =>
	SENDING_STATUS_KEYS.has(statusKey(status ?? ''));

/**
 * Status values that `contacted` with `talked` may move to `Onboard Call Done, Don't Welcome`:
 * blank, `Filled Out Onboard Form`, or a plain `Not Called` value. Every other Status stays.
 */
export function canMarkCallDone(status: string | null | undefined): boolean {
	const k = statusKey(status ?? '');
	return k === '' || k === 'filled out onboard form' || k === 'not called';
}

export const isHighPriority = (priority: string | null | undefined): boolean =>
	[PRIORITY_HIGH, PRIORITY_HIGH_LONG].some((w) => norm(w) === norm(priority ?? ''));

/** How this workbook spells the top priority: 1 High only when every mark on People is spelled the long way. */
export async function highWord(t: Db, orgId: string): Promise<string> {
	const marks = (await forOrg(t, orgId).select(schema.person, isNotNull(schema.person.priority))).map((p) => norm(p.priority ?? '')).filter(Boolean);
	const long = [PRIORITY_HIGH_LONG, PRIORITY_MEDIUM_LONG].map(norm);
	return marks.length > 0 && marks.every((m) => long.includes(m)) ? PRIORITY_HIGH_LONG : PRIORITY_HIGH;
}

export const isMediumPriority = (priority: string | null | undefined): boolean =>
	[PRIORITY_MEDIUM, PRIORITY_MEDIUM_LONG].some((w) => norm(w) === norm(priority ?? ''));

/** Hard guard: no People save or Undo may ever queue a sending Status value. */
export function assertSafePeopleCells(cells: Cells): void {
	if ('Status' in cells && isSendingStatus(cells.Status)) {
		throw new Error('Refused to queue a People Status value that starts a Welcome email');
	}
}

/**
 * Maps editable person DB fields to their People workbook column header.
 * Kept aligned with `PEOPLE_FIELD` in `src/lib/server/sync/outbox.ts`.
 */
export const DB_TO_PEOPLE_HEADER: Record<string, string> = {
	name: 'Name',
	phone: 'Phone',
	email: 'Email',
	status: 'Status',
	last_contact: 'Last contact',
	next_step: 'Next step',
	away_until: 'Away until',
	wants_to_petition_near: 'Preferred areas to volunteer',
	home_quadrant: 'Home quadrant',
	home_address: 'Home address',
	unit: 'Unit',
	zip: 'ZIP',
	usual_days: 'Usual days',
	usual_times: 'Usual times',
	priority: PRIORITY_HEADER,
	can_run_sheets: CAN_DELIVER_HEADER,
	follow_up_on: FOLLOW_UP_ON_HEADER,
	interaction_notes: INTERACTION_NOTES_HEADER
};

/** Optional People columns whose presence depends on the spreadsheet version. */
export const OPTIONAL_PEOPLE_HEADERS = new Set<string>([
	PRIORITY_HEADER,
	CAN_DELIVER_HEADER,
	FOLLOW_UP_ON_HEADER,
	INTERACTION_NOTES_HEADER,
	'Away until'
]);

/** Formats one person row's DB field into the People cell value the spreadsheet holds. */
export function personCellFromRow(row: Record<string, unknown>, header: string): string {
	switch (header) {
		case 'Name':
			return String(row.name ?? '');
		case 'Phone':
			return row.phone ? (formatPhone(String(row.phone)) ?? String(row.phone)) : '';
		case 'Email':
			return String(row.email ?? '');
		case 'Status':
			return String(row.status ?? '');
		case 'Last contact':
			return String(row.last_contact ?? '');
		case 'Next step':
			return String(row.next_step ?? '');
		case 'Away until':
			return String(row.away_until ?? '');
		case 'Preferred areas to volunteer':
			return String(row.wants_to_petition_near ?? '');
		case 'Home quadrant':
			return String(row.home_quadrant ?? '');
		case 'Home address':
			return String(row.home_address ?? '');
		case 'Unit':
			return String(row.unit ?? '');
		case 'ZIP':
			return String(row.zip ?? '');
		case 'Usual days':
			return String(row.usual_days ?? '');
		case 'Usual times':
			return String(row.usual_times ?? '');
		case PRIORITY_HEADER:
			return String(row.priority ?? '');
		case CAN_DELIVER_HEADER:
			return row.can_run_sheets === true ? CAN_DELIVER_YES : CAN_DELIVER_NO;
		case FOLLOW_UP_ON_HEADER:
			return String(row.follow_up_on ?? '');
		case INTERACTION_NOTES_HEADER:
			return String(row.interaction_notes ?? '');
		default:
			return '';
	}
}

/**
 * Whether the latest good read saw `header` on People:
 * - `'present'`: confirmed on the tab
 * - `'missing'`: a good read ran and the header was absent
 * - `'unknown'`: no good read has been recorded yet (e.g. local preview)
 */
export async function peopleColumnStatus(t: Db, orgId: string, header: string): Promise<'present' | 'missing' | 'unknown'> {
	const run = await latestGoodRun(t, orgId);
	const cols = run?.columns?.['People'];
	if (!cols) return 'unknown';
	return columnOf(cols, header, 'People') !== undefined ? 'present' : 'missing';
}

/** Loads a non-archived person and checks the synced `sheet_id` rule. */
export async function loadEditablePerson(
	t: Db,
	org: Org,
	personKey: string
): Promise<{ ok: true; person: Person; name: string } | { ok: false; why: string }> {
	if (!personKey) return { ok: false, why: 'Not saved. No volunteer was named.' };
	const [p] = await forOrg(t, org.id).select(schema.person, eq(schema.person.source_key, personKey));
	if (!p || p.archived) return { ok: false, why: 'Not saved. The volunteer could not be found.' };
	const name = (p.name ?? '').trim() || p.email || 'The volunteer';
	if (writesWorkbook(org.mode) && !p.sheet_id) {
		return { ok: false, why: `Not saved. ${name} has no row ID on People yet, so the app cannot write to the spreadsheet.` };
	}
	return { ok: true, person: p, name };
}

/**
 * Queues an update to one person's People row in a synced group, expecting each
 * target cell as last known (`knownCells`, falling back to `beforeRow` when no
 * read exists yet). Folds into an untried write when possible.
 */
export async function queuePeopleUpdate(
	t: Db,
	org: Org,
	person: Person,
	beforeRow: Record<string, unknown>,
	cells: Cells,
	about: string
): Promise<boolean> {
	if (!writesWorkbook(org.mode)) return false;
	const headers = Object.keys(cells);
	if (headers.length === 0) return false;
	assertSafePeopleCells(cells);
	if (!person.sheet_id) throw new Error('Missing sheet_id for synced People update');

	const known = await knownCells(t, org.id, 'People', person.sheet_id, headers);
	const expect: Cells = {};
	for (const h of headers) {
		expect[h] = h in known ? known[h] : personCellFromRow(beforeRow, h);
	}
	if (!(await replaceUntried(t, org.id, { tab: 'People', sheetId: person.sheet_id, cells, expect }))) {
		await queueWrite(t, org.id, {
			tab: 'People',
			sheetId: person.sheet_id,
			kind: 'update',
			cells,
			expect,
			recordKey: person.source_key,
			about
		});
	}
	return true;
}

/**
 * Drains pending writes after commit for a synced group, matching `book.ts`.
 * Never sends anything in the `VHQ_DEV=newlook` local preview.
 */
export async function flushIfSynced(db: Db, org: Org, now: Date, writer?: Writer): Promise<void> {
	if (!writesWorkbook(org.mode)) return;
	if (!writer && process.env.VHQ_DEV === 'newlook' && org.workbook_id === 'made-up-newlook') return;
	await flush(db, org.id, now, writer);
}
