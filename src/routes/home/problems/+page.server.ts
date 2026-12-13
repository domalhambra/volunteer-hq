import { redirect, type RequestEvent } from '@sveltejs/kit';
import { eq, sql } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { requireMember } from '../../../lib/server/auth/google';
import { getDb, type Db } from '../../../lib/server/db/client';
import * as schema from '../../../lib/server/db/schema';
import { heldSorts, type SortHoldFlags } from '../../../lib/server/mirror/peopleSortGuard';
import { problemList, readGroup } from '../../../lib/server/mirror/screens';
import { problemWords, readErrorWords } from '../../../lib/words';
import { dismissWrite, writeProblems } from '../../../lib/server/sync/outbox';
import { clearSeen } from '../../../lib/server/sync/watch';
import { flash } from '../../../lib/server/app/guard';

export const load: PageServerLoad = async (event) => {
	const { org } = requireMember(event, 'organizer');
	const db = getDb();
	const group = await readGroup(db, org.id);
	const tabs: { tab: string; problems: { row: number; kind: string; column?: string; words: string }[] }[] = [];
	for (const p of await problemList(db, org.id)) {
		let entry = tabs.find((t) => t.tab === p.tab);
		if (!entry) tabs.push((entry = { tab: p.tab, problems: [] }));
		entry.problems.push({
			row: p.row,
			kind: p.kind,
			...('column' in p ? { column: p.column } : {}),
			words: problemWords(p)
		});
	}
	// Writes the app owes the workbook and could not make: tab, column, who and which
	// shift (`about`, so a booking the workbook did not take can be followed up), and
	// words; never a cell value. Each carries its id, so it can be dismissed once dealt with.
	const writes = (await writeProblems(db, org.id)).map(({ id, tab, row, column, about, words }) => ({
		id: id ?? null,
		tab,
		...(row !== undefined ? { row } : {}),
		column: column ?? null,
		about: about ?? null,
		words
	}));
	const holds = await heldSorts(db, org.id);
	return {
		connected: Boolean(group.workbook_id),
		peopleSortHeld: holds.people,
		peopleSortAccepted: Boolean(group.people_sort_accepted_at),
		peopleSortWords: readErrorWords('people-sorted'),
		shiftsSortHeld: holds.shifts,
		shiftsSortAccepted: Boolean(group.shifts_sort_accepted_at),
		shiftsSortWords: readErrorWords('shifts-sorted'),
		sheetLogSortHeld: holds.sheetLog,
		sheetLogSortAccepted: Boolean(group.sheet_log_sort_accepted_at),
		sheetLogSortWords: readErrorWords('sheet-log-sorted'),
		tabs,
		writes,
		workbookUrl: group.workbook_id
			? `https://docs.google.com/spreadsheets/d/${group.workbook_id}/edit`
			: null
	};
};

async function acceptSort(
	event: RequestEvent,
	tab: string,
	flag: keyof SortHoldFlags,
	column: 'people_sort_accepted_at' | 'shifts_sort_accepted_at' | 'sheet_log_sort_accepted_at'
) {
	const { org } = requireMember(event, 'organizer');
	const db = getDb();
	let accepted = false;
	await db.transaction(async (tx) => {
		const t = tx as unknown as Db;
		await t.execute(sql`select pg_advisory_xact_lock(hashtext(${org.id}))`);
		if (!(await heldSorts(t, org.id))[flag]) return;
		await t
			.update(schema.org)
			.set({ [column]: new Date() })
			.where(eq(schema.org.id, org.id));
		accepted = true;
	});
	if (accepted) await clearSeen(org.id);
	flash(
		event.cookies,
		accepted
			? `${tab} will be kept as it is on the next workbook read.`
			: `${tab} is not held right now.`
	);
	redirect(303, '/home/problems');
}

export const actions: Actions = {
	/** Sets aside a held or given-up write the organizer has dealt with. */
	dismiss: async (event) => {
		const { org } = requireMember(event, 'organizer');
		const id = String((await event.request.formData()).get('id') ?? '');
		const done = await dismissWrite(getDb(), org.id, id);
		flash(event.cookies, done ? 'Dismissed. It is off this list.' : 'That change is not on this list now.');
		redirect(303, '/home/problems');
	},
	/** Marks a held People sort so the next workbook read stores People as it is. */
	acceptPeople: (event) => acceptSort(event, 'People', 'people', 'people_sort_accepted_at'),
	/** Marks a held Shifts sort so the next workbook read stores Shifts as it is. */
	acceptShifts: (event) => acceptSort(event, 'Shifts', 'shifts', 'shifts_sort_accepted_at'),
	/** Marks a held Sheet log sort so the next workbook read stores Sheet log as it is. */
	acceptSheetLog: (event) => acceptSort(event, 'Sheet log', 'sheetLog', 'sheet_log_sort_accepted_at')
};
