import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { linker } from '../../../../lib/server/app/guard';
import { personDetail } from '../../../../lib/server/app/people';
import { personToken } from '../../../../lib/server/app/tokens';
import { sentMarks } from '../../../../lib/server/app/outbox';
import { yourLink } from '../../../../lib/schedule/messages';
import { groupTemplates } from '../../../../lib/server/app/templates';
import { safeBack } from '../../../../lib/server/safeBack';

export const load: PageServerLoad = async (event) => {
	const { org } = linker(event);
	const key = event.url.searchParams.get('person') ?? '';
	const found = await personDetail(getDb(), org.id, key, org.time_zone);
	if (!found) error(404, 'That person is not on your list.');
	const token = await personToken(getDb(), org.id, key);
	const { link: template } = await groupTemplates(getDb(), org.id);
	const message = yourLink({
		personKey: key,
		name: found.person.name ?? 'there',
		email: found.person.email,
		link: `${event.url.origin}/v/${token}`,
		group: org.name,
		template
	});
	const sent = await sentMarks(getDb(), org.id, org.time_zone);
	/** A job opened from another page returns there (G23). */
	const from = safeBack(event.url.searchParams.get('from'), `/people/${encodeURIComponent(key)}`);
	return { message, key, name: found.person.name, sent: sent.get(message.about) ?? null, from };
};
