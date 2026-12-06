import { eq, gte, isNotNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { shortName, todayIn, zonedInstant } from '../../schedule/dates';
import { wayBackPart } from '../../schedule/sheets';
import { recentChanges } from './history';
import { needsFor } from './needs';
import { appEdits } from './mode';

type Group = typeof schema.org.$inferSelect;

const HOUR = 3_600_000;
const FALLBACK = 2 * 86_400_000;

/**
 * One line of the Updates list: a change in the history, or a sign-up.
 * `canUndo` is true only for a change that Undo can still reverse.
 */
export type UpdateLine = {
	/** The change id, or the sign-up row's source key: unique within the list. */
	id: string;
	at: Date;
	words: string;
	kind: 'change' | 'signup' | 'said';
	changeId: string | null;
	undone: boolean;
	href: string | null;
	by: string | null;
	canUndo: boolean;
};

/**
 * The start of the window Updates shows this member, and it records the visit.
 * A first visit looks back two days. A visit more than an hour after the last
 * one starts the window at that last visit; within the hour the window stays,
 * so a refresh or an Undo keeps the same list.
 */
export async function openUpdates(db: Db, orgId: string, memberId: string, now: Date): Promise<Date> {
	const [m] = await forOrg(db, orgId).select(schema.member, eq(schema.member.id, memberId));
	if (!m) return new Date(now.getTime() - FALLBACK);
	// The first visit stores its fallback, so a refresh does not slide the window.
	let since = m.updates_since ?? new Date(now.getTime() - FALLBACK);
	if (!m.updates_seen_at) since = new Date(now.getTime() - FALLBACK);
	else if (now.getTime() - m.updates_seen_at.getTime() > HOUR) since = m.updates_seen_at;
	await forOrg(db, orgId).update(schema.member, { updates_seen_at: now, updates_since: since }, eq(schema.member.id, memberId));
	return since;
}

/** How a sign-up came in, from the tab it was stored on, in words that finish "signed up ...". */
function cameInBy(tab: string): string {
	switch (tab) {
		case 'Signups':
		case 'Form responses (raw)':
			return ' on the web form';
		case 'Phone & text signups':
			return ' by phone or text';
		case 'Sign-up page':
			return ' on the sign-up page';
		case 'Imported list':
			return ' from an imported list';
		default:
			return '';
	}
}

/**
 * Every needs-you item, then the lines since `since`, grouped by day, newest
 * day first. `viewer`, the member's email, adds what is coming to them as
 * Petition Keeper (C2).
 */
export async function updatesFor(db: Db, group: Group, since: Date, now: Date, viewer?: string) {
	const { items: needs, setAside } = await needsFor(db, group, now, viewer);
	const zone = group.time_zone;
	const moved = appEdits(group.mode);

	const scoped = forOrg(db, group.id);
	const people = new Map((await scoped.select(schema.person, undefined)).map((p) => [p.source_key, p]));
	const reports = new Map((await scoped.select(schema.shift_report, undefined)).map((r) => [r.id, r]));
	let members: (typeof schema.member.$inferSelect)[] | null = null;

	const lines: UpdateLine[] = [];
	for (const c of await recentChanges(db, group.id, since, 1000)) {
		// The line a finished report wrote ("Finley reported 34 signatures from ...")
		// links to the person and, when they went, gets the way back in the person
		// page's words, read now (Dom, 2026-12-06).
		let words = c.words;
		let href: string | null = null;
		const r = c.table_name === 'shift_report' && c.before === null && !c.undoes && c.after && 'finished_at' in c.after ? reports.get(c.record_key) : undefined;
		if (r?.finished_at) {
			href = `/people/${encodeURIComponent(r.person_key)}`;
			if (r.went === 'yes') {
				// The handover's name, looked up as the person page does.
				const whoKey = r.return_how === 'handover' ? r.return_who_key : null;
				if (whoKey && !members) members = await scoped.select(schema.member, undefined);
				const who = whoKey ? (members!.find((m) => m.id === whoKey)?.name ?? people.get(whoKey)?.name ?? null) : null;
				const way = wayBackPart(r, who);
				if (way) words = `${words} Way back: ${way}.`;
			}
		}
		lines.push({
			id: c.id,
			at: c.at,
			words,
			kind: 'change',
			changeId: c.id,
			undone: !!c.undone_at,
			href,
			by: c.by.startsWith('volunteer:') ? 'The volunteer' : c.by,
			canUndo: !c.undone_at && !c.undoes && moved && !!(c.before || c.after)
		});
	}

	const start = todayIn(zone, since);
	const signups = await forOrg(db, group.id).select(
		schema.signup_answer,
		gte(schema.signup_answer.submitted_on, start)
	);
	for (const s of signups) {
		if (!s.submitted_on) continue;
		const who = shortName(s.name ?? people.get(s.person_key)?.name);
		lines.push({
			id: s.source_key,
			at: zonedInstant(s.submitted_on, '12:00', zone),
			words: `${who} signed up${cameInBy(s.tab)}.`,
			kind: 'signup',
			changeId: null,
			undone: false,
			href: `/people/${encodeURIComponent(s.person_key)}`,
			by: null,
			canUndo: false
		});
	}

	// A place a volunteer suggested is a line to read, not an item: it makes no place.
	const suggested = await forOrg(db, group.id).select(schema.shift_report, isNotNull(schema.shift_report.places));
	for (const r of suggested) {
		if (!r.places || !r.finished_at || r.finished_at < since) continue;
		const first = (people.get(r.person_key)?.name ?? '').trim().split(/\s+/)[0] || 'Someone';
		lines.push({
			id: `place-suggested:${r.id}`,
			at: r.finished_at,
			words: `${first} suggested a place: ${r.places.trim().replace(/[.]+$/, '')}.`,
			kind: 'said',
			changeId: null,
			undone: false,
			href: `/people/${encodeURIComponent(r.person_key)}`,
			by: null,
			canUndo: false
		});
	}

	const byDay = new Map<string, UpdateLine[]>();
	for (const l of lines.sort((a, b) => b.at.getTime() - a.at.getTime())) {
		const day = todayIn(zone, l.at);
		byDay.set(day, [...(byDay.get(day) ?? []), l]);
	}
	const days = [...byDay.entries()]
		.sort(([a], [b]) => (a < b ? 1 : -1))
		.map(([date, dayLines]) => ({ date, lines: dayLines }));
	return { needs, setAside, days };
}
