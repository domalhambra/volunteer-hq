import type { PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { organizer } from '../../../lib/server/app/guard';
import { canChange } from '../../../lib/server/app/mode';
import { defaultStop, pipeline, type Scope } from '../../../lib/server/app/pipeline';
import { readGroup } from '../../../lib/server/mirror/screens';

/** Rows the open stop shows before "Show <n> more". */
const SHOWN = 6;

/**
 * The Pipeline (10.1): seven stops, who waits at each, and the one job that
 * moves them on. Organizers only. `?stop=` lists one stop (default the stop
 * with the most waiting too long, else 2), `&scope=everyone` widens stop 1,
 * `&all=1` lists every row, `&fix=1` only the rows G7 names.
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
	return {
		scope,
		stop,
		fix,
		stops: pl.stops,
		rows: all ? listed : listed.slice(0, SHOWN),
		more: all ? 0 : Math.max(0, listed.length - SHOWN),
		listed: listed.length,
		fold: stop === 2 ? pl.alsoAt2 : [],
		loop: pl.loop,
		petitionOn: group.petition_on,
		keys: canChange(group.mode)
	};
};
