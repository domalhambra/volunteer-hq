import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { requireMember } from '../../../lib/server/auth/google';
import { getDb } from '../../../lib/server/db/client';
import { problemList, readGroup } from '../../../lib/server/mirror/screens';
import { problemWords } from '../../../lib/words';
import { dismissWrite, writeProblems } from '../../../lib/server/sync/outbox';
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
	return {
		connected: Boolean(group.workbook_id),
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
	}
};
