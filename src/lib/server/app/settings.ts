import { and, eq, inArray } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { todayIn } from '../../schedule/dates';
import { extendShifts, rulesFromWorkbook } from './places';
import { inGroup, lockGroup, logChange } from './history';
import { lapsePencils } from './book';
import { rememberSyncedGroups } from '../sync/watch';
import { hasPendingWrites } from '../sync/outbox';
import { DEFAULT_BEFORE_SHIFT, DEFAULT_DAY_CONTACT } from '../../schedule/dennisWords';

/** What the team calls a member: the name, else the part of the email before the @. */
export const memberName = (m: { name: string | null; email: string }): string => m.name?.trim() || m.email.split('@')[0];

/** The Petition Keeper of a drop spot: the member who takes sheets there, or null for Nobody set or a taker who has left the team. */
export function spotKeeper(spot: schema.DropSpot, team: { email: string; name: string | null }[]): { name: string } | null {
	const keeper = spot.taker ? team.find((m) => m.email === spot.taker) : undefined;
	return keeper ? { name: memberName(keeper) } : null;
}

export const members = async (db: Db, orgId: string) =>
	(await forOrg(db, orgId).select(schema.member)).sort((a, b) => a.role.localeCompare(b.role) || a.email.localeCompare(b.email));

export async function addMember(db: Db, orgId: string, email: string, role: 'organizer' | 'viewer', seesPrivate: boolean, name: string | null = null) {
	const clean = email.trim().toLowerCase();
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return 'Write a Google address.';
	const scoped = forOrg(db, orgId);
	if ((await scoped.select(schema.member, eq(schema.member.email, clean))).length) return 'That address can already sign in.';
	await scoped.insert(schema.member, { email: clean, name: name?.trim() || null, role, sees_private: role === 'viewer' && seesPrivate });
	return null;
}

/**
 * Removes a member and their sessions. The last organizer stays. The count and
 * the delete are one transaction under the group's lock, so two removals at once
 * cannot both pass the count.
 */
export async function removeMember(db: Db, orgId: string, id: string) {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const all = await scoped.select(schema.member);
		const target = all.find((m) => m.id === id);
		if (!target) return 'That member is not on the team.';
		if (target.role === 'organizer' && all.filter((m) => m.role === 'organizer').length === 1)
			return 'The group needs at least one organizer.';
		await scoped.delete(schema.session, eq(schema.session.member_id, id));
		await scoped.delete(schema.member, eq(schema.member.id, id));
		return null;
	});
}

/** Sets or clears a member's name (blank shows the email again). False when that member is not on this team. */
export async function setMemberName(db: Db, orgId: string, id: string, name: string): Promise<boolean> {
	const scoped = forOrg(db, orgId);
	if (!(await scoped.select(schema.member, eq(schema.member.id, id))).length) return false;
	await scoped.update(schema.member, { name: name.trim().slice(0, 120) || null }, eq(schema.member.id, id));
	return true;
}

export async function setSeesPrivate(db: Db, orgId: string, id: string, on: boolean) {
	await forOrg(db, orgId).update(schema.member, { sees_private: on }, and(eq(schema.member.id, id), eq(schema.member.role, 'viewer')));
}

export function isTimeZone(value: string): boolean {
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: value });
		return true;
	} catch {
		return false;
	}
}

/** `org` is a system table without org_id; it is changed by its id only. */
export const updateGroup = (db: Db, orgId: string, set: Partial<typeof schema.org.$inferInsert>) =>
	db.update(schema.org).set(set).where(eq(schema.org.id, orgId));

export async function getGoal(db: Db, orgId: string) {
	const [g] = await forOrg(db, orgId).select(schema.goal);
	return g ?? null;
}

export async function setGoal(
	db: Db,
	orgId: string,
	signatures: number,
	byDate: string | null,
	more: { weekly?: number | null; overdueDays?: number | null } = {}
) {
	const scoped = forOrg(db, orgId);
	await scoped.delete(schema.goal);
	await scoped.insert(schema.goal, { signatures, by_date: byDate, weekly_signatures: more.weekly ?? null, overdue_days: more.overdueDays ?? null });
}

/**
 * At the move, Home's Settings become the app's own: the workbook stops being
 * read, and Home was the truth (Dom, 2026-12-04). Nothing happens without them.
 */
async function goalFromHome(t: Db, orgId: string) {
	const scoped = forOrg(t, orgId);
	const [home] = await scoped.select(schema.home_setting);
	if (!home?.goal) return;
	const [goal] = await scoped.select(schema.goal);
	await scoped.delete(schema.goal);
	await scoped.insert(schema.goal, {
		signatures: Math.round(home.goal),
		by_date: home.deadline ?? goal?.by_date ?? null,
		weekly_signatures: home.weekly_goal !== null ? Math.round(home.weekly_goal) : (goal?.weekly_signatures ?? null),
		overdue_days: home.overdue_days !== null ? Math.round(home.overdue_days) : (goal?.overdue_days ?? null)
	});
}

const slugify = (name: string) =>
	name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, 30) || 'group';

/**
 * The move over (spec section 10). After a last good read: the group stops
 * being read, editing turns on, each regular place gets repeating shifts from
 * what the workbook showed, and the public pages get an address.
 */
export async function moveOver(db: Db, orgId: string, now: Date = new Date()) {
	return db.transaction(async (tx) => {
		const t = tx as unknown as Db;
		await lockGroup(t, orgId);
		const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
		if (!group || group.mode !== 'mirror') return false;
		const slug = group.slug ?? `${slugify(group.name)}-${randomBytes(3).toString('hex')}`;
		await t.update(schema.org).set({ mode: 'moved', moved_at: now, first_change_at: null, slug }).where(eq(schema.org.id, orgId));
		const today = todayIn(group.time_zone, now);
		await rulesFromWorkbook(t, orgId, today);
		await extendShifts(t, orgId, today);
		await goalFromHome(t, orgId);
		await foldRequests(t, orgId, now);
		return true;
	});
}

/**
 * At the move (5.7, W13): each Sheet log request read before it that is not
 * delivered becomes the person's stack, linked to its row by the row's ID, so
 * a later sheets answer joins that stack and the waiting list gets no second
 * `app:plan:` request for the same paper. A request a stack already holds is
 * left alone: a row with an ID by its `sheet_log_id`; a row with no ID
 * (`sheetlog:row:N`) by one of the person's open stacks with no Sheet log ID,
 * one such stack per request, since a stack keeps no request key. System
 * state, like the move's shifts: no history line.
 */
async function foldRequests(t: Db, orgId: string, now: Date) {
	const scoped = forOrg(t, orgId);
	const requests = (await scoped.select(schema.sheet_request)).filter((r) => r.source_key.startsWith('sheetlog:') && !r.delivered);
	const stacks = await scoped.select(schema.sheet_stack);
	const held = new Set(stacks.map((s) => s.sheet_log_id).filter(Boolean));
	const unlinked = new Map<string, number>();
	for (const s of stacks) if (!s.sheet_log_id && !s.closed_at) unlinked.set(s.person_key, (unlinked.get(s.person_key) ?? 0) + 1);
	for (const r of requests.sort((a, b) => a.source_row - b.source_row)) {
		if (r.sheet_id && held.has(r.sheet_id)) continue;
		if (!r.sheet_id) {
			const open = unlinked.get(r.person_key) ?? 0;
			if (open > 0) {
				unlinked.set(r.person_key, open - 1);
				continue;
			}
		}
		await scoped.insert(schema.sheet_stack, {
			person_key: r.person_key,
			sheet_log_id: r.sheet_id,
			sheets: r.sheets_needed === null ? null : Math.round(r.sheets_needed),
			opened_at: now
		});
		if (r.sheet_id) held.add(r.sheet_id);
	}
}

/**
 * Two-way sync: the app is the place to make changes, and each change is also
 * written to the workbook, which is still read. Needs a connected workbook.
 * Shifts are not made ahead here; the workbook's shifts are the ones used.
 * Sets `sync_since`, so a value the app wrote before is no longer the app's
 * until a new write lands (5.7, W13). Written to history like the move over.
 * Returns null, or the reason it did not.
 */
export async function turnOnSync(db: Db, orgId: string, by: string, now: Date = new Date()) {
	const reason = await db.transaction(async (tx) => {
		const t = tx as unknown as Db;
		await lockGroup(t, orgId);
		const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
		if (!group) return 'That group is not here.';
		if (group.mode === 'synced') return 'Changes are already written to the workbook.';
		if (group.mode !== 'mirror') return 'This is for a group that still uses the workbook.';
		if (!group.workbook_id) return 'Connect the workbook first.';
		const slug = group.slug ?? `${slugify(group.name)}-${randomBytes(3).toString('hex')}`;
		await t.update(schema.org).set({ mode: 'synced', slug, sync_since: now }).where(eq(schema.org.id, orgId));
		await logChange(t, orgId, { by, words: 'Turned on writing changes to the workbook.', table: 'person', key: 'sync', before: null, after: null });
		return null;
	});
	// The minute check learns of the group now, not at the next 15-minute run.
	if (reason === null) await rememberSyncedGroups(db);
	return reason;
}

/**
 * Back to reading the workbook only. Written to history. Refused while a write is
 * still being sent; held and given-up writes do not stop it, and stay on
 * Problems. Plans, reports and stacks stay, read only; each stack keeps its
 * Sheet log link, unused until sync is on again (5.7, W13). Returns null, or
 * the reason it did not.
 */
export async function turnOffSync(db: Db, orgId: string, by: string) {
	const reason = await db.transaction(async (tx) => {
		const t = tx as unknown as Db;
		await lockGroup(t, orgId);
		const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
		if (!group || group.mode !== 'synced') return 'Changes are not being written to the workbook.';
		// Only a write still being sent stops it. A held or given-up one stays listed
		// on Problems, so turning sync off is never blocked by one.
		if (await hasPendingWrites(t, orgId)) return 'Changes are still waiting to go into the workbook.';
		await t.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		await logChange(t, orgId, { by, words: 'Stopped writing changes to the workbook. The app reads it again.', table: 'person', key: 'sync', before: null, after: null });
		return null;
	});
	if (reason === null) await rememberSyncedGroups(db);
	return reason;
}

/**
 * Moves back to reading the workbook, while nothing has been changed in the app.
 * The repeating shifts made at the move are removed, and so are the stacks the
 * move folded that no plan joined; the next read replaces the rest.
 */
export async function moveBack(db: Db, orgId: string) {
	return db.transaction(async (tx) => {
		const t = tx as unknown as Db;
		await lockGroup(t, orgId);
		const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
		if (!group || group.mode !== 'moved' || group.first_change_at) return false;
		const scoped = forOrg(t, orgId);
		await scoped.delete(schema.shift_rule);
		await scoped.delete(schema.shift, eq(schema.shift.source_row, 0));
		if (group.moved_at) {
			const st = schema.sheet_stack;
			const joined = new Set((await scoped.select(schema.sheet_plan)).map((p) => p.stack_id));
			const folded = (await scoped.select(st, eq(st.opened_at, group.moved_at))).filter((s) => !joined.has(s.id));
			if (folded.length) await scoped.delete(st, inArray(st.id, folded.map((s) => s.id)));
		}
		await t.update(schema.org).set({ mode: 'mirror', moved_at: null }).where(eq(schema.org.id, orgId));
		return true;
	});
}

/**
 * The upkeep each group that changes in the app needs: pencil-ins that ran out
 * (in a synced group, only the asks the app made, whose Shifts rows it also
 * clears; the workbook's own asks are left alone), and, for a moved group only,
 * shifts 28 days ahead. A synced group's shifts come from the workbook.
 */
export async function upkeep(db: Db, now: Date = new Date()) {
	const groups = await db.select().from(schema.org).where(inArray(schema.org.mode, ['moved', 'synced']));
	for (const g of groups) {
		try {
			const today = todayIn(g.time_zone, now);
			if (g.mode === 'moved')
				await db.transaction(async (tx) => {
					const t = tx as unknown as Db;
					await lockGroup(t, g.id);
					await extendShifts(t, g.id, today);
				});
			await lapsePencils(db, g.id, g.time_zone, now);
		} catch {
			console.error(`upkeep failed: group ${g.id}`);
		}
	}
}


const MAX_DROP_SPOTS = 5;
const MAX_SPOT_NAME = 120;

/**
 * Saves where signed sheets can be dropped, with the member who takes them at
 * each, and whether volunteers may print their own. Blank rows are dropped.
 * The history line has no Undo: `org` is not a tracked table.
 */
export async function saveSheetSettings(
	db: Db,
	orgId: string,
	by: string,
	s: { spots: schema.DropSpot[]; printOwn: boolean }
): Promise<{ ok: true; change: string } | { ok: false; why: string }> {
	const spots = s.spots.map((x) => ({ name: x.name.trim(), taker: x.taker?.trim().toLowerCase() || null })).filter((x) => x.name);
	if (spots.length > MAX_DROP_SPOTS) return { ok: false, why: 'Up to 5 places.' };
	if (spots.some((x) => x.name.length > MAX_SPOT_NAME)) return { ok: false, why: 'Keep each place to 120 characters.' };
	// One name, one spot: a second with the same name (any case) would never have its keeper named.
	const twice = spots.find((x, i) => spots.findIndex((y) => y.name.toLowerCase() === x.name.toLowerCase()) !== i);
	if (twice) {
		const first = spots.find((y) => y.name.toLowerCase() === twice.name.toLowerCase())!;
		return { ok: false, why: `Two places are both called ${first.name}. Give each its own name.` };
	}
	return db.transaction(async (tx) => {
		const t = tx as unknown as Db;
		await lockGroup(t, orgId);
		const team = await members(t, orgId);
		if (spots.some((x) => x.taker && !team.some((m) => m.email === x.taker))) return { ok: false as const, why: 'Choose a member, or Nobody set.' };
		await t.update(schema.org).set({ drop_spots: spots, print_own: s.printOwn }).where(eq(schema.org.id, orgId));
		const change = await logChange(t, orgId, { by, words: 'Drop spots saved.', table: 'person', key: 'sheets', before: null, after: null });
		return { ok: true as const, change };
	});
}

export type WordsBlock = 'before_shift' | 'day_contact';

const BLOCKS = {
	before_shift: { words: 'before_shift_words', ready: 'before_shift_ready', name: 'Before your shift list', fallback: DEFAULT_BEFORE_SHIFT },
	day_contact: { words: 'day_contact_words', ready: 'day_contact_ready', name: 'campaign contact', fallback: DEFAULT_DAY_CONTACT }
} as const;

/** Line endings as \n, trailing whitespace of the whole text gone. */
const tidy = (words: string) => words.replace(/\r\n?/g, '\n').replace(/\s+$/, '');

/**
 * Stores Dennis's words for an email block. Any change from what is stored
 * (null counts as the default) takes Dennis's approval back (Dom, 2026-12-07).
 */
export async function saveWords(db: Db, orgId: string, by: string, block: WordsBlock, words: string): Promise<{ changed: boolean }> {
	const b = BLOCKS[block];
	const next = tidy(words);
	return inGroup(db, orgId, async (t) => {
		const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
		const before = tidy(group?.[b.words] ?? b.fallback);
		if (before === next) return { changed: false };
		await t.update(schema.org).set({ [b.words]: words.replace(/\r\n?/g, '\n'), [b.ready]: false }).where(eq(schema.org.id, orgId));
		await logChange(t, orgId, { by, words: `Changed the ${b.name} in emails. It needs Dennis's approval again.`, table: 'person', key: 'words', before: null, after: null });
		return { changed: true };
	});
}

/**
 * A short fingerprint of a block's words as the page shows them, so Mark
 * approved approves exactly the words that were read. Line endings and
 * trailing whitespace do not count, as in `saveWords`.
 */
export const wordsHash = (words: string) => createHash('sha256').update(tidy(words)).digest('hex').slice(0, 32);

/**
 * Marks a block approved by Dennis, or takes that back. Approving needs the
 * fingerprint (`wordsHash`) of the words the page showed: when the stored words
 * differ (changed in another tab, or by another organizer), nothing changes and
 * `{ ok: false }` says to read them again. Taking back needs no fingerprint.
 */
export async function approveWords(
	db: Db,
	orgId: string,
	by: string,
	block: WordsBlock,
	ready: boolean,
	shown: string | null = null
): Promise<{ ok: boolean }> {
	const b = BLOCKS[block];
	return inGroup(db, orgId, async (t) => {
		if (ready) {
			const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
			if (!group || shown !== wordsHash(group[b.words] ?? b.fallback)) return { ok: false };
		}
		await t.update(schema.org).set({ [b.ready]: ready }).where(eq(schema.org.id, orgId));
		await logChange(t, orgId, {
			by,
			words: ready ? `Marked the ${b.name} approved by Dennis.` : `Took back Dennis's approval of the ${b.name}.`,
			table: 'person',
			key: 'words',
			before: null,
			after: null
		});
		return { ok: true };
	});
}

/** What the Settings page shows for each block: the stored words, or the default, and their fingerprint for Mark approved. */
export const wordsForPage = (g: typeof schema.org.$inferSelect) => {
	const block = (words: string, ready: boolean) => ({ words, ready, hash: wordsHash(words) });
	return {
		before_shift: block(g.before_shift_words ?? DEFAULT_BEFORE_SHIFT, g.before_shift_ready),
		day_contact: block(g.day_contact_words ?? DEFAULT_DAY_CONTACT, g.day_contact_ready)
	};
};
