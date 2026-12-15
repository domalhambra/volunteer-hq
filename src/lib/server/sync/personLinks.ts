import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { LINK_HEADER } from '../../workbook/shape';
import { inGroup } from '../app/history';
import { writesWorkbook, type Mode } from '../app/mode';
import { livePersonToken, personTokens } from '../app/tokens';
import { queueWrite, replaceUntried } from './outbox';

/**
 * People's Web app link column (spec 2026-12-07-people-link-column-design.md):
 * a synced group writes each volunteer's scheduling link there, by the row's ID. The
 * app is the column's only writer, so a cell that differs is written again.
 * Never logs a link: callers log counts.
 */

export const linkFor = (origin: string, token: string) => `${origin.replace(/\/+$/, '')}/v/${token}`;

/** A People row as the read saw it: its person, its ID, and the column's text (null without the column). */
export type LinkRow = { key: string; sheetId?: string | null; sourceTab: string; webAppLink: string | null };

const firstName = (name: string | null) => (name ?? '').trim().split(/\s+/)[0] || 'Someone';

/** Queues the link for one row, folded into an untried write for that row when there is one. */
async function queueLink(t: Db, orgId: string, sheetId: string, personKey: string, link: string, name: string | null) {
	const cells = { [LINK_HEADER]: link };
	if (await replaceUntried(t, orgId, { tab: 'People', sheetId, cells, expect: {} })) return;
	await queueWrite(t, orgId, { tab: 'People', sheetId, kind: 'update', cells, recordKey: personKey, about: `${firstName(name)}'s web app link` });
}

/**
 * After a synced group's read: every People row with a unique ID, no held
 * un-dismissed link write, and a live person gets its live link where the cell
 * shows anything else. A person with no link yet gets one. Answers how many
 * rows were queued.
 */
export async function syncPersonLinks(db: Db, orgId: string, rows: LinkRow[], origin: string): Promise<number> {
	if (!origin) return 0;
	const peopleRows = rows.filter((r) => r.sourceTab === 'People');
	const idCounts = new Map<string, number>();
	for (const r of peopleRows) {
		if (r.sheetId) idCounts.set(r.sheetId, (idCounts.get(r.sheetId) ?? 0) + 1);
	}
	const onPeople = peopleRows.filter((r) => r.sheetId && idCounts.get(r.sheetId) === 1 && r.webAppLink !== null);
	if (!onPeople.length) return 0;
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const sw = schema.sheet_write;
		const [people, heldWrites] = await Promise.all([
			scoped.select(schema.person, inArray(schema.person.source_key, onPeople.map((r) => r.key))),
			scoped.select(sw, and(eq(sw.tab, 'People'), isNotNull(sw.held_at), isNull(sw.dismissed_at)))
		]);
		const live = new Map(people.filter((p) => !p.archived).map((p) => [p.source_key, p]));
		const heldLinkIds = new Set(heldWrites.filter((w) => LINK_HEADER in w.cells).map((w) => w.sheet_id));
		const wanted = onPeople.filter((r) => live.has(r.key) && !heldLinkIds.has(r.sheetId!));
		if (!wanted.length) return 0;
		const tokens = await personTokens(t, orgId, wanted.map((r) => r.key));
		let queued = 0;
		for (const r of wanted) {
			const link = linkFor(origin, tokens.get(r.key)!);
			if ((r.webAppLink ?? '').trim() === link) continue;
			await queueLink(t, orgId, r.sheetId!, r.key, link, live.get(r.key)!.name);
			queued++;
		}
		return queued;
	});
}

/** Whether the group's last good read found People's Web app link column. */
async function hasLinkColumn(db: Db, orgId: string): Promise<boolean> {
	const r = schema.import_run;
	// The newest good run only; the subquery is held to this group too.
	const [run] = await forOrg(db, orgId).select(
		r,
		and(eq(r.ok, true), sql`${r.started_at} = (select max(i.started_at) from import_run i where i.org_id = ${orgId} and i.ok)`)
	);
	return !!run?.columns?.['People'] && LINK_HEADER in run.columns['People'];
}

/** After New link or first mint: the link goes to that person's row at once, when the group writes People's link column. Answers whether a write was queued. */
export async function queueNewLink(db: Db, group: { id: string; mode: Mode }, personKey: string, origin: string): Promise<boolean> {
	if (!writesWorkbook(group.mode) || !origin) return false;
	if (!(await hasLinkColumn(db, group.id))) return false;
	return inGroup(db, group.id, async (t) => {
		const [p] = await forOrg(t, group.id).select(schema.person, eq(schema.person.source_key, personKey));
		if (!p?.sheet_id || p.archived) return false;
		const token = await livePersonToken(t, group.id, personKey);
		if (!token) return false;
		await queueLink(t, group.id, p.sheet_id, personKey, linkFor(origin, token), p.name);
		return true;
	});
}
