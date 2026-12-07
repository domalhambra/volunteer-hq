import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { EMAILS, type Template, type TemplateKey } from '../../schedule/templates';

export type GroupTemplates = Partial<Record<TemplateKey, Template>>;

/**
 * The group's Email templates, as last read, that the app may use: a red one
 * (or one with no row) is left out, so its builder writes the app's own words.
 */
export async function groupTemplates(db: Db, orgId: string): Promise<GroupTemplates> {
	const rows = await forOrg(db, orgId).select(schema.email_template);
	const out: GroupTemplates = {};
	for (const r of rows) {
		if (r.tone === 'red' || !Object.hasOwn(EMAILS, r.source_key)) continue;
		out[r.source_key as TemplateKey] = { subject: r.subject, body: r.body };
	}
	return out;
}
