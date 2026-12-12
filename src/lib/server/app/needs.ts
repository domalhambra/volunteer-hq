import { eq, gt, inArray, like, or } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, shortDateWords, timeWords, todayIn, weekdayWords, whenWords, zonedInstant } from '../../schedule/dates';
import { droppedBookingWrites } from '../sync/outbox';
import { ambiguousPickups, cancelledOnLog, droppedStacks, keptUndos, sheetLogDiffers } from '../sync/sheetLog';
import { writesWorkbook } from './mode';
import { firstOf } from './signupNote';
import { workbookLink } from './guard';
import { groupPetition, needsYou, type NeedAction, type NeedItem } from '../../schedule/needs';
import { LATE, reportIn } from '../../schedule/custody';
import { shiftEnd } from '../../workbook/cells';
import { shiftsBetween } from './schedule';
import { petitionNeeds } from './petition';
import { runNeeds } from './runner';
import { blankBackHref, blankSheets, callOrText, collectWords, daysSinceAsked, firstWord, gotFromRunner, groupSettings, pickupPlanned, planPickupHref, sigs, stillOut } from './homeNumbers';
import { appEdits, canChange } from './mode';
import { buddyPeople } from './buddy';
import { cleanBuddy, unmatchedBuddies } from '../../schedule/buddy';
import { norm } from '../../workbook/keys';

type Group = typeof schema.org.$inferSelect;

/** The marker on a snooze item that "Set aside for today" wrote, as opposed to "Leave it open". */
const ASIDE = 'aside:';

/**
 * The needs-you items for a group now: 7 days back to 8 days ahead. `items` is
 * what still needs the organizer, petition requests folded into one row each;
 * `setAside` is what "Set aside for today" hides until midnight, with "Bring back".
 * An opened spot left open (it hides until its shift) is in neither. "Set aside for
 * today" is told apart from "Leave it open" by its own marker on the snooze item
 * (`ASIDE`), never by the time it ends.
 */
export async function needsFor(db: Db, group: Group, now: Date, viewer?: string): Promise<{ items: NeedItem[]; setAside: NeedItem[] }> {
	const today = todayIn(group.time_zone, now);
	const shifts = await shiftsBetween(db, group.id, addDays(today, -7), addDays(today, 8), {
		seesPrivate: true
	}, group.time_zone, now);
	const snoozes = await forOrg(db, group.id).select(schema.snooze, gt(schema.snooze.until, now));
	const back = await collectNeeds(db, group, now, viewer);
	// G20: a person with a report has their job on the collect items, not petition-held.
	const petition = (group.petition_on ? await petitionNeeds(db, group, now) : []).filter(
		(i) => !i.id.startsWith('petition-held:') || ![...back.reported].some((k) => i.id.startsWith(`petition-held:${k}:`))
	);
	// G14, S11: runs whose plans changed. A cancel's waiting drop-off names the job in place of petition-deliver (G20, PF27).
	const runs = group.petition_on ? await runNeeds(db, group, now) : [];
	const waitingCancelled = new Set(runs.filter((i) => i.id.startsWith('run-flagged:request:')).map((i) => i.id.slice('run-flagged:request:'.length)));
	// One item per run (D): a run given back names its job on run-dropped, so petition-late and petition-runner leave it.
	const givenBack = new Set(runs.filter((i) => i.id.startsWith('run-dropped:')).map((i) => i.id.slice('run-dropped:'.length)));
	const sameRun = (i: NeedItem) => /^petition-(late|runner):/.test(i.id) && givenBack.has(i.id.slice(i.id.indexOf(':') + 1));
	const extra = [
		...petition.filter((i) => (!i.id.startsWith('petition-deliver:') || !waitingCancelled.has(i.id.slice('petition-deliver:'.length))) && !sameRun(i)),
		...runs,
		...(await fallbackNeeds(db, group, now)),
		...(await buddyNeeds(db, group, now)),
		...(await sheetLogNeeds(db, group, now)),
		...(await workbookNeeds(db, group)),
		...back.items
	];
	// G20: report-missing names the job of a shift's after-record for the bookings that can report.
	const all = needsYou({ shifts, now, zone: group.time_zone, mode: group.mode, snoozed: new Set(), extra }).filter(
		(i) => !i.id.startsWith('after:') || !back.afterShifts.has(i.id.slice('after:'.length))
	);

	// A folded petition row is set aside under its prefix, a single one under its own id.
	const until = new Map(snoozes.map((s) => [s.item, s.until]));
	const lookup = (mark: string) => (i: NeedItem) =>
		until.get(mark + i.id) ?? (i.kind === 'petition' ? until.get(mark + i.id.split(':')[0]) : undefined);
	const asideUntil = lookup(ASIDE);
	const otherUntil = lookup('');
	const items: NeedItem[] = [];
	const setAside: NeedItem[] = [];
	for (const i of all) {
		if (!asideUntil(i) && !otherUntil(i)) items.push(i);
		// "Leave it open" hides an opened spot until its shift starts: not a set-aside.
		else if (asideUntil(i) || i.kind !== 'opened') setAside.push(i);
	}
	const { overdueDays } = await groupSettings(db, group);
	return { items: groupPetition(items, overdueDays), setAside: groupPetition(setAside, overdueDays) };
}

const q = encodeURIComponent;

/**
 * Getting signatures back (8.4, 9, C5), one item per job (G20). Synced and
 * moved: `report-missing:<booking>` for a booking whose shift ended
 * `LATE.noReportDays` ago with no report in (up to `LATE.reportOfferDays`).
 * With the petition on: `return-unsure:<booking>` for a report with signatures
 * and no way back, `pickup-unplanned:<booking>` for a pickup with nobody to go a
 * day after it was asked, `blank-back:<booking>` for blank sheets coming back,
 * and `blank-mismatch:<person>` for "none" against sheets on the record. For
 * `viewer`, the member who is the Petition Keeper, `coming:<booking>` for
 * signed sheets a runner is bringing (C2). `afterShifts` are the shifts whose
 * `after:` item a report-missing item replaces; `reported` the people whose
 * `petition-held` item the collect items replace. Synced, petition on or off:
 * `count-differs:<booking>` for W2's two counts.
 */
async function collectNeeds(db: Db, group: Group, now: Date, viewer?: string) {
	const items: NeedItem[] = [];
	const afterShifts = new Set<string>();
	const reported = new Set<string>();
	if (!canChange(group.mode)) return { items, afterShifts, reported };
	const zone = group.time_zone;
	const today = todayIn(zone, now);
	const scoped = forOrg(db, group.id);
	const from = q('/updates');
	const DAY = 86_400_000;

	const ended = await shiftsBetween(db, group.id, addDays(today, -LATE.reportOfferDays - 1), today, { seesPrivate: true }, zone, now);
	const keys = ended.flatMap((s) => s.people.map((p) => p.bookingKey));
	const [bookings, reports] = keys.length
		? await Promise.all([
				scoped.select(schema.booking, inArray(schema.booking.source_key, keys)),
				scoped.select(schema.shift_report, inArray(schema.shift_report.booking_key, keys))
			])
		: [[], []];
	for (const s of ended) {
		const end = zonedInstant(s.date, shiftEnd(s.start, s.end), zone);
		const since = now.getTime() - end.getTime();
		if (since < LATE.noReportDays * DAY || since > LATE.reportOfferDays * DAY) continue;
		for (const p of s.people.filter((x) => x.state !== 'pencilled')) {
			const b = bookings.find((x) => x.source_key === p.bookingKey);
			if (!b) continue;
			const r = reports.find((x) => x.booking_key === p.bookingKey);
			const isIn = reportIn({
				finishedAt: r?.finished_at ?? null,
				afterDone: b.after_done,
				attendance: b.attendance,
				withCirculator: b.with_circulator,
				receipt: (b.retriever ?? '').trim() !== '' || b.in_field_hands !== null || b.validated !== null
			});
			if (isIn) continue;
			const first = firstWord(p.name);
			afterShifts.add(s.key);
			items.push({
				id: `report-missing:${p.bookingKey}`,
				kind: 'reports',
				who: first,
				words: `No report from ${first} for ${weekdayWords(s.date)} at ${s.where.name}.`,
				actions: [
					{ label: 'Write the ask', href: `/messages?only=${q(`report:${p.bookingKey}`)}&from=${from}` },
					{ label: `Enter ${first}'s report`, href: `/people/${q(p.personKey)}/report?booking=${q(p.bookingKey)}&from=${from}` }
				],
				at: zonedInstant(s.date, s.start, zone)
			});
		}
	}
	if (writesWorkbook(group.mode)) items.push(...countsDiffer(group, ended, bookings, reports));
	if (!group.petition_on) return { items, afterShifts, reported };

	const moved = appEdits(group.mode);
	const { overdueDays } = await groupSettings(db, group);
	const out = await stillOut(db, group.id, today, overdueDays);
	for (const o of out.shifts) {
		if (!o.hasReport) continue;
		reported.add(o.personKey);
		const first = firstWord(o.name);
		const at = zonedInstant(o.date, '12:00', zone);
		if (o.withRunner) {
			if (moved && viewer && out.keeper?.email === viewer.trim().toLowerCase()) {
				const runner = o.withRunner.replace(/^with /, '');
				items.push({
					id: `coming:${o.bookingKey}`,
					kind: 'coming',
					who: first,
					words: `${runner} is bringing ${sigs(o.signatures)} from ${first}.`,
					actions: [gotFromRunner(o, [o])],
					at
				});
			}
			continue;
		}
		const asked = o.reportedAt !== null || daysSinceAsked(o, today, zone) >= LATE.noTimeDays;
		if ((!o.way || o.way.how === 'unsure') && asked) {
			items.push({
				id: `return-unsure:${o.bookingKey}`,
				kind: 'collect',
				who: first,
				words: `${first} has ${sigs(o.signatures)} and no way back for them yet.`,
				actions: [callOrText(first, o.personKey)],
				at
			});
		} else if (o.way?.how === 'pickup' && !pickupPlanned(o) && daysSinceAsked(o, today, zone) >= LATE.noCollectorDays) {
			const plan: NeedAction[] = moved
				? [{ label: 'Plan the pickup', href: planPickupHref(o) }]
				: [{ label: 'Name who picks up', href: `/petition/collector?booking=${q(o.bookingKey)}&from=${from}` }];
			items.push({
				id: `pickup-unplanned:${o.bookingKey}`,
				kind: 'collect',
				who: first,
				words: collectWords(o),
				actions: [...plan, callOrText(first, o.personKey)],
				at,
				late: true
			});
		}
	}

	const blanks = await blankSheets(db, group.id);
	// G20: a report with no signatures is a report too: its blank-back or blank-mismatch item names the job.
	for (const b of [...blanks.back, ...blanks.mismatch]) reported.add(b.personKey);
	for (const b of blanks.back) {
		const first = firstWord(b.name);
		const w = b.way;
		const tail =
			w.how === 'dropoff'
				? `will drop them at the ${w.where}`
				: w.how === 'pickup'
					? `wants them picked up at ${w.where}`
					: b.toMember
						? `will hand them to ${w.who}`
						: `gave them to ${w.who}`;
		const got: NeedAction[] = moved
			? [{ label: 'Got them', href: blankBackHref(b) }]
			: [];
		items.push({
			id: `blank-back:${b.bookingKey}`,
			kind: 'collect',
			who: first,
			words: `Blank sheets to bring back: ${first} has ${b.sheets ?? 'some'} and ${tail}.`,
			actions: [...got, callOrText(first, b.personKey)],
			at: zonedInstant(b.shiftDate || today, '12:00', zone)
		});
	}
	for (const b of blanks.mismatch) {
		const first = firstWord(b.name);
		items.push({
			id: `blank-mismatch:${b.personKey}`,
			kind: 'collect',
			who: first,
			words: `${first} says they have no sheets. The record shows ${b.sheets} out${b.since ? ` since ${shortDateWords(b.since)}` : ''}.`,
			actions: [{ label: `See ${first}'s details`, href: `/people/${q(b.personKey)}` }],
			at: zonedInstant(b.shiftDate || today, '12:00', zone)
		});
	}
	return { items, afterShifts, reported };
}

/**
 * W2's `count-differs:<booking>` (synced): the volunteer's count on the report
 * and another number in With circulator on the booking's own Shifts row, which
 * the app then never writes over. "Two counts for Finley on Saturday: 30 in
 * the workbook, 34 from Finley." Only while custody has not moved: once a
 * Retriever, In field hands or Validated is filled, the count is Dennis's.
 */
function countsDiffer(
	group: Group,
	ended: Awaited<ReturnType<typeof shiftsBetween>>,
	bookings: (typeof schema.booking.$inferSelect)[],
	reports: (typeof schema.shift_report.$inferSelect)[]
): NeedItem[] {
	const items: NeedItem[] = [];
	const workbook = workbookLink(group.workbook_id) ?? '/updates';
	for (const s of ended) {
		for (const p of s.people) {
			const b = bookings.find((x) => x.source_key === p.bookingKey);
			const r = reports.find((x) => x.booking_key === p.bookingKey);
			if (!b || !r || r.signatures === null || b.with_circulator === null || b.with_circulator === r.signatures) continue;
			if (!schema.HOLDS_SPOT.includes(b.state) || (b.retriever ?? '').trim() !== '' || b.in_field_hands !== null || b.validated !== null) continue;
			const first = firstWord(p.name);
			items.push({
				id: `count-differs:${p.bookingKey}`,
				kind: 'collect',
				who: first,
				words: `Two counts for ${first} on ${weekdayWords(s.date)}: ${b.with_circulator} in the workbook, ${r.signatures} from ${first}.`,
				actions: [{ label: 'See it on the workbook', href: workbook }],
				at: zonedInstant(s.date, s.start, group.time_zone)
			});
		}
	}
	return items;
}

/** How far ahead a booking made without a link is flagged: past the 21 days the sign-up page offers. */
const FALLBACK_DAYS = 31;

/**
 * A booking made by phone or email, without the volunteer's link, is flagged
 * until its shift starts, so an organizer checks it was them (D13).
 */
async function fallbackNeeds(db: Db, group: Group, now: Date): Promise<NeedItem[]> {
	const booked = await forOrg(db, group.id).select(schema.booking, eq(schema.booking.source, 'fallback'));
	if (!booked.some((b) => schema.HOLDS_SPOT.includes(b.state))) return [];
	const today = todayIn(group.time_zone, now);
	const shifts = await shiftsBetween(db, group.id, today, addDays(today, FALLBACK_DAYS), { seesPrivate: true }, group.time_zone, now);
	const items: NeedItem[] = [];
	for (const s of shifts) {
		const start = zonedInstant(s.date, s.start, group.time_zone);
		if (start <= now) continue;
		for (const p of s.people.filter((x) => x.source === 'fallback')) {
			items.push({
				id: `fallback:${p.bookingKey}`,
				kind: 'fallback',
				words: `Booked without their link: check it was them. ${p.short}, ${s.where.name} ${whenWords(s.date, today)}, ${timeWords(s.start, s.end)}.`,
				actions: [{ label: `See ${p.short.split(' ')[0]}'s details`, href: `/people/${encodeURIComponent(p.personKey)}` }],
				at: start
			});
		}
	}
	return items;
}

/**
 * Requested buddy (Dom, 2026-12-06): a name that matches no one, or two people,
 * is an item until it is fixed. The volunteer is never told. Moved: pick the
 * right person on the asker's page, or add them. Synced: the fix is on People in
 * the workbook, which the asker's page links to.
 */
async function buddyNeeds(db: Db, group: Group, now: Date): Promise<NeedItem[]> {
	const people = await buddyPeople(db, group.id);
	const items: NeedItem[] = [];
	for (const key of unmatchedBuddies(people)) {
		const p = people.find((x) => x.key === key)!;
		const typed = cleanBuddy(p.requestedBuddy)!;
		const same = people.filter((x) => !x.archived && x.name && norm(x.name) === norm(typed) && x.key !== key).length;
		const self = p.name && norm(p.name) === norm(typed);
		const why = self ? 'That is their own name.' : same > 1 ? 'Two people on People have that name.' : 'No one on People has that name.';
		const page = `/people/${q(key)}#buddy`;
		items.push({
			id: `buddy:${key}:${norm(typed)}`,
			kind: 'buddy',
			// A name that ends in its own stop ("Sammy S.") takes no second one.
			words: `${p.name ?? 'Someone'} asked for a buddy named "${typed}"${/[.!?]$/.test(typed) ? '' : '.'} ${why}`,
			actions: appEdits(group.mode)
				? [
						{ label: 'Pick the right person', href: page },
						...(same > 1 || self ? [] : [{ label: 'Add them to People', href: `/people/new?name=${q(typed)}&from=${q('/updates')}` }])
					]
				: [{ label: 'Pick the right person', href: page }],
			at: now
		});
	}
	return items;
}

/** How long an Undo whose reverse the Sheet log kept stays an item: the window needs-you looks back. */
const KEPT_DAYS = 7;

/**
 * The Sheet log items of a group that writes its workbook (W5, W11, W12, S14):
 * a stack whose link was dropped, with "Link again"; a cancelled or moved
 * booking whose stack is still planned on the Sheet log, with "Clear the app's
 * cells" and "Keep it"; an Undo whose reverse the guards refused; and a cell
 * that holds other words than the app's last value.
 */
export async function sheetLogNeeds(db: Db, group: Group, now: Date): Promise<NeedItem[]> {
	if (!writesWorkbook(group.mode)) return [];
	const people = new Map((await forOrg(db, group.id).select(schema.person)).map((p) => [p.source_key, p.name]));
	const first = (key: string) => firstOf(people.get(key)) || 'Someone';
	const details = (key: string) => ({ label: `See ${first(key)}'s details`, href: `/people/${encodeURIComponent(key)}` });
	const items: NeedItem[] = [];

	for (const d of await droppedStacks(db, group.id)) {
		items.push({
			id: `stack-changed:${d.stackId}`,
			kind: 'sheetlog',
			words: `${first(d.personKey)}'s stack on the Sheet log changed. The app stopped writing to it.`,
			details: details(d.personKey),
			actions: [{ label: 'Link again', post: '/updates?/linkagain', fields: { stack: d.stackId } }],
			at: d.at
		});
	}

	for (const c of await cancelledOnLog(db, group.id)) {
		const day = c.shiftDate ? weekdayWords(c.shiftDate) : 'their shift';
		const what = [c.sheets !== null ? `${c.sheets} ${c.sheets === 1 ? 'sheet' : 'sheets'}` : null, c.giver]
			.filter(Boolean)
			.join(', ');
		const lead =
			c.why === 'cancelled'
				? `${first(c.personKey)} cancelled ${day}.`
				: c.why === 'moved'
					? `${first(c.personKey)} moved off ${day}.`
					: c.giverDay === c.shiftDate
						? `The sheets for ${first(c.personKey)}'s ${day} shift are planned for ${day}.`
						: `${first(c.personKey)}'s shift is now ${day}, and the sheets are planned for ${weekdayWords(c.giverDay!)}.`;
		items.push({
			id: `stack-cancelled:${c.bookingKey}`,
			kind: 'sheetlog',
			words: `${lead} Their stack on the Sheet log${what ? ` (${what})` : ''} is still planned.`,
			details: details(c.personKey),
			actions: [
				{ label: "Clear the app's cells", post: '/updates?/clearcells', fields: { booking: c.bookingKey } },
				{ label: 'Keep it', post: '/updates?/keepstack', fields: { booking: c.bookingKey } }
			],
			at: c.shiftDate ? zonedInstant(c.shiftDate, '00:00', group.time_zone) : now
		});
	}

	const workbook = workbookLink(group.workbook_id) ?? '/updates';
	for (const line of await keptUndos(db, group.id, new Date(now.getTime() - KEPT_DAYS * 86_400_000))) {
		items.push({
			id: `sheetlog-kept:${line.id}`,
			kind: 'sheetlog',
			words: "Undone in the app. The Sheet log kept Dennis's words.",
			actions: [{ label: 'See it on the workbook', href: workbook }],
			at: line.at
		});
	}

	for (const d of await sheetLogDiffers(db, group.id)) {
		items.push({
			id: `sheetlog-words:${d.stackId}:${d.header}`,
			kind: 'sheetlog',
			words: `The Sheet log has other words for ${first(d.personKey)}'s stack: ${d.header} reads ${d.workbook}, the app planned ${d.app.trim() || 'nothing'}.`,
			actions: [details(d.personKey)],
			at: now
		});
	}

	for (const p of await ambiguousPickups(db, group.id)) {
		items.push({
			id: `sheetlog-pickup:${p.bookingKey}`,
			kind: 'sheetlog',
			words: `${first(p.personKey)} asked for a sheet pickup, and has ${p.openCount} open rows on the Sheet log. Pick the right row in the workbook.`,
			details: details(p.personKey),
			actions: [{ label: 'See it on the workbook', href: workbook }],
			at: p.at
		});
	}
	return items;
}

/**
 * Held or given-up Shifts booking writes dropped by a workbook read: surfaces
 * tab, row and kind (no sheet cell values) to organizers until dismissed.
 */
async function workbookNeeds(db: Db, group: Group): Promise<NeedItem[]> {
	if (!writesWorkbook(group.mode)) return [];
	const dropped = await droppedBookingWrites(db, group.id);
	if (dropped.length === 0) return [];
	const people = new Map((await forOrg(db, group.id).select(schema.person)).map((p) => [p.source_key, p.name]));
	return dropped.map((d) => {
		const fullName = d.personKey ? people.get(d.personKey)?.trim() || null : null;
		const first = d.personKey ? firstOf(fullName) || 'Someone' : null;
		const where = d.row ? `${d.tab} row ${d.row}` : d.tab;
		const lead = `${where} (${d.kind}):`;
		const words = d.about
			? `${lead} ${d.about} was dropped when the workbook was read.`
			: `${lead} booking write was dropped when the workbook was read.`;
		return {
			id: `write-dropped:${d.id}`,
			kind: 'workbook',
			...(fullName ? { who: fullName } : {}),
			words,
			...(d.personKey && first ? { details: { label: `See ${first}'s details`, href: `/people/${encodeURIComponent(d.personKey)}` } } : {}),
			actions: [{ label: 'See Rows to fix', href: '/home/problems' }],
			at: d.at
		};
	});
}

/** Hides an item until `until`. */
export async function snoozeItem(db: Db, orgId: string, item: string, until: Date) {
	const scoped = forOrg(db, orgId);
	await scoped.delete(schema.snooze, eq(schema.snooze.item, item));
	await scoped.insert(schema.snooze, { item, until });
}

/** "Set aside for today": hides an item until `until`, marked so it is listed with Bring back. */
export const setAsideItem = (db: Db, orgId: string, item: string, until: Date) => snoozeItem(db, orgId, ASIDE + item, until);

/**
 * Puts a set-aside item back on the list: deletes its snooze rows. A folded
 * petition row has an id with no colon (its prefix), and every snooze under
 * that prefix goes too, so items set aside one by one come back with it.
 */
export async function bringBack(db: Db, orgId: string, item: string) {
	const col = schema.snooze.item;
	const own = or(eq(col, item), eq(col, ASIDE + item));
	// The prefix is matched literally: a posted % or _ (or the escape character) is not a wildcard.
	const literal = item.replace(/[\\%_]/g, '\\$&');
	const where = item.includes(':') ? own : or(own, like(col, `${literal}:%`), like(col, `${ASIDE}${literal}:%`));
	await forOrg(db, orgId).delete(schema.snooze, where);
}
