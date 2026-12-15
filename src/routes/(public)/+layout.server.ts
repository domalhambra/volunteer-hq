import { eq } from 'drizzle-orm';
import type { LayoutServerLoad } from './$types';
import { getDb } from '../../lib/server/db/client';
import * as schema from '../../lib/server/db/schema';
import { canChange } from '../../lib/server/app/mode';
import { groupContact } from '../../lib/schedule/contact';

export const load: LayoutServerLoad = async (event) => {
	const db = getDb();
	let group: typeof schema.org.$inferSelect | undefined;
	const token = event.params.token;
	const slug = event.params.slug;
	if (token && /^[A-Za-z0-9_-]{40,}$/.test(token)) {
		const [row] = await db.select().from(schema.token).where(eq(schema.token.token, token));
		if (row) [group] = await db.select().from(schema.org).where(eq(schema.org.id, row.org_id));
	} else if (slug && /^[a-z0-9-]{3,60}$/.test(slug)) {
		const [found] = await db.select().from(schema.org).where(eq(schema.org.slug, slug));
		if (found && canChange(found.mode)) group = found;
	}
	return { contact: groupContact(group) };
};
