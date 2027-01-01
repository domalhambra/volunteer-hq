import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as schema from '../../db/schema';
import { forOrg } from '../../db/scope';
import { undo, type ChangeRow } from '../../app/history';
import { writesWorkbook } from '../../app/mode';
import { knownCells, queueWrite, replaceUntried, same } from '../../sync/outbox';
import { undoNextWithSheetLog } from '../../sync/sheetLog';
import type { Cells } from '../../sync/sheets';
import { parsePhone, parseYes } from '../../../workbook/cells';
import { CAN_DELIVER_HEADER } from '../../../workbook/shape';
import type { Saved } from '../../../next/saves';
import { possessive } from '../words';
import {
	assertSafePeopleCells,
	DB_TO_PEOPLE_HEADER,
	flushIfSynced,
	isSendingStatus,
	OPTIONAL_PEOPLE_HEADERS,
	peopleColumnStatus,
	personCellFromRow,
	type Org
} from './personSync';

/** The history's own words repeat what was saved ("Nell A. is at Fern Hill Market"), which reads as if the save still stands. */
const UNDONE = 'Undone. The change was taken back.';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

type PlannedPeopleRestore = {
	sheetId: string;
	recordKey: string;
	personName: string;
	cells: Cells;
	expect: Cells;
};

/**
 * Checks whether a prior write's expected cell value semantically agrees with
 * the `before` DB row, so Undo can restore exact formatting (such as blank vs
 * `No` on `Can deliver`, or original phone punctuation) without being fooled by
 * two saves folded into one untried write.
 */
function priorExpectMatchesBefore(header: string, expected: string, before: Record<string, unknown>): boolean {
	if (header === CAN_DELIVER_HEADER) {
		if (before.can_run_sheets === true) return parseYes(expected) === true;
		return expected.trim() === '' || parseYes(expected) === false;
	}
	if (header === 'Phone') {
		const wantDigits = String(before.phone ?? '').replace(/\D/g, '');
		const gotDigits = parsePhone(expected).digits;
		return wantDigits === gotDigits;
	}
	return same(expected, personCellFromRow(before, header));
}

function cleanHistoryWhy(why: string): string {
	if (why === 'It has changed again since, so the app cannot put it back.') {
		return 'Not undone. The record changed again since, so the app cannot put the old value back.';
	}
	if (why === 'It has been removed since.') {
		return 'Not undone. The record has been removed since.';
	}
	if (why === 'It is back already.') {
		return 'Not undone. The record is back already.';
	}
	if (why.startsWith('That change ')) {
		return `Not undone. ${why.replace(/^That change /, 'The change ')}`;
	}
	if (why.startsWith('This change ')) {
		return `Not undone. ${why.replace(/^This change /, 'The change ')}`;
	}
	return why;
}

/**
 * Runs Undo for `/next/save?/undo`:
 * - For batches touching `person`, reverses the batch in one transaction and,
 *   in a synced group, verifies every affected People cell is still as the save
 *   left it before queueing the old People values back.
 * - For all other batches (Sheet log, plans, reports, checks, bookings),
 *   delegates to `undoNextWithSheetLog`.
 */
export async function runNextUndo(db: Db, org: Org, by: string, now: Date, changeId: string): Promise<Saved> {
	const id = changeId.trim();
	if (!UUID.test(id)) return { ok: false, why: 'Not undone. The change record could not be found.' };

	const scoped = forOrg(db, org.id);
	const [line] = await scoped.select(schema.change, eq(schema.change.id, id));
	if (!line) return { ok: false, why: 'Not undone. The change record could not be found.' };
	if (line.undoes) return { ok: false, why: 'Not undone. An Undo cannot be undone. Make the change again.' };

	const batchLines = line.batch
		? (await scoped.select(schema.change, eq(schema.change.batch, line.batch))).filter((l) => !l.undoes)
		: [line];

	const touchesPerson = batchLines.some((l) => l.table_name === 'person');
	if (!touchesPerson) {
		const res = await undoNextWithSheetLog(db, org.id, id, by, now);
		if (!res.ok) return { ok: false, why: cleanHistoryWhy(res.why) };
		await flushIfSynced(db, org, now);
		return { ok: true, words: UNDONE };
	}

	const plannedRestores: PlannedPeopleRestore[] = [];
	const untriedAppendIds: string[] = [];

	const res = await undo(
		db,
		org.id,
		id,
		by,
		async (t) => {
			if (!writesWorkbook(org.mode)) return;
			if (untriedAppendIds.length > 0) {
				await forOrg(t, org.id).delete(schema.sheet_write, inArray(schema.sheet_write.id, untriedAppendIds));
			}
			for (const entry of plannedRestores) {
				assertSafePeopleCells(entry.cells);
				if (!(await replaceUntried(t, org.id, { tab: 'People', sheetId: entry.sheetId, cells: entry.cells, expect: entry.expect }))) {
					await queueWrite(t, org.id, {
						tab: 'People',
						sheetId: entry.sheetId,
						kind: 'update',
						cells: entry.cells,
						expect: entry.expect,
						recordKey: entry.recordKey,
						about: `Undo for ${entry.personName}`
					});
				}
			}
		},
		async (t, lines: ChangeRow[]): Promise<string | null> => {
			plannedRestores.length = 0;
			untriedAppendIds.length = 0;
			if (!writesWorkbook(org.mode)) return null;
			if (lines.some((l) => l.table_name === 'booking')) {
				return 'Not undone. Change bookings in the spreadsheet instead.';
			}

			const sw = schema.sheet_write;
			for (const l of lines) {
				if (l.table_name !== 'person') continue;

				// Undoing addPerson: only safe while the People append is still untried.
				if (!l.before && l.after) {
					const personName = String(l.after.name ?? '').trim() || 'The volunteer';
					const sheetId = typeof l.after.sheet_id === 'string' ? l.after.sheet_id : null;
					if (!sheetId) continue;
					const writes = await forOrg(t, org.id).select(
						sw,
						and(eq(sw.tab, 'People'), eq(sw.sheet_id, sheetId))
					);
					const sentOrTried = writes.some(
						(w) => w.written_at !== null || w.tries > 0 || w.next_try_at !== null || w.held_at !== null || w.given_up_at !== null
					);
					if (sentOrTried) {
						return `Not undone. ${personName} has already been sent to People in the spreadsheet, so remove the row in the spreadsheet instead.`;
					}
					for (const w of writes) untriedAppendIds.push(w.id);
					continue;
				}

				if (!l.before || !l.after) continue;
				const personName = String(l.after.name ?? l.before.name ?? '').trim() || 'The volunteer';
				const sheetId =
					typeof l.after.sheet_id === 'string'
						? l.after.sheet_id
						: typeof l.before.sheet_id === 'string'
							? l.before.sheet_id
							: null;
				if (!sheetId) {
					return `Not undone. ${personName} has no row ID on People yet, so the app cannot put the old values back.`;
				}

				const changedHeaders: string[] = [];
				for (const [field, header] of Object.entries(DB_TO_PEOPLE_HEADER)) {
					if (!sameJson(l.before[field], l.after[field])) {
						if (OPTIONAL_PEOPLE_HEADERS.has(header) && (await peopleColumnStatus(t, org.id, header)) === 'missing') {
							continue;
						}
						changedHeaders.push(header);
					}
				}
				if (changedHeaders.length === 0) continue;

				// Inspect active writes for this row to recover exact pre-save cell wording where safe.
				const rowWrites = (
					await forOrg(t, org.id).select(
						sw,
						and(eq(sw.tab, 'People'), eq(sw.sheet_id, sheetId), isNull(sw.held_at), isNull(sw.given_up_at))
					)
				).sort((a, b) => b.created_at.getTime() - a.created_at.getTime());

				const known = await knownCells(t, org.id, 'People', sheetId, changedHeaders);
				const restoreCells: Cells = {};
				const expectNow: Cells = {};

				for (const header of changedHeaders) {
					const matchingWrite = rowWrites.find((w) => header in w.cells);
					const expectedAfter =
						matchingWrite && same(matchingWrite.cells[header], personCellFromRow(l.after, header))
							? matchingWrite.cells[header]
							: personCellFromRow(l.after, header);
					const currentKnown = header in known ? known[header] : personCellFromRow(l.after, header);
					if (!same(currentKnown, expectedAfter)) {
						return `Not undone. ${header} for ${personName} changed in the spreadsheet since, so the app cannot put the old value back.`;
					}

					const priorExpect = matchingWrite?.expect?.[header];
					const restoreVal =
						priorExpect !== undefined && priorExpectMatchesBefore(header, priorExpect, l.before)
							? priorExpect
							: personCellFromRow(l.before, header);

					if (header === 'Status' && isSendingStatus(restoreVal)) {
						return `Not undone. Putting ${possessive(personName)} old Status back would start a Welcome email, so change Status in the spreadsheet instead.`;
					}
					restoreCells[header] = restoreVal;
					expectNow[header] = currentKnown;
				}

				plannedRestores.push({
					sheetId,
					recordKey: l.record_key,
					personName,
					cells: restoreCells,
					expect: expectNow
				});
			}
			return null;
		},
		{ onlyChanged: true }
	);

	if (!res.ok) return { ok: false, why: cleanHistoryWhy(res.why) };
	await flushIfSynced(db, org, now);
	return { ok: true, words: UNDONE };
}
