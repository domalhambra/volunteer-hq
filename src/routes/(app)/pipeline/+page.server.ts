import type { PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { organizer } from '../../../lib/server/app/guard';
import { canChange } from '../../../lib/server/app/mode';
import { defaultStop, keyFrom, pipeline, sortNote, stopId, type PipelineRow, type Scope } from '../../../lib/server/app/pipeline';
import { readGroup } from '../../../lib/server/mirror/screens';

/** Rows the open stop shows before "Show <n> more". */
const SHOWN = 6;

/**
 * The Pipeline (10.1): seven stops, who waits at each, and the one job that
 * moves them on. Organizers only. `?stop=` lists one stop (default the stop
 * with the most waiting too long, else 2), `&scope=everyone` widens stop 1,
 * `&all=1` lists every row, `&fix=1` only the rows G7 names. A row key's
 * way back keeps that view and names the row (`saved`, its place `at`), so
 * after a save the page shows where the person went in the row's place (W7).
 */
export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const q = event.url.searchParams;
	const scope: Scope = q.get('scope') === 'everyone' ? 'everyone' : 'week';
	const pl = await pipeline(db, group, new Date(), scope);
	const asked = Number(q.get('stop'));
	const stop = pl.stops.some((s) => s.n === asked) ? asked : defaultStop(pl.stops);
	const fix = q.get('fix') === '1';
	const all = q.get('all') === '1';
	const listed = (pl.people.get(stop) ?? []).filter((r) => !fix || r.gaps.length > 0);
	const view = `/pipeline?stop=${stop}${scope === 'everyone' ? '&scope=everyone' : ''}${fix ? '&fix=1' : ''}${all ? '&all=1' : ''}`;
	const back = (r: PipelineRow, at: number | null): PipelineRow => ({
		...r,
		key: keyFrom(r.key, `${view}&saved=${encodeURIComponent(r.personKey)}${at === null ? '' : `&at=${at}`}#saved`)
	});
	const at = Number(q.get('at'));
	const id = stopId(stop, group.petition_on);
	return {
		scope,
		stop,
		fix,
		stops: pl.stops,
		rows: (all ? listed : listed.slice(0, SHOWN)).map((r, i) => back(r, i)),
		more: all ? 0 : Math.max(0, listed.length - SHOWN),
		listed: listed.length,
		fold: stop === 2 ? pl.alsoAt2.map((r) => back(r, null)) : [],
		/** The row a save came back from, and its place in the list (W7). */
		saved: q.get('saved'),
		at: q.has('at') && Number.isInteger(at) && at >= 0 ? at : null,
		/** M9, M10: how this stop's list is sorted, and stop 3's own lines (the mockup's). */
		sortNote: sortNote(id),
		sheetsStop: id === 'sheets',
		loop: pl.loop,
		petitionOn: group.petition_on,
		keys: canChange(group.mode)
	};
};
