import { redirect } from '@sveltejs/kit';
import { eq, sql } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { requireMember } from '../../../lib/server/auth/google';
import { getDb, type Db } from '../../../lib/server/db/client';
import * as schema from '../../../lib/server/db/schema';
import { isPeopleSortHeld } from '../../../lib/server/mirror/peopleSortGuard';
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
	const peopleSortHeld = await isPeopleSortHeld(db, org.id);
	return {
		connected: Boolean(group.workbook_id),
		peopleSortHeld,
		peopleSortAccepted: Boolean(group.people_sort_accepted_at),
		peopleSortWords: readErrorWords('people-sorted'),
		tabs,
		writes,
		workbookUrl: group.workbook_id
			? `https://docs.google.com/spreadsheets/d/${group.workbook_id}/edit`
			: null
	};
};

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
	acceptPeople: async (event) => {
		const { org } = requireMember(event, 'organizer');
		const db = getDb();
		let accepted = false;
		await db.transaction(async (tx) => {
			const t = tx as unknown as Db;
			await t.execute(sql`select pg_advisory_xact_lock(hashtext(${org.id}))`);
			if (!(await isPeopleSortHeld(t, org.id))) return;
			await t
				.update(schema.org)
				.set({ people_sort_accepted_at: new Date() })
				.where(eq(schema.org.id, org.id));
			accepted = true;
		});
		if (accepted) await clearSeen(org.id);
		flash(
			event.cookies,
			accepted
				? 'People will be kept as it is on the next workbook read.'
				: 'People is not held right now.'
		);
		redirect(303, '/home/problems');
	}
};
