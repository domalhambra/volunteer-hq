import type { PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { organizer } from '../../../lib/server/app/guard';
import { openUpdates, updatesFor } from '../../../lib/server/app/updates';
import { dateWords } from '../../../lib/schedule/dates';
import { readGroup } from '../../../lib/server/mirror/screens';
import { appEdits } from '../../../lib/server/app/mode';
import { ARRANGE_HEADING, type NeedItem, type NeedKind } from '../../../lib/schedule/needs';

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
	{ kind: 'fallback', heading: 'Booked without their link', counted: true }
];

/** Each group shows this many rows, then "Show n more". */
const SHOWN = 4;

export const load: PageServerLoad = async (event) => {
	const { member, org } = organizer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const now = new Date();
	const since = await openUpdates(db, member.id, now);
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
	return {
		total: needs.length,
		groups,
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
