import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { flash, organizer } from '../../../lib/server/app/guard';
import { undo } from '../../../lib/server/app/history';
import { safeBack } from '../../../lib/server/safeBack';

// What changed is now Updates. The page moved; the Undo action stays here,
// because the saved-note toast posts to /changes?/undo.
export const load: PageServerLoad = () => {
	redirect(308, '/updates');
};

export const actions: Actions = {
	undo: async (event) => {
		const { member, org } = organizer(event);
		const form = await event.request.formData();
		const result = await undo(getDb(), org.id, String(form.get('change') ?? ''), member.email);
		flash(event.cookies, result.ok ? result.words : `That cannot be undone. ${result.why}`);
		const referer = event.request.headers.get('referer');
		let back = '/updates';
		if (referer) {
			try {
				const u = new URL(referer);
				if (u.origin === event.url.origin) back = safeBack(u.pathname + u.search, '/updates');
			} catch {
				back = '/updates';
			}
		}
		redirect(303, back);
	}
};
