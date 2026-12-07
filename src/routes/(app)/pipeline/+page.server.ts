import { redirect, type RequestEvent } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb, type Db } from '../../../lib/server/db/client';
import * as schema from '../../../lib/server/db/schema';
import { flash, organizer } from '../../../lib/server/app/guard';
import { canChange } from '../../../lib/server/app/mode';
import { defaultStop, keyFrom, pipeline, sortNote, stopId, type Pipeline, type PipelineRow, type Scope } from '../../../lib/server/app/pipeline';
import { readGroup } from '../../../lib/server/mirror/screens';
import { safeBack } from '../../../lib/server/safeBack';
import { firstName } from '../../../lib/server/app/petition';
import { personForOrganizer, type Saved } from '../../../lib/server/app/runner';
import {
	cardsFor,
	doItMyself,
	fetchBlank,
	giveTo,
	gotThemFor,
	hasThem,
	keepBlank,
	markDone,
	saveView,
	whenWhereFor,
	type PipelineView
} from '../../../lib/server/app/board';
import { sheetsToday, signedBack, yourRuns } from '../../../lib/schedule/boardCards';

/** Rows the open stop shows before "Show <n> more". */
const SHOWN = 6;
/** The stops whose jobs are not sheet handoffs keep today's rows under the board (spec 8.4). */
const ROW_STOPS = [1, 3, 7];

const isView = (v: string | null): v is PipelineView => v === 'highlights' || v === 'board';

/**
 * The Pipeline (10.1, spec 8): seven stops, who waits at each, and under the
 * key the board of sheet handoffs, or Highlights. Organizers only.
 *
 * - With the petition on, the page opens on the organizer's saved view
 *   (Highlights until they choose): `?view=` saves a choice, `&opened=` names
 *   the view this visit opened on, so switching back to it says nothing.
 *   `?view=highlights&card=<n>` shows the waiting cards one at a time.
 * - `?stop=` opens the board at a stop (`all` for every stop), without saving
 *   a view: stop 1 shows its rows in place of the board, stops 3 and 7 their
 *   cards then their rows (spec 8.4). `&who=` shows one runner's cards.
 * - With the petition off there are no handoffs: today's rows only, as before.
 *
 * `&scope=everyone` widens stop 1, `&all=1` lists every row, `&fix=1` only the
 * rows G7 names. A row key's way back keeps that view and names the row
 * (`saved`, its place `at`), so after a save the page shows where the person
 * went in the row's place (W7).
 */
export const load: PageServerLoad = async (event) => {
	const { org, member } = organizer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const q = event.url.searchParams;
	const scope: Scope = q.get('scope') === 'everyone' ? 'everyone' : 'week';
	const now = new Date();

	// Which view: rows only with the petition off; else a stop opens the board; else the saved choice.
	const me = member;
	const stored: PipelineView = member.pipeline_view ?? 'highlights';
	const chose = q.get('view');
	const opened: PipelineView = isView(q.get('opened')) ? (q.get('opened') as PipelineView) : stored;
	let view: PipelineView | 'rows' = 'rows';
	let savedLine: string | null = null;
	if (group.petition_on) {
		if (isView(chose)) {
			const changed = await saveView(db, org.id, member.id, chose);
			if (changed && chose !== opened)
				savedLine = `Saved: Pipeline opens on ${chose === 'board' ? 'the full board' : 'Highlights'} for you from now on.`;
			view = chose;
		} else view = q.has('stop') ? 'board' : stored;
	}
	// Highlights shows no stop key and no rows (M7): skip the Pipeline's work.
	const pl: Pipeline = view === 'highlights' ? { total: 0, late: 0, stops: [], people: new Map(), alsoAt2: [], loop: 0 } : await pipeline(db, group, now, scope);
	const asked = Number(q.get('stop'));
	const known = pl.stops.some((s) => s.n === asked);
	const board = view === 'board';
	// The board shows every stop until one is opened; the rows always have one.
	const stop: number | null = known ? asked : board ? null : defaultStop(pl.stops);
	const rowStop = stop ?? defaultStop(pl.stops);

	const fix = q.get('fix') === '1';
	const all = q.get('all') === '1';
	const listed = (pl.people.get(rowStop) ?? []).filter((r) => !fix || r.gaps.length > 0);
	const here = `/pipeline?stop=${rowStop}${scope === 'everyone' ? '&scope=everyone' : ''}${fix ? '&fix=1' : ''}${all ? '&all=1' : ''}`;
	const back = (r: PipelineRow, at: number | null): PipelineRow => ({
		...r,
		key: keyFrom(r.key, `${here}&saved=${encodeURIComponent(r.personKey)}${at === null ? '' : `&at=${at}`}#saved`)
	});
	const at = Number(q.get('at'));
	const id = stopId(rowStop, group.petition_on);
	const rowsData = {
		scope,
		stop,
		fix,
		stops: pl.stops,
		rows: (all ? listed : listed.slice(0, SHOWN)).map((r, i) => back(r, i)),
		more: all ? 0 : Math.max(0, listed.length - SHOWN),
		listed: listed.length,
		fold: rowStop === 2 ? pl.alsoAt2.map((r) => back(r, null)) : [],
		/** The row a save came back from, and its place in the list (W7). */
		saved: q.get('saved'),
		at: q.has('at') && Number.isInteger(at) && at >= 0 ? at : null,
		/** M9, M10: how this stop's list is sorted, and stop 3's own lines (the mockup's). */
		sortNote: sortNote(id),
		sheetsStop: id === 'sheets',
		loop: pl.loop,
		petitionOn: group.petition_on,
		keys: canChange(group.mode),
		/** Where a card's form comes back to. */
		from: `${event.url.pathname}${event.url.search}`,
		opened,
		/** Carried on the page's own links while the visit began elsewhere than the saved view, so switching back says nothing (M1). */
		openedQ: opened !== (group.petition_on && isView(chose) ? chose : stored) ? `&opened=${opened}` : '',
		savedLine
	};
	if (view === 'rows') return { ...rowsData, view, showRows: true, board: null, highlights: null };

	const cards = await cardsFor(db, group, now, member.email);
	const self = await personForOrganizer(db, org.id, member.email);

	if (view === 'highlights') {
		const need = cards.filter((c) => c.column === 'need');
		const n = Number(q.get('card'));
		const one = q.has('card') && Number.isInteger(n) && n >= 1;
		return {
			...rowsData,
			view,
			showRows: false,
			board: null,
			highlights: {
				name: firstName(me?.name) || firstName(self?.name) || member.email.split('@')[0],
				today: sheetsToday(cards),
				mine: yourRuns(cards, self?.source_key ?? null),
				card: one ? (n <= need.length ? { n, of: need.length, card: need[n - 1], next: n + 1 } : { n, of: need.length, card: null, next: null }) : null
			}
		};
	}

	const who = q.get('who');
	const runners = [...new Map(cards.filter((c) => c.runnerKey && c.runner).map((c) => [c.runnerKey!, c.runner!])).entries()]
		.map(([key, name]) => ({ key, name }))
		.sort((a, b) => a.name.localeCompare(b.name));
	const seen = cards.filter((c) => (stop === null || c.stop === stop) && (!who || c.runnerKey === who));
	const done = seen.filter((c) => c.column === 'done');
	return {
		...rowsData,
		view,
		/** Stop 1 shows its rows in place of the board; 3 and 7 under it (spec 8.4). */
		showRows: stop !== null && ROW_STOPS.includes(stop),
		highlights: null,
		board: {
			/** Opened on the saved board, with nothing asked for. */
			leftThere: !event.url.search && stored === 'board',
			counts: Object.fromEntries(pl.stops.map((s) => [s.n, cards.filter((c) => c.stop === s.n).length])) as Record<number, number>,
			runners,
			who: who && runners.some((r) => r.key === who) ? who : null,
			cards: seen,
			need: seen.filter((c) => c.column === 'need'),
			prog: seen.filter((c) => c.column === 'prog'),
			done,
			signed: signedBack(done)
		},
		cards: seen
	};
};

/** A board action: the card's id, the page it came from, and the save in `board.ts`. */
function act(save: (a: { db: Db; group: typeof schema.org.$inferSelect; by: string; card: string; form: FormData }) => Promise<Saved>) {
	return async (event: RequestEvent) => {
		const { org, member } = organizer(event);
		const db = getDb();
		const group = (await readGroup(db, org.id)) ?? org;
		const form = await event.request.formData();
		const from = safeBack(form.get('from'), '/pipeline');
		// The board is for groups with the petition on (spec 8.4); a hand-made post is refused too.
		if (!group.petition_on) {
			flash(event.cookies, NO_CARD);
			redirect(303, from);
		}
		const done = await save({ db, group, by: member.email, card: String(form.get('card') ?? ''), form });
		if (done.ok) flash(event.cookies, done.words, done.change);
		else flash(event.cookies, done.why);
		redirect(303, from);
	};
}

/** "runner:email:lea@example.org" is a runner by person key; the kind ends at the first colon. */
function choiceOf(raw: FormDataEntryValue | null): { kind: 'runner' | 'spot' | 'member'; who: string } | null {
	const s = String(raw ?? '');
	const i = s.indexOf(':');
	const kind = s.slice(0, i);
	if (i < 1 || (kind !== 'runner' && kind !== 'spot' && kind !== 'member')) return null;
	return { kind, who: s.slice(i + 1) };
}

const NO_CARD = 'That card has changed. Look again.';
const NO_CHOICE: Saved = { ok: false, why: 'Choose one of the runners on the list.' };

export const actions: Actions = {
	give: act(async ({ db, group, by, card, form }) => {
		const choice = choiceOf(form.get('choice'));
		return choice ? giveTo(db, group, by, card, choice) : NO_CHOICE;
	}),
	self: act(({ db, group, by, card, form }) => doItMyself(db, group, by, card, String(form.get('when') ?? ''))),
	whenwhere: act(({ db, group, by, card, form }) => whenWhereFor(db, group, by, card, String(form.get('when') ?? ''))),
	done: act(({ db, group, by, card }) => markDone(db, group, by, card)),
	fetch: act(({ db, group, by, card }) => fetchBlank(db, group, by, card)),
	keep: act(({ db, group, by, card }) => keepBlank(db, group, by, card)),
	gotthem: act(({ db, group, by, card }) => gotThemFor(db, group, by, card)),
	hasthem: act(({ db, group, by, card }) => hasThem(db, group, by, card))
};
