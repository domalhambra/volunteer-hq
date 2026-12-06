import { fail, redirect } from '@sveltejs/kit';
import { safeBack } from '../../../lib/server/safeBack';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { changer, flash } from '../../../lib/server/app/guard';
import { importList, readList } from '../../../lib/server/app/importList';
import { readGroup } from '../../../lib/server/mirror/screens';
import { FIELDS, guessField, type Field } from '../../../lib/schedule/csv';

const MAX_BYTES = 2_000_000;
const MAX_ROWS = 5_000;

export const load: PageServerLoad = async (event) => {
	changer(event);
	return { fields: Object.entries(FIELDS), from: safeBack(event.url.searchParams.get('from'), '') };
};

export const actions: Actions = {
	/** Step 1: read the file and guess each column. Nothing is saved. */
	read: async (event) => {
		changer(event);
		const posted = await event.request.formData();
		const file = posted.get('file');
		if (!(file instanceof File) || file.size === 0) return fail(400, { error: 'Pick a file first.' });
		if (file.size > MAX_BYTES) return fail(400, { error: 'That file is too big. Save it as a CSV with only the columns you need.' });
		if (!/\.(csv|xlsx)$/i.test(file.name)) return fail(400, { error: 'Pick a CSV or an Excel (.xlsx) file.' });
		const rows = await readList(file.name, await file.arrayBuffer());
		if (rows.length < 2) return fail(400, { error: 'The file needs a header row and at least one person.' });
		const [headers, ...body] = rows;
		if (body.length > MAX_ROWS) return fail(400, { error: `That is more than ${MAX_ROWS} rows. Split the file.` });
		return {
			step: 'match' as const,
			/** The job's way back rides through step 2 (G23). */
			from: safeBack(posted.get('from'), ''),
			headers,
			guesses: headers.map(guessField),
			sample: body.slice(0, 3),
			count: body.length,
			// The rows go back with step 2, so nothing is stored in between.
			data: JSON.stringify(body)
		};
	},
	/** Step 2: bring the people in with the columns as matched. */
	bring: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		let rows: string[][];
		let headers: string[];
		try {
			rows = JSON.parse(String(form.get('data') ?? '[]'));
			headers = JSON.parse(String(form.get('headers') ?? '[]'));
		} catch {
			return fail(400, { error: 'The list did not come through. Pick the file again.' });
		}
		if (!Array.isArray(rows) || rows.length > MAX_ROWS) return fail(400, { error: 'Pick the file again.' });
		const fields = headers.map((_, i) => {
			const f = String(form.get(`col${i}`) ?? 'note');
			return (f in FIELDS ? f : 'note') as Field;
		});
		if (!fields.some((f) => ['name', 'first', 'email', 'phone'].includes(f)))
			return fail(400, { error: 'Match at least one column to Name, Email or Phone.' });
		const group = (await readGroup(getDb(), org.id)) ?? org;
		const done = await importList(getDb(), group, member.email, headers, fields, rows.map((r) => r.map(String)));
		flash(event.cookies, `Saved. ${done.added} new ${done.added === 1 ? 'person' : 'people'}, ${done.matched} already on your list${done.skipped ? `, ${done.skipped} rows with no name, email or phone left out` : ''}.`);
		redirect(303, safeBack(form.get('from'), '/people?show=new'));
	}
};
