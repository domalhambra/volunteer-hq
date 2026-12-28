import ExcelJS from 'exceljs';
import type { Db } from '../db/client';
import { parseCsv, type Field } from '../../schedule/csv';
import { todayIn } from '../../schedule/dates';
import { inGroup, logChange } from './history';
import { matchOrAdd, storeAnswers } from './volunteer';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { eq } from 'drizzle-orm';

/** Rows of text from a CSV or an Excel file (its first sheet). */
export async function readList(name: string, bytes: ArrayBuffer): Promise<string[][]> {
	if (/\.xlsx$/i.test(name)) {
		const book = new ExcelJS.Workbook();
		await book.xlsx.load(bytes as never);
		const ws = book.worksheets[0];
		const rows: string[][] = [];
		ws?.eachRow((r) => {
			const cells: string[] = [];
			r.eachCell({ includeEmpty: true }, (c, i) => {
				const v = c.value;
				cells[i - 1] = v === null || v === undefined ? '' : typeof v === 'object' && 'text' in (v as object) ? String((v as { text: unknown }).text) : v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
			});
			rows.push(Array.from(cells, (x) => x ?? ''));
		});
		return rows.filter((r) => r.some((c) => c.trim() !== ''));
	}
	return parseCsv(new TextDecoder().decode(bytes));
}

/**
 * Brings in a list. Each row is matched by email (and by name, when several
 * people have that email), or by phone with a matching
 * first name (or by phone alone when the row has no usable first name and one
 * active person has that phone); a match keeps what it has and gets the row's
 * other columns as sign-up answers. No match makes a new person. A column set
 * to Leave out is stored nowhere.
 */
export async function importList(db: Db, group: typeof schema.org.$inferSelect, by: string, headers: string[], fields: Field[], rows: string[][]) {
	const today = todayIn(group.time_zone);
	return inGroup(db, group.id, async (t) => {
		let added = 0;
		let matched = 0;
		let skipped = 0;
		for (const row of rows) {
			const get = (f: Field) => fields.map((x, i) => (x === f ? (row[i] ?? '').trim() : '')).filter(Boolean).join(' ');
			const name = get('name') || [get('first'), get('last')].filter(Boolean).join(' ');
			const email = get('email') || null;
			const phone = get('phone') || null;
			if (!name && !email && !phone) {
				skipped++;
				continue;
			}
			const { person, isNew } = await matchOrAdd(t, group.id, { name: name || email || phone || 'No name', email, phone }, 'Imported list', null);
			if (isNew) {
				added++;
				const set: Record<string, string> = {};
				for (const f of ['home_address', 'zip', 'home_quadrant', 'notes'] as const) if (get(f)) set[f] = get(f);
				if (Object.keys(set).length) await forOrg(t, group.id).update(schema.person, set, eq(schema.person.id, person.id));
			} else matched++;
			const kept = fields
				.map((f, i) => ({ f, header: headers[i] ?? `Column ${i + 1}`, value: (row[i] ?? '').trim() }))
				.filter(({ f, value }) => value && (f === 'note' || (!isNew && f !== 'skip' && f !== 'name' && f !== 'first' && f !== 'last' && f !== 'email' && f !== 'phone')))
				.map(({ header, value }) => ({ question: header, answer: value }));
			await storeAnswers(t, group.id, person.source_key, 'Imported list', { name, email, phone }, kept, today);
		}
		await logChange(t, group.id, { by, words: `Brought in a list: ${added} new, ${matched} already on your list.`, table: 'person', key: 'import', before: null, after: null });
		return { added, matched, skipped };
	});
}

