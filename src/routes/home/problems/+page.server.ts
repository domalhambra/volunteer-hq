import type { PageServerLoad } from './$types';
import { requireMember } from '../../../lib/server/auth/google';
import { getDb } from '../../../lib/server/db/client';
import { problemList, readGroup } from '../../../lib/server/mirror/screens';
import { problemWords } from '../../../lib/words';
import { writeProblems } from '../../../lib/server/sync/outbox';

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
	// Writes the app owes the workbook and could not make: tab, column and words, never a value.
	const writes = (await writeProblems(db, org.id)).map(({ tab, column, words }) => ({ tab, column: column ?? null, words }));
	return {
		connected: Boolean(group.workbook_id),
		tabs,
		writes,
		workbookUrl: group.workbook_id
			? `https://docs.google.com/spreadsheets/d/${group.workbook_id}/edit`
			: null
	};
};
