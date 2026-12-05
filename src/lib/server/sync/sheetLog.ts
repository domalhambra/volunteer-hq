import { and, eq, isNotNull, ne } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { writesWorkbook } from '../app/mode';
import { ID_HEADER, TABS } from '../../workbook/shape';
import { knownCells, lastAppValue, queueWrite, replaceUntried, same, SHEET_LOG_TAB, stackAbout } from './outbox';
import type { Cells } from './sheets';

/** The Sheet log columns the app writes (W3). Never ID, Status, Signatures counted, Signatures verified or Notes. */
export const SHEET_LOG_WRITES = [
	'Circulator',
	'Sheets',
	'Plan to deliver',
	'Who delivers',
	'Deliver to',
	'Delivered on',
	'Due back',
	'Who picks up',
	'Pick up at',
	'Picked up on',
	'Signatures reported',
	'Reported on',
	'Petition Keeper',
	'Keeper received on'
] as const;
export type SheetLogHeader = (typeof SHEET_LOG_WRITES)[number];

/** The "on" columns: facts, written only on a press, never from a plan. */
export const SHEET_LOG_ON = ['Delivered on', 'Picked up on', 'Keeper received on'] as const;
type OnHeader = (typeof SHEET_LOG_ON)[number];

/** The "on" column each planned column freezes at once filled; null for a column that never freezes. */
export const FREEZES: Record<SheetLogHeader, OnHeader | null> = {
	Circulator: null,
	Sheets: null,
	'Plan to deliver': 'Delivered on',
	'Who delivers': 'Delivered on',
	'Deliver to': 'Delivered on',
	'Delivered on': null,
	'Due back': 'Picked up on',
	'Who picks up': 'Picked up on',
	'Pick up at': 'Picked up on',
	'Picked up on': null,
	'Signatures reported': 'Picked up on',
	'Reported on': 'Picked up on',
	'Petition Keeper': 'Keeper received on',
	'Keeper received on': null
};

export type SheetLogSkip = {
	header: SheetLogHeader | null;
	why: 'not-synced' | 'unlinked' | 'no-circulator' | 'no-open-row' | 'typed-by-hand' | 'frozen' | 'on-filled';
};

const WRITABLE = new Set<string>(SHEET_LOG_WRITES);
const filled = (v: string | undefined) => (v ?? '').trim() !== '';

/**
 * The person's newest Sheet log row not yet picked up (no `:back` step) and
 * held by no other stack: the row to link before claiming one (W3).
 */
async function linkable(t: Db, orgId: string, stackId: string, personKey: string): Promise<string | null> {
	const scoped = forOrg(t, orgId);
	const sr = schema.sheet_request;
	const rows = (await scoped.select(sr, and(eq(sr.person_key, personKey), isNotNull(sr.sheet_id)))).sort(
		(a, b) => b.source_row - a.source_row
	);
	for (const r of rows) {
		const [back] = await scoped.select(schema.handoff, eq(schema.handoff.source_key, `${r.source_key}:back`));
		if (back) continue;
		if (await heldByOther(t, orgId, stackId, r.sheet_id!)) continue;
		return r.sheet_id;
	}
	return null;
}

async function heldByOther(t: Db, orgId: string, stackId: string, sheetId: string): Promise<boolean> {
	const st = schema.sheet_stack;
	const held = await forOrg(t, orgId).select(st, and(eq(st.sheet_log_id, sheetId), ne(st.id, stackId)));
	return held.length > 0;
}

/** The lowest pre-stamped open Sheet log row that no stack holds. */
async function openRow(t: Db, orgId: string, stackId: string): Promise<string | null> {
	const open = (await forOrg(t, orgId).select(schema.sheet_log_open)).sort((a, b) => a.row - b.row);
	for (const o of open) if (!(await heldByOther(t, orgId, stackId, o.sheet_id))) return o.sheet_id;
	return null;
}

/**
 * Queues a stack's Sheet log cells (W3, W5, W6, W7), in the caller's
 * transaction; the caller drains after it commits. Nothing for a group that
 * does not write its workbook, or a stack whose link was dropped (until "Link
 * again"). A stack with no row links the person's open row first, else claims
 * the lowest open row, and only from a call that names Circulator and Sheets
 * together; with no open row left nothing is queued and Problems says so (W6).
 * Linking and claiming set `sheet_log_id` as system state, not tracked (PF10).
 *
 * Each cell is skipped when its "on" column is filled (frozen) or when it holds
 * words that are not the app's last value (Dennis typed them); a cell already
 * holding the value is left. A blank value is sent only with `clear`, which
 * blanks only cells still holding the app's last value, and never Circulator or
 * Sheets once any "on" column is filled. Every write expects Circulator as the
 * stack person's name (blank on a claim), the three "on" columns and each cell
 * written as the app last knew them (`knownCells`). One write per row per
 * change: an untried write for the row takes the change (`replaceUntried`),
 * else a new update is queued. After a clear, a row left holding nothing the
 * app did not write is let go, so it reads as open again.
 */
export async function queueSheetLog(
	t: Db,
	orgId: string,
	stackId: string,
	cells: Partial<Record<SheetLogHeader, string>>,
	opts: { clear?: boolean } = {}
): Promise<{ sheetId: string | null; queued: SheetLogHeader[]; skipped: SheetLogSkip[] }> {
	const refused = Object.keys(cells).filter((h) => !WRITABLE.has(h));
	if (refused.length > 0) throw new Error(`the app does not write ${refused.length === 1 ? 'that Sheet log column' : 'those Sheet log columns'}`);
	const none = (why: SheetLogSkip['why'], sheetId: string | null = null) => ({ sheetId, queued: [], skipped: [{ header: null, why }] });

	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return none('not-synced');
	const scoped = forOrg(t, orgId);
	const st = schema.sheet_stack;
	const [stack] = await scoped.select(st, eq(st.id, stackId));
	if (!stack) throw new Error('no such stack');
	if (stack.unlinked_at) return none('unlinked');
	const [person] = await scoped.select(schema.person, eq(schema.person.source_key, stack.person_key));
	const name = person?.name?.trim() ?? '';

	let sheetId = stack.sheet_log_id;
	let claiming = false;
	if (!sheetId) {
		sheetId = await linkable(t, orgId, stackId, stack.person_key);
		if (!sheetId) {
			if (!filled(cells.Circulator) || !filled(cells.Sheets)) return none('no-circulator');
			sheetId = await openRow(t, orgId, stackId);
			if (!sheetId) return none('no-open-row');
			claiming = true;
		}
		await scoped.update(st, { sheet_log_id: sheetId }, eq(st.id, stackId));
	}

	const headers = Object.keys(cells) as SheetLogHeader[];
	const known = await knownCells(t, orgId, SHEET_LOG_TAB, sheetId, [...new Set([...SHEET_LOG_ON, ...headers])]);
	const at = (h: string) => known[h] ?? '';
	const onFilled = SHEET_LOG_ON.some((h) => filled(at(h)));

	const send: Cells = {};
	const skipped: SheetLogSkip[] = [];
	for (const header of headers) {
		const value = cells[header] ?? '';
		const blank = !filled(value);
		if (blank && !opts.clear) continue;
		const on = FREEZES[header];
		if (on && filled(at(on))) {
			skipped.push({ header, why: 'frozen' });
			continue;
		}
		if (blank && (header === 'Circulator' || header === 'Sheets') && onFilled) {
			skipped.push({ header, why: 'on-filled' });
			continue;
		}
		if (same(at(header), value)) continue;
		if (filled(at(header))) {
			const last = await lastAppValue(t, orgId, SHEET_LOG_TAB, sheetId, header);
			if (last === null || !same(at(header), last)) {
				skipped.push({ header, why: 'typed-by-hand' });
				continue;
			}
		}
		send[header] = value;
	}

	const queued = Object.keys(send) as SheetLogHeader[];
	if (queued.length > 0) {
		const expect: Cells = { Circulator: claiming ? '' : name };
		for (const h of SHEET_LOG_ON) expect[h] = at(h);
		for (const h of queued) expect[h] = at(h);
		if (!(await replaceUntried(t, orgId, { tab: SHEET_LOG_TAB, sheetId, cells: send, expect }))) {
			await queueWrite(t, orgId, {
				tab: SHEET_LOG_TAB,
				sheetId,
				kind: 'update',
				cells: send,
				expect,
				recordKey: `stack:${stackId}`,
				about: stackAbout(name, stack.sheets ?? cells.Sheets)
			});
		}
	}

	if (opts.clear && (await holdsNothingElse(t, orgId, sheetId))) {
		await scoped.update(st, { sheet_log_id: null }, eq(st.id, stackId));
	}
	return { sheetId, queued, skipped };
}

/** Whether every cell of the row but its ID and Status (a formula) is blank as the app knows it, its queued clears counted. */
async function holdsNothingElse(t: Db, orgId: string, sheetId: string): Promise<boolean> {
	const headers = TABS.sheetLog.headers.filter((h) => h !== ID_HEADER);
	const known = await knownCells(t, orgId, SHEET_LOG_TAB, sheetId, headers);
	return headers.every((h) => !filled(known[h]));
}
