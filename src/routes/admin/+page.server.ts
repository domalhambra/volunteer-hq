import { eq } from 'drizzle-orm';
import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../lib/server/db/client';
import { member, org } from '../../lib/server/db/schema';
import { forOrg } from '../../lib/server/db/scope';

function requireOperator(locals: App.Locals): void {
	if (!locals.operator) error(404, 'Not found');
}

export const load: PageServerLoad = async ({ locals }) => {
	requireOperator(locals);
	const groups = await getDb().select({ id: org.id, name: org.name }).from(org).orderBy(org.name);
	return { groups };
};

function isTimeZone(value: string): boolean {
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: value });
		return true;
	} catch {
		return false;
	}
}

export const actions: Actions = {
	createGroup: async ({ locals, request }) => {
		requireOperator(locals);
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		const timeZone = String(form.get('time_zone') ?? '').trim();
		if (!name) return fail(400, { createError: 'Enter a name for the group.' });
		if (!isTimeZone(timeZone)) {
			return fail(400, {
				createError: 'Enter a time zone such as America/New_York.'
			});
		}
		await getDb().insert(org).values({ name, time_zone: timeZone });
		return { created: name };
	},

	addPerson: async ({ locals, request }) => {
		requireOperator(locals);
		const form = await request.formData();
		const orgId = String(form.get('org_id') ?? '');
		const email = String(form.get('email') ?? '')
			.trim()
			.toLowerCase();
		const role = String(form.get('role') ?? '');
		if (!/^[^\s@]+@[^\s@]+$/.test(email)) {
			return fail(400, { addError: 'Enter a Google address.' });
		}
		if (role !== 'organizer' && role !== 'viewer') {
			return fail(400, { addError: 'Choose a role.' });
		}
		const [group] = await getDb().select({ id: org.id }).from(org).where(eq(org.id, orgId));
		if (!group) return fail(400, { addError: 'Choose a group.' });
		const existing = await forOrg(getDb(), orgId).select(member, eq(member.email, email));
		if (existing.length) return fail(400, { addError: 'That address is already in this group.' });
		await forOrg(getDb(), orgId).insert(member, {
			email,
			role,
			sees_private: false
		});
		return { added: email };
	}
};
