import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import type { Db } from '../../../lib/server/db/client';
import { changer, flash, organizer } from '../../../lib/server/app/guard';
import { closeSuggestion, keepForAnotherRun, settleNotCome } from '../../../lib/server/app/runner';
import { flush } from '../../../lib/server/app/book';
import { clearStackCells, keepStack, linkAgain, type SheetLogResult } from '../../../lib/server/sync/sheetLog';
import { safeBack } from '../../../lib/server/safeBack';
import { openUpdates, updatesFor } from '../../../lib/server/app/updates';
import { dateWords } from '../../../lib/schedule/dates';
import { readGroup } from '../../../lib/server/mirror/screens';
import { appEdits, writesWorkbook } from '../../../lib/server/app/mode';
import { ARRANGE_HEADING, type NeedItem, type NeedKind } from '../../../lib/schedule/needs';
import { needPerson, personStops } from '../../../lib/server/app/pipeline';


/** The headings, in order. A petition group has no count: its rows are already folded. */
const KINDS: { kind: NeedKind; heading: string; counted: boolean }[] = [
	{ kind: 'answers', heading: 'Answers to record', counted: true },
	{ kind: 'sheets', heading: ARRANGE_HEADING, counted: true },
	{ kind: 'reports', heading: 'Signature collection reports to chase', counted: true },
	{ kind: 'collect', heading: 'Signatures to collect', counted: true },
	{ kind: 'coming', heading: 'Sheets coming to you', counted: true },
	{ kind: 'opened', heading: 'Open spots after a cancel', counted: true },
	{ kind: 'petition', heading: 'Petition sheets', counted: false },
	{ kind: 'after', heading: 'Say who showed up', counted: true },
	{ kind: 'fallback', heading: 'Booked without their link', counted: true },
	{ kind: 'sheetlog', heading: 'The Sheet log', counted: true },
	{ kind: 'workbook', heading: 'Changes not saved to the workbook', counted: true },
	{ kind: 'buddy', heading: 'Buddy requests to sort out', counted: true }
];

/** Each group shows this many rows, then "Show n more". */
const SHOWN = 4;

export const load: PageServerLoad = async (event) => {
	const { member, org } = organizer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const now = new Date();
	const since = await openUpdates(db, org.id, member.id, now);
	const { needs, setAside, days } = await updatesFor(db, group, since, now, member.email);
	const time = new Intl.DateTimeFormat('en-US', {
		timeZone: group.time_zone,
		hour: 'numeric',
		minute: '2-digit'
	});
	const all = event.url.searchParams.get('all');
	const groups = KINDS.map(({ kind, heading, counted }) => {
		const rows: NeedItem[] = needs.filter((n) => n.kind === kind);
		const open = all === kind;
		return {
			kind,
			heading: counted ? `${heading} · ${rows.length}` : heading,
			rows: open ? rows : rows.slice(0, SHOWN),
			more: open ? 0 : Math.max(0, rows.length - SHOWN)
		};
	}).filter((g) => g.rows.length > 0);
	// 10.3: the stop disc on each row about one person.
	const marks = (await personStops(db, group, now)).of;
	const stops = Object.fromEntries(
		groups.flatMap((g) => g.rows).flatMap((item) => {
			const s = marks.get(needPerson(item) ?? '');
			return s ? [[item.id, { n: s.n, name: s.name }]] : [];
		})
	) as Record<string, { n: number; name: string }>;
	return {
		total: needs.length,
		groups,
		stops,
		setAside,
		moved: appEdits(group.mode),
		days: days.map((d) => ({
			date: d.date,
			heading: dateWords(d.date),
			lines: d.lines.map((l) => ({
				key: l.changeId ?? `${l.kind}:${l.id}`,
				changeId: l.changeId,
				kind: l.kind,
				words: l.words,
				undone: l.undone,
				href: l.href,
				canUndo: l.canUndo,
				// A sign-up has a date, not a time.
				meta: l.kind === 'signup' ? 'Sign-up' : l.kind === 'said' ? 'Report' : `${time.format(l.at)} · ${l.by}`
			}))
		}))
	};
};

/**
 * One Sheet log key from an Updates row (W5, W12), for an organizer of a group
 * that writes its workbook: runs it, sends what it queued once it committed,
 * and comes back with the words and their Undo.
 */
async function sheetLogKey(
	event: RequestEvent,
	field: string,
	run: (db: Db, orgId: string, by: string, value: string) => Promise<SheetLogResult>
) {
	const { member, org } = organizer(event);
	if (!writesWorkbook(org.mode)) error(403, 'Change this in the workbook.');
	const form = await event.request.formData();
	const value = String(form.get(field) ?? '');
	if (!value) return fail(400, { error: 'That item is gone. Refresh the page.' });
	const db = getDb();
	const r = await run(db, org.id, member.email, value);
	if (!r.ok) return fail(400, { error: r.why });
	if (r.queued) await flush(db, org.id, new Date());
	flash(event.cookies, r.words, r.change);
	redirect(303, safeBack(form.get('back'), '/updates'));
}

export const actions: Actions = {
	/** "Link again": the stack whose Sheet log row changed is written again (W5). */
	linkagain: (event) => sheetLogKey(event, 'stack', linkAgain),
	/** "Clear the app's cells": a cancelled booking's plan leaves its stack and the app's cells are cleared, guarded (W12). */
	clearcells: (event) => sheetLogKey(event, 'booking', clearStackCells),
	/** "Keep it": the plan leaves the stack and the Sheet log row stays (W12). */
	keepstack: (event) => sheetLogKey(event, 'booking', keepStack),
	/** "<first> has them" (G14): settles a delivery the volunteer said had not come and the runner marked done. */
	settle: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const r = await settleNotCome(getDb(), org.id, member.email, String(form.get('run') ?? ''));
		if (!r || !r.ok) return fail(404, { error: 'That is settled already.' });
		flash(event.cookies, r.words, r.change);
		redirect(303, safeBack(form.get('back'), '/updates'));
	},
	/** "Keep them for another run" (S11): settles a delivery called off by a cancel; the run stays flagged. */
	keep: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const r = await keepForAnotherRun(getDb(), org.id, member.email, String(form.get('run') ?? ''));
		if (!r || !r.ok) return fail(404, { error: 'That is settled already.' });
		flash(event.cookies, r.words, r.change);
		redirect(303, safeBack(form.get('back'), '/updates'));
	},
	/** A runner's recommendation (G18): Make Morgan the runner, Add Sam as a person, or Not now. */
	suggestion: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const how = String(form.get('how') ?? '');
		if (how !== 'made-runner' && how !== 'added' && how !== 'not-now') return fail(400, { error: 'That item is gone. Refresh the page.' });
		const r = await closeSuggestion(getDb(), org.id, member.email, String(form.get('suggestion') ?? ''), how);
		if (!r) return fail(404, { error: 'That recommendation is closed already.' });
		if (!r.ok) return fail(400, { error: r.why });
		flash(event.cookies, r.words, r.change);
		redirect(303, safeBack(form.get('back'), '/updates'));
	}
};
