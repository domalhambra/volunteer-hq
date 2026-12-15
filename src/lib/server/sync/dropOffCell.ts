import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { newBatch, updateTracked } from '../app/history';
import { writesWorkbook } from '../app/mode';
import { shortName } from '../../schedule/dates';
import { DROP_OFF_INSTRUCTIONS_HEADER } from '../../workbook/shape';
import { knownCell, queueWrite, replaceUntried } from './outbox';

/** Whether the latest good read found People's exact "Drop-off instructions" column. */
export async function peopleDropOffColumn(t: Db, orgId: string): Promise<typeof DROP_OFF_INSTRUCTIONS_HEADER | null> {
	const runs = (await forOrg(t, orgId).select(schema.import_run, eq(schema.import_run.ok, true))).sort(
		(a, b) => b.started_at.getTime() - a.started_at.getTime()
	);
	const columns = runs[0]?.columns?.['People'];
	if (!columns) return null;
	return Object.hasOwn(columns, DROP_OFF_INSTRUCTIONS_HEADER) ? DROP_OFF_INSTRUCTIONS_HEADER : null;
}

/**
 * Fills People's "Drop-off instructions" cell for one person in a synced group
 * when the column is headed exactly "Drop-off instructions", the person has a
 * row ID, and the cell was blank on the last read (never overwriting what an
 * organizer typed). Updates the app's copy in its own batch so sheet-plan Undo
 * stays available, then queues the People write through the outbox. In the
 * caller's transaction; drain after it commits. Answers whether a write was
 * queued.
 */
export async function queuePersonDropOffCell(
	t: Db,
	orgId: string,
	personKey: string,
	instructions: string,
	by = `volunteer:${personKey}`
): Promise<boolean> {
	const text = instructions.trim();
	if (!text) return false;
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return false;
	const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, personKey));
	if (!p || !p.sheet_id) return false;
	if ((p.drop_off_instructions ?? '').trim() !== '') return false;
	const column = await peopleDropOffColumn(t, orgId);
	if (!column) return false;
	const known = await knownCell(t, orgId, 'People', p.sheet_id, column);
	if (known.trim() !== '') return false;
	await updateTracked(t, orgId, { by, batch: newBatch(), words: `Drop-off instructions for ${shortName(p.name)}.` }, 'person', personKey, {
		drop_off_instructions: text
	});
	const cells = { [column]: text };
	const expect = { [column]: known };
	if (!(await replaceUntried(t, orgId, { tab: 'People', sheetId: p.sheet_id, cells, expect }))) {
		const first = (p.name ?? '').trim().split(/\s+/)[0] || 'Someone';
		await queueWrite(t, orgId, {
			tab: 'People',
			sheetId: p.sheet_id,
			kind: 'update',
			cells,
			expect,
			recordKey: personKey,
			about: `${first}'s drop-off instructions`
		});
	}
	return true;
}
