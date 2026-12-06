import { beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { openUpdates, updatesFor } from '../../src/lib/server/app/updates';
import { bringBack, needsFor, setAsideItem, sheetLogNeeds, snoozeItem } from '../../src/lib/server/app/needs';
import { petitionNeeds } from '../../src/lib/server/app/petition';
import { needKind } from '../../src/lib/schedule/needs';
import { reportLine, wayBackPart } from '../../src/lib/schedule/sheets';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup, WED_EVENING } from '../helpers/seed';

type Db = Awaited<ReturnType<typeof testDb>>;
const HOUR = 3_600_000;
const NOW = new Date('2025-12-04T15:00:00Z');
let db: Db;
let orgId: string;
let memberId: string;

const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const addChange = (at: Date, words: string, extra: Partial<typeof schema.change.$inferInsert> = {}) =>
	db.insert(schema.change).values({ org_id: orgId, at, by: 'organizer@example.org', words, table_name: 'person', record_key: 'p', ...extra });

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
	const [m] = await db.insert(schema.member).values({ org_id: orgId, email: 'o@example.org', role: 'organizer' }).returning();
	memberId = m.id;
	// The made-up workbook's own sign-ups would crowd these tests.
	await db.delete(schema.signup_answer).where(eq(schema.signup_answer.org_id, orgId));
});

describe('openUpdates', () => {
	test('a first visit looks back two days', async () => {
		const since = await openUpdates(db, orgId, memberId, NOW);
		expect(since.getTime()).toBe(NOW.getTime() - 2 * 86_400_000);
	});

	test('a visit 10 minutes later keeps the same start', async () => {
		const first = await openUpdates(db, orgId, memberId, NOW);
		const again = await openUpdates(db, orgId, memberId, new Date(NOW.getTime() + HOUR / 6));
		expect(again.getTime()).toBe(first.getTime());
	});

	test('a visit 2 hours later starts at the first visit', async () => {
		await openUpdates(db, orgId, memberId, NOW);
		const later = await openUpdates(db, orgId, memberId, new Date(NOW.getTime() + 2 * HOUR));
		expect(later.getTime()).toBe(NOW.getTime());
	});

	test('a member who is not stored still gets the two-day window', async () => {
		const since = await openUpdates(db, orgId, '00000000-0000-0000-0000-000000000000', NOW);
		expect(since.getTime()).toBe(NOW.getTime() - 2 * 86_400_000);
	});
});

describe('updatesFor', () => {
	test('a change after the start appears; one before does not', async () => {
		const since = new Date('2025-12-03T12:00:00Z');
		await addChange(new Date('2025-12-03T13:00:00Z'), 'After the start.');
		await addChange(new Date('2025-12-03T11:00:00Z'), 'Before the start.');
		const { days } = await updatesFor(db, await group(), since, NOW);
		const words = days.flatMap((d) => d.lines.map((l) => l.words));
		expect(words).toContain('After the start.');
		expect(words).not.toContain('Before the start.');
		expect(days.flatMap((d) => d.lines)[0]).toMatchObject({ kind: 'change', undone: false, href: null });
	});

	test('a sign-up on or after the start date is a signup line that links to the person', async () => {
		const since = new Date('2025-12-03T20:00:00Z');
		await forOrg(db, orgId).insert(schema.signup_answer, { source_key: 's1', source_row: 1, tab: 'Signups', person_key: 'email:avery@example.org', name: 'Avery Example', email: 'avery@example.org', phone: null, submitted_on: '2025-12-03', came_in_by: 'Signups', answers: [] });
		await forOrg(db, orgId).insert(schema.signup_answer, { source_key: 's2', source_row: 2, tab: 'Signups', person_key: 'email:old@example.org', name: 'Old Timer', email: null, phone: null, submitted_on: '2025-12-02', came_in_by: 'Signups', answers: [] });
		const { days } = await updatesFor(db, await group(), since, NOW);
		const lines = days.flatMap((d) => d.lines).filter((l) => l.kind === 'signup');
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatchObject({ words: 'Avery E. signed up on the web form.', changeId: null, undone: false, href: '/people/email%3Aavery%40example.org' });
	});

	test('every needs-you item comes back, not only the first', async () => {
		const g = await group();
		const all = (await needsFor(db, g, WED_EVENING)).items;
		expect(all.length).toBeGreaterThan(1);
		const { needs } = await updatesFor(db, g, new Date(WED_EVENING.getTime() - 2 * 86_400_000), WED_EVENING);
		expect(needs.map((n) => n.id)).toEqual(all.map((n) => n.id));
	});

	test('the Sheet log items are a kind of their own, and only a synced group has them', async () => {
		for (const id of ['stack-changed:s1', 'stack-cancelled:b1', 'sheetlog-kept:c1', 'sheetlog-words:s1:Who delivers']) expect(needKind(id)).toBe('sheetlog');
		expect(needKind('sheets-none:b1')).toBe('sheets');
		const [p] = await forOrg(db, orgId).select(schema.person);
		await forOrg(db, orgId).insert(schema.sheet_stack, { person_key: p.source_key, sheets: 40, opened_at: NOW, unlinked_at: NOW });
		expect(await sheetLogNeeds(db, await group(), NOW)).toEqual([]);
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const items = await sheetLogNeeds(db, await group(), NOW);
		expect(items.map((i) => i.kind)).toEqual(['sheetlog']);
		expect(items[0].words).toMatch(/^.+'s stack on the Sheet log changed\. The app stopped writing to it\.$/);
	});

	test('every item has a kind from its id', async () => {
		const { items } = await needsFor(db, await group(), WED_EVENING);
		for (const i of items) expect(i.kind).toBe(needKind(i.id));
	});

	test('lines group by date in the group zone, newest day first', async () => {
		// 03:00 UTC on Dec 4 is still Dec 3 in New York.
		await addChange(new Date('2025-12-04T03:00:00Z'), 'Late Wednesday.');
		await addChange(new Date('2025-12-04T14:00:00Z'), 'Thursday morning.');
		await addChange(new Date('2025-12-04T14:30:00Z'), 'Thursday later.');
		const { days } = await updatesFor(db, await group(), new Date('2025-12-02T00:00:00Z'), NOW);
		expect(days.map((d) => d.date)).toEqual(['2025-12-04', '2025-12-03']);
		expect(days[0].lines.map((l) => l.words)).toEqual(['Thursday later.', 'Thursday morning.']);
		expect(days[1].lines.map((l) => l.words)).toEqual(['Late Wednesday.']);
	});
});

describe('set aside and bring back', () => {
	const midnight = new Date('2025-12-04T05:00:00Z');

	test('a set-aside item comes back with Bring back', async () => {
		const g = await group();
		const before = await needsFor(db, g, WED_EVENING);
		const id = before.items[0].id;
		expect(before.setAside).toEqual([]);
		await snoozeItem(db, orgId, id, midnight);
		const hidden = await needsFor(db, g, WED_EVENING);
		expect(hidden.items.map((i) => i.id)).not.toContain(id);
		expect(hidden.setAside.map((i) => i.id)).toEqual([id]);
		await bringBack(db, orgId, id);
		const back = await needsFor(db, g, WED_EVENING);
		expect(back.items.map((i) => i.id)).toEqual(before.items.map((i) => i.id));
		expect(back.setAside).toEqual([]);
	});

	test('it comes back on its own once the snooze ends', async () => {
		const g = await group();
		const id = (await needsFor(db, g, WED_EVENING)).items[0].id;
		await snoozeItem(db, orgId, id, midnight);
		expect((await needsFor(db, g, new Date(midnight.getTime() + 1))).setAside).toEqual([]);
	});

	test('Leave it open is not listed as set aside', async () => {
		const g = await group();
		const opened = (await needsFor(db, g, WED_EVENING)).items.find((i) => i.kind === 'opened');
		expect(opened).toBeDefined();
		await snoozeItem(db, orgId, opened!.id, new Date('2025-12-05T14:00:00Z'));
		const after = await needsFor(db, g, WED_EVENING);
		expect(after.items.map((i) => i.id)).not.toContain(opened!.id);
		expect(after.setAside.map((i) => i.id)).not.toContain(opened!.id);
	});

	test('a spot left open until a shift at 00:00 is not listed as set aside', async () => {
		const g = await group();
		const opened = (await needsFor(db, g, WED_EVENING)).items.find((i) => i.kind === 'opened');
		expect(opened).toBeDefined();
		// Set aside ends at the next midnight; a shift starting at 00:00 ends Leave it open at the same instant.
		await snoozeItem(db, orgId, opened!.id, new Date('2025-12-04T05:00:00Z'));
		const after = await needsFor(db, g, WED_EVENING);
		expect(after.items.map((i) => i.id)).not.toContain(opened!.id);
		expect(after.setAside.map((i) => i.id)).not.toContain(opened!.id);
	});

	test('Set aside for today on an opened spot is listed as set aside', async () => {
		const g = await group();
		const opened = (await needsFor(db, g, WED_EVENING)).items.find((i) => i.kind === 'opened');
		await setAsideItem(db, orgId, opened!.id, new Date('2025-12-04T05:00:00Z'));
		const after = await needsFor(db, g, WED_EVENING);
		expect(after.setAside.map((i) => i.id)).toContain(opened!.id);
		await bringBack(db, orgId, opened!.id);
		expect((await needsFor(db, g, WED_EVENING)).setAside).toEqual([]);
	});

	test('bringing back touches only its own group', async () => {
		await snoozeItem(db, orgId, 'x', midnight);
		await bringBack(db, '00000000-0000-0000-0000-000000000000', 'x');
		expect((await forOrg(db, orgId).select(schema.snooze)).map((r) => r.item)).toEqual(['x']);
	});
});

describe('Bring back on a folded row', () => {
	const midnight = new Date('2025-12-04T05:00:00Z');
	const fiveRequests = async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		for (const [i, n] of ['Avery Example', 'Casey Sample', 'Dana Fixture', 'Eli Placeholder', 'Finn Specimen'].entries())
			await forOrg(db, orgId).insert(schema.sheet_request, { source_key: `req:fold${i}`, source_row: 900 + i, person_key: `email:fold${i}@example.org`, volunteer: n, date_asked: '2025-12-02', delivered: false });
	};
	const ids = async () => (await needsFor(db, await group(), WED_EVENING)).items.filter((i) => i.id.startsWith('petition-deliver'));

	test('items set aside one by one all come back with the folded row', async () => {
		await fiveRequests();
		const first = await needsFor(db, await group(), WED_EVENING);
		expect(first.items.filter((i) => i.id.startsWith('petition-deliver'))).toHaveLength(1);
		// Set each request aside under its own id, as one row at a time would.
		const single = (await petitionNeeds(db, await group(), WED_EVENING)).map((n) => n.id).filter((id) => id.startsWith('petition-deliver:'));
		expect(single.length).toBeGreaterThanOrEqual(5);
		for (const id of single) await snoozeItem(db, orgId, id, midnight);
		const hidden = await needsFor(db, await group(), WED_EVENING);
		expect(hidden.items.some((i) => i.id.startsWith('petition-deliver'))).toBe(false);
		const rows = hidden.setAside.filter((i) => i.id.startsWith('petition-deliver'));
		expect(rows.map((r) => r.id)).toEqual(['petition-deliver']);
		await bringBack(db, orgId, 'petition-deliver');
		expect(await ids()).toHaveLength(1);
		expect(await forOrg(db, orgId).select(schema.snooze)).toEqual([]);
	});

	test('the same through Set aside for today, and a single item brings back only itself', async () => {
		await fiveRequests();
		for (const k of ['req:fold0', 'req:fold1']) await setAsideItem(db, orgId, `petition-deliver:${k}`, midnight);
		await setAsideItem(db, orgId, 'petition-held', midnight);
		await bringBack(db, orgId, 'petition-deliver:req:fold0');
		expect((await forOrg(db, orgId).select(schema.snooze)).map((r) => r.item).sort()).toEqual(['aside:petition-deliver:req:fold1', 'aside:petition-held']);
		await bringBack(db, orgId, 'petition-deliver');
		expect((await forOrg(db, orgId).select(schema.snooze)).map((r) => r.item)).toEqual(['aside:petition-held']);
	});
});

describe('bringBack matches a prefix literally', () => {
	test('a posted % or _ clears nothing but its own prefix', async () => {
		const midnight = new Date('2025-12-04T05:00:00Z');
		for (const item of ['petition-deliver:a', 'aside:petition-held', 'ab:one', 'a_b:two', 'a%b:three']) await snoozeItem(db, orgId, item, midnight);
		const left = async () => (await forOrg(db, orgId).select(schema.snooze)).map((r) => r.item).sort();
		await bringBack(db, orgId, '%');
		await bringBack(db, orgId, '_');
		await bringBack(db, orgId, '\\');
		expect(await left()).toHaveLength(5);
		// An underscore matches only an underscore, a percent only a percent.
		await bringBack(db, orgId, 'a_b');
		expect(await left()).toEqual(['a%b:three', 'ab:one', 'aside:petition-held', 'petition-deliver:a']);
		await bringBack(db, orgId, 'a%b');
		expect(await left()).toEqual(['ab:one', 'aside:petition-held', 'petition-deliver:a']);
	});
});

describe('petition requests fold into one row', () => {
	test('many requests with no delivery are one row with four names', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const names = ['Avery Example', 'Casey Sample', 'Dana Fixture', 'Eli Placeholder', 'Finn Specimen'];
		for (const [i, n] of names.entries())
			await forOrg(db, orgId).insert(schema.sheet_request, { source_key: `req:fold${i}`, source_row: 900 + i, person_key: `email:fold${i}@example.org`, volunteer: n, date_asked: '2025-12-02', delivered: false });
		const { items } = await needsFor(db, await group(), WED_EVENING);
		const rows = items.filter((i) => i.id.startsWith('petition-deliver'));
		expect(rows).toHaveLength(1);
		expect(rows[0].words).toMatch(/^\d+ people asked for sheets and have no delivery planned\. .+ and \d+ more\.$/);
		expect(rows[0].actions).toEqual([{ label: 'Plan deliveries', href: '/petition/sheets?show=asked' }]);
		// Set aside under the row's own id hides the whole group.
		await snoozeItem(db, orgId, 'petition-deliver', new Date('2025-12-04T05:00:00Z'));
		const hidden = await needsFor(db, await group(), WED_EVENING);
		expect(hidden.items.some((i) => i.id.startsWith('petition-deliver'))).toBe(false);
		expect(hidden.setAside.filter((i) => i.id === 'petition-deliver')).toHaveLength(1);
	});
});

describe('a suggested place', () => {
	test('a suggested place is a feed line, not an item', async () => {
		const g = await group();
		const base = { org_id: orgId, person_key: 'email:casey@example.org', shift_key: 'shift:made-up', went: 'yes' as const, answered_by: 'volunteer:x' };
		await db.insert(schema.shift_report).values({ ...base, booking_key: 'booking:a', places: 'near the Sample library', finished_at: new Date(NOW.getTime() - HOUR) });
		await db.insert(schema.shift_report).values({ ...base, booking_key: 'booking:b', places: null, finished_at: new Date(NOW.getTime() - HOUR) });
		await db.insert(schema.shift_report).values({ ...base, booking_key: 'booking:c', places: 'too old', finished_at: new Date(NOW.getTime() - 5 * 86_400_000) });
		const since = new Date(NOW.getTime() - 2 * 86_400_000);
		const { days, needs } = await updatesFor(db, g, since, NOW);
		const lines = days.flatMap((d) => d.lines).filter((l) => l.words.includes('suggested a place'));
		expect(lines.map((l) => l.words)).toEqual(['Casey suggested a place: near the Sample library.']);
		expect(lines[0]).toMatchObject({ canUndo: false, changeId: null, href: '/people/email%3Acasey%40example.org' });
		expect(JSON.stringify(needs)).not.toContain('Sample library');
	});
});


describe('a finished report line (Dom, 2026-12-06)', () => {
	const finishedAt = new Date(NOW.getTime() - HOUR);
	const report = (booking: string, extra: Partial<typeof schema.shift_report.$inferInsert> = {}) =>
		db
			.insert(schema.shift_report)
			.values({ org_id: orgId, booking_key: booking, person_key: 'email:finley@example.org', shift_key: 'shift:made-up', went: 'yes', signatures: 34, answered_by: 'volunteer:email:finley@example.org', finished_at: finishedAt, ...extra })
			.returning()
			.then(([r]) => r);
	// The history line finishing a report writes (report.ts, finishIfDone).
	const finishLine = (r: typeof schema.shift_report.$inferSelect, words: string, at = finishedAt, by = 'volunteer:email:finley@example.org') =>
		addChange(at, words, { by, table_name: 'shift_report', record_key: r.id, before: null, after: { id: r.id, finished_at: r.finished_at?.toISOString() ?? null } });
	const reportLines = async (since = new Date(NOW.getTime() - 2 * 86_400_000)) =>
		(await updatesFor(db, await group(), since, NOW)).days.flatMap((d) => d.lines).filter((l) => l.words.includes('reported'));

	test('since the last visit: the existing line gains the way back and a link, and keeps Undo and who answered', async () => {
		const r = await report('booking:a', { return_how: 'pickup', return_where: '12 Sample St NE', return_when: 'after 5 pm' });
		await finishLine(r, 'Finley reported 34 signatures from Sample Farmers Market.');
		const lines = await reportLines();
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatchObject({
			words: 'Finley reported 34 signatures from Sample Farmers Market. Way back: pick up from 12 Sample St NE after 5 pm.',
			kind: 'change',
			href: '/people/email%3Afinley%40example.org',
			by: 'The volunteer',
			canUndo: true
		});
	});

	test('a report finished before the last visit makes no line', async () => {
		const old = new Date(NOW.getTime() - 5 * 86_400_000);
		const r = await report('booking:a', { return_how: 'none', finished_at: old });
		await finishLine(r, 'Finley reported 34 signatures from Sample Farmers Market.', old);
		expect(await reportLines()).toHaveLength(0);
	});

	test('an unfinished report adds nothing to a line', async () => {
		const r = await report('booking:a', { return_how: 'none', finished_at: null });
		await finishLine(r, 'Finley reported 34 signatures from Sample Farmers Market.');
		expect((await reportLines())[0]).toMatchObject({ words: 'Finley reported 34 signatures from Sample Farmers Market.', href: null });
	});

	test('a did-not-go report reads as before, with the link and no way back', async () => {
		const r = await report('booking:a', { went: 'no', signatures: null, return_how: 'keep' });
		await finishLine(r, 'Finley reported not going to Sample Farmers Market.', finishedAt, 'organizer@example.org');
		expect((await reportLines())[0]).toMatchObject({
			words: 'Finley reported not going to Sample Farmers Market.',
			href: '/people/email%3Afinley%40example.org',
			by: 'organizer@example.org'
		});
	});

	test('the way back is in the person page words, the handover named as the person page names it', async () => {
		const [sam] = await db.insert(schema.member).values({ org_id: orgId, email: 'sam@example.org', role: 'organizer', name: 'Sam Member' }).returning();
		const r = await report('booking:a', { return_how: 'handover', return_who_key: sam.id });
		await finishLine(r, 'Finley reported 34 signatures from Sample Farmers Market.');
		const words = (await reportLines())[0].words;
		const page = reportLine(r, { date: '2025-12-03', where: 'Sample Farmers Market' }, '2025-12-04', 'Sam Member');
		expect(words).toBe('Finley reported 34 signatures from Sample Farmers Market. Way back: hands them to Sam Member.');
		expect(page.endsWith(` Way back: ${wayBackPart(r, 'Sam Member')}.`)).toBe(true);
		expect(words.endsWith(page.slice(page.indexOf(' Way back:')))).toBe(true);
	});

	test('an undone report, gone from the record, keeps its plain line', async () => {
		const r = await report('booking:a', { return_how: 'none' });
		await finishLine(r, 'Finley reported 34 signatures from Sample Farmers Market.', finishedAt, 'volunteer:x');
		await db.delete(schema.shift_report).where(eq(schema.shift_report.id, r.id));
		expect((await reportLines())[0]).toMatchObject({ words: 'Finley reported 34 signatures from Sample Farmers Market.', href: null });
	});

	test('a suggested place stays its own line', async () => {
		const r = await report('booking:a', { return_how: 'none', places: 'near the Sample library' });
		await finishLine(r, 'Finley reported 34 signatures from Sample Farmers Market.');
		const all = (await updatesFor(db, await group(), new Date(NOW.getTime() - 2 * 86_400_000), NOW)).days.flatMap((d) => d.lines).map((l) => l.words);
		expect(all).toContain('Finley reported 34 signatures from Sample Farmers Market. Way back: has no sheets.');
		expect(all.filter((w) => w.endsWith('suggested a place: near the Sample library.'))).toHaveLength(1);
	});
});
