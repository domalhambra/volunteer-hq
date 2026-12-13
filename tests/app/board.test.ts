import { NOT_IN_WORKBOOK_WORDS } from '../../src/lib/server/app/sheetPlan';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { makeOrg, testDb } from '../helpers/db';
import { planRun } from '../../src/lib/server/app/petition';
import { cantDo, openRunsNear } from '../../src/lib/server/app/runner';
import { stillOut } from '../../src/lib/server/app/homeNumbers';
import { askMore } from '../../src/lib/server/app/moreSheets';
import { undo } from '../../src/lib/server/app/history';
import { BRING_THEM, cardsFor, doItMyself, fetchBlank, giveTo, gotThemFor, hasThem, keepBlank, keepNote, markDone, whenWhereFor } from '../../src/lib/server/app/board';
import type { Card } from '../../src/lib/schedule/boardCards';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

// Sunday, December 13th 2026, 6:30 pm in New York: the evening after Saturday's shifts.
const NOW = new Date('2026-12-13T23:30:00Z');
const LEA = 'lea@example.org';
const DENNIS = 'dennis@example.org';
const K = {
	lea: 'email:lea@example.org',
	dennis: 'email:dennis@example.org',
	stuart: 'email:stuart@example.org',
	rowan: 'email:rowan@example.org',
	casey: 'email:casey@example.org',
	kai: 'email:kai@example.org',
	morgan: 'email:morgan@example.org',
	taylor: 'email:taylor@example.org',
	sam: 'email:sam@example.org',
	avery: 'email:avery@example.org',
	theo: 'email:theo@example.org'
};
const scoped = () => forOrg(db, orgId);
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const cards = async (viewer: string | null = LEA, now = NOW) => cardsFor(db, await group(), now, viewer);
const card = async (pred: (c: Card) => boolean, viewer: string | null = LEA, now = NOW) => (await cards(viewer, now)).find(pred);
const at = (iso: string) => {
	vi.setSystemTime(new Date(iso));
};

const shift = async (key: string, date: string, place = 'app:place-brookland') =>
	scoped().insert(schema.shift, { source_key: key, source_row: 0, place_key: place, date, start_time: '10:00', end_time: '12:00', spots: 4 });
const book = async (key: string, person: string, shiftKey: string, state: 'booked' | 'cancelled' = 'booked', extra: Partial<typeof schema.booking.$inferInsert> = {}) =>
	scoped().insert(schema.booking, { source_key: key, source_row: 0, person_key: person, shift_key: shiftKey, state, source: 'organizer', ...extra });

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	at('2026-12-07T15:00:00Z');
	db = await testDb();
	orgId = await makeOrg(db, 'Made-up Board Group');
	await db
		.update(schema.org)
		.set({ mode: 'moved', petition_on: true, time_zone: 'America/New_York', drop_spots: [{ name: 'Campaign office', taker: LEA }] })
		.where(eq(schema.org.id, orgId));
	await scoped().insert(schema.member, { email: LEA, role: 'organizer', name: 'Lea Organizer' });
	await scoped().insert(schema.member, { email: DENNIS, role: 'organizer', name: 'Dennis Organizer' });
	const person = (key: string, name: string, extra: Partial<typeof schema.person.$inferInsert> = {}) =>
		scoped().insert(schema.person, { source_key: key, source_row: 0, name, home_quadrant: 'NE', home_address: '1 Sample St NE', phone: '202-555-0100', ...extra });
	await person(K.lea, 'Lea Organizer', { email: LEA, can_run_sheets: true });
	await person(K.dennis, 'Dennis Organizer', { email: DENNIS, can_run_sheets: true });
	await person(K.stuart, 'Stuart Sample', { can_run_sheets: true });
	await person(K.rowan, 'Rowan Example', { can_run_sheets: true, phone: '202-555-0110' });
	for (const [k, n] of [
		[K.casey, 'Casey Placeholder'],
		[K.kai, 'Kai Fixture'],
		[K.morgan, 'Morgan Mock'],
		[K.taylor, 'Taylor Test'],
		[K.sam, 'Sam Sample'],
		[K.avery, 'Avery Example'],
		[K.theo, 'Theo Fixture']
	] as const)
		await person(k, n);
	await scoped().insert(schema.place, { source_key: 'app:place-brookland', source_row: 0, name: 'Brookland Metro', quadrant: 'NE', address: '3400 Sample Ave NE' });
	await scoped().insert(schema.place, { source_key: 'app:place-union', source_row: 0, name: 'Union Market', quadrant: 'NE', address: '1309 Mock St NE' });
});
afterEach(() => vi.useRealTimers());

/** A delivery to `person` with `runner`, planned by Lea at the current fake time. */
const delivery = async (person: string, runner: string, runnerName: string, sheets = 4, date = '2026-12-15') => {
	const made = await planRun(db, orgId, LEA, { kind: 'delivery', personKey: person, runner: runnerName, runnerKey: runner, date, where: null, sheets, runnerKnows: false });
	if (!made?.ok) throw new Error(`not planned: ${made && !made.ok ? made.why : 'null'}`);
	return made.id;
};

describe('cards from runs (spec 8.2)', () => {
	test('a run whose person has no shift says the run\'s own day, not a shift (F2 fix round, I2)', async () => {
		const id = await delivery(K.theo, K.rowan, 'Rowan Example', 4, '2026-12-08');
		at(NOW.toISOString());
		const c = await card((x) => x.id === `run:${id}`);
		expect(c?.place.name).toBe('No shift booked yet');
		expect(c?.when).toBe('Run set for Tue 8 Dec');
	});

	test('a run given back needs a runner, and the runner who gave it back is not offered', async () => {
		await shift('app:s-casey', '2026-12-15');
		await book('app:b-casey', K.casey, 'app:s-casey');
		const id = await delivery(K.casey, K.stuart, 'Stuart Sample');
		expect(await cantDo(db, orgId, K.stuart, id)).toMatchObject({ ok: true });
		at(NOW.toISOString());
		const c = await card((x) => x.id === `run:${id}`);
		expect(c).toMatchObject({ kind: 'drop', column: 'need', stop: 2, title: '4 blank sheets to Casey P.', why: "Stuart can't do it and gave it back.", runner: null });
		expect(c!.place).toEqual({ name: 'Brookland Metro', part: 'Northeast', address: '3400 Sample Ave NE' });
		expect(c!.when).toBe("Before Casey P.'s shift, Tue 15 Dec");
		const give = c!.actions.find((a) => a.kind === 'give');
		expect(give?.label).toBe('Give it to a runner');
		const offered = give && give.kind === 'give' ? give.choices.map((x) => x.who) : [];
		expect(offered).not.toContain(K.stuart);
		expect(offered).toEqual(expect.arrayContaining([K.rowan, K.lea]));
		expect(c!.actions.map((a) => a.label)).toContain("I'll do it myself");
		// Giving it to Stuart again is refused; to Rowan it goes in progress, and Undo puts it back.
		expect(await giveTo(db, await group(), LEA, c!.id, { kind: 'runner', who: K.stuart }, NOW)).toMatchObject({ ok: false });
		const given = await giveTo(db, await group(), LEA, c!.id, { kind: 'runner', who: K.rowan }, NOW);
		expect(given).toMatchObject({ ok: true, words: "Given to Rowan. It's on Rowan's Sheet runs now, with Casey's number." });
		expect(await card((x) => x.id === `run:${id}`)).toMatchObject({ column: 'prog', stop: 3, runner: 'Rowan', stuckDays: 0 });
		if (!given.ok) throw new Error('not given');
		await undo(db, orgId, given.change, LEA);
		expect(await card((x) => x.id === `run:${id}`)).toMatchObject({ column: 'need', runner: null });
	});

	test('a runner with no when and where for 2 days needs someone, with a red reason, worked out from now', async () => {
		await shift('app:s-kai', '2026-12-15');
		await book('app:b-kai', K.kai, 'app:s-kai');
		at('2026-12-11T15:00:00Z');
		const id = await delivery(K.kai, K.rowan, 'Rowan Example', 5);
		at(NOW.toISOString());
		// One day on: in progress.
		expect(await card((x) => x.id === `run:${id}`, LEA, new Date('2026-12-12T23:30:00Z'))).toMatchObject({ column: 'prog', stuckDays: 1 });
		const c = await card((x) => x.id === `run:${id}`);
		expect(c).toMatchObject({ column: 'need', stop: 3, stuckDays: 2, title: '5 blank sheets to Kai F.' });
		expect(c!.why).toBe("Rowan has had this run 2 days, and Rowan and Kai F. haven't picked when and where yet.");
		expect(c!.actions.map((a) => a.label)).toEqual(['Call Rowan E.', 'Give it to someone else', 'I set it up myself']);
		expect(c!.actions[0]).toMatchObject({ kind: 'call', tel: '2025550110' });
		// When and where takes it back to In progress.
		expect(await whenWhereFor(db, await group(), LEA, c!.id, "Mon 9 am, at Kai F.'s door")).toMatchObject({ ok: true });
		expect(await card((x) => x.id === `run:${id}`)).toMatchObject({ column: 'prog', whenWhere: "Mon 9 am, at Kai F.'s door", stuckDays: null });
	});

	test("I set it up myself gives the run to the organizer's People record with when and where, in one batch", async () => {
		await shift('app:s-kai', '2026-12-15');
		await book('app:b-kai', K.kai, 'app:s-kai');
		at('2026-12-10T15:00:00Z');
		const id = await delivery(K.kai, K.rowan, 'Rowan Example', 5);
		at(NOW.toISOString());
		const done = await doItMyself(db, await group(), LEA, `run:${id}`, 'Mon 9 am, at the library', NOW);
		expect(done).toMatchObject({ ok: true, words: "Saved. It's on your runs now, Lea." });
		const [run] = await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, id));
		expect(run).toMatchObject({ runner_key: K.lea, when_where: 'Mon 9 am, at the library', assigned_by: LEA });
		// Dennis has no People record that runs sheets... give him none: no self action and a refusal.
		await scoped().update(schema.person, { email: null }, eq(schema.person.source_key, K.dennis));
		expect((await card((x) => x.id === `run:${id}`, DENNIS))!.actions.map((a) => a.label)).not.toContain('I set it up myself');
		if (!done.ok) throw new Error('not saved');
		const lines = await scoped().select(schema.change, eq(schema.change.batch, (await scoped().select(schema.change, eq(schema.change.id, done.change)))[0].batch!));
		expect(lines.length).toBeGreaterThanOrEqual(3);
		await undo(db, orgId, done.change, LEA);
		expect((await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, id)))[0]).toMatchObject({ runner_key: K.rowan, when_where: null });
	});

	test('a run done this week is one line in Done, and Mark done puts it there', async () => {
		await shift('app:s-theo', '2026-12-12');
		await book('app:b-theo', K.theo, 'app:s-theo');
		at('2026-12-10T15:00:00Z');
		const id = await delivery(K.theo, K.dennis, 'Dennis Organizer', 4, '2026-12-11');
		await scoped().update(schema.sheet_run, { when_where: 'Fri noon' }, eq(schema.sheet_run.id, id));
		at('2026-12-11T17:00:00Z');
		expect(await markDone(db, await group(), LEA, `run:${id}`, new Date('2026-12-11T17:00:00Z'))).toMatchObject({ ok: true, words: 'Marked done.' });
		at(NOW.toISOString());
		const c = await card((x) => x.id === `run:${id}`);
		expect(c).toMatchObject({ column: 'done', stop: 4, title: 'Dennis dropped 4 blank sheets with Theo F., Fri 11 Dec.', actions: [] });
		// Next week it is gone.
		expect(await card((x) => x.id === `run:${id}`, LEA, new Date('2026-12-21T15:00:00Z'))).toBeUndefined();
	});

	test('a synced group shows runs with no run actions; a mirror group none that write', async () => {
		await shift('app:s-casey', '2026-12-15');
		await book('app:b-casey', K.casey, 'app:s-casey');
		const id = await delivery(K.casey, K.rowan, 'Rowan Example');
		at(NOW.toISOString());
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const c = await card((x) => x.id === `run:${id}`);
		expect(c?.actions.filter((a) => a.kind !== 'call')).toEqual([]);
		expect(await giveTo(db, await group(), LEA, `run:${id}`, { kind: 'runner', who: K.lea }, NOW)).toMatchObject({ ok: false });
		expect(await doItMyself(db, await group(), LEA, `run:${id}`, 'Mon', NOW)).toMatchObject({ ok: false });
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		const mirror = await cards();
		expect(mirror.length).toBeGreaterThan(0);
		for (const x of mirror) expect(x.actions.every((a) => a.kind === 'call' || a.kind === 'people')).toBe(true);
	});
});

describe('asks for more sheets (B1 carry)', () => {
	test('a pick-up ask is Blank sheets to collect; once answered it never shows, though the ask stays open', async () => {
		await shift('app:s-avery', '2026-12-17', 'app:place-union');
		await book('app:b-avery', K.avery, 'app:s-avery');
		at(NOW.toISOString());
		await askMore(db, await group(), K.avery, { bookingKey: 'app:b-avery', count: 3, how: 'pickup' }, NOW);
		const c = await card((x) => x.kind === 'collect');
		expect(c).toMatchObject({ column: 'need', stop: 2, title: '3 blank sheets for Avery E. to pick up', why: 'Avery E. asked today, on their Volunteer Scheduling Page. Picks them up from someone.' });
		const give = c!.actions.find((a) => a.kind === 'give');
		expect(give?.kind === 'give' && give.choices.map((x) => x.label)).toEqual(expect.arrayContaining(['Lea · 0 runs', 'Rowan · 0 runs']));
		// Blank sheets reach Avery after the ask: answered (moreSheets' rule), so no card; the ask row stays open.
		await scoped().insert(schema.handoff, {
			source_key: 'app:h-avery',
			source_row: 0,
			person_key: K.avery,
			date: '2026-12-14',
			what_happened: 'Blank sheets delivered',
			volunteer: 'Avery Example',
			sheets: 3
		});
		const later = new Date('2026-12-14T20:00:00Z');
		expect(await card((x) => x.kind === 'collect', LEA, later)).toBeUndefined();
		expect((await scoped().select(schema.sheet_ask)).every((a) => a.closed_at === null)).toBe(true);
	});

	test('a drop-off ask in a moved group is its run, with the ask as its reason', async () => {
		await shift('app:s-avery', '2026-12-17', 'app:place-union');
		await book('app:b-avery', K.avery, 'app:s-avery');
		at(NOW.toISOString());
		await askMore(db, await group(), K.avery, { bookingKey: 'app:b-avery', count: 3, how: 'dropoff' }, NOW);
		const c = await card((x) => x.kind === 'drop');
		expect(c).toMatchObject({ id: expect.stringMatching(/^run:/), stop: 2, why: 'Avery E. asked today, on their Volunteer Scheduling Page.', place: { name: 'Union Market' } });
		expect((await cards()).filter((x) => x.who === 'Avery E.')).toHaveLength(1);
	});
});

describe('signed sheets (spec 8.2)', () => {
	const reported = async (how: 'pickup' | 'handover', key = 'app:b-sam') => {
		await shift('app:s-sam', '2026-12-11');
		await book(key, K.sam, 'app:s-sam', 'booked', { with_circulator: 40 });
		await scoped().insert(schema.shift_report, {
			booking_key: key,
			person_key: K.sam,
			shift_key: 'app:s-sam',
			went: 'yes',
			signatures: 40,
			sheets: 4,
			return_how: how,
			finished_at: new Date('2026-12-11T22:00:00Z'),
			answered_by: `volunteer:${K.sam}`
		});
	};

	test('"I\'ll bring them to you" is In progress with Got them', async () => {
		await reported('handover');
		at(NOW.toISOString());
		const c = await card((x) => x.id === 'out:app:b-sam');
		expect(c).toMatchObject({ kind: 'bring', column: 'prog', stop: 6, title: 'Sam S. is bringing about 4 signed sheets', actions: [{ kind: 'gotThem', label: 'Got them' }] });
	});

	test('a pick-up with nobody to collect needs a runner at stop 5', async () => {
		await reported('pickup');
		at(NOW.toISOString());
		const c = await card((x) => x.id === 'out:app:b-sam');
		expect(c).toMatchObject({ kind: 'pick', column: 'need', stop: 5, title: 'About 4 signed sheets from Sam S.', why: 'Sam S. asked to have the signed sheets picked up.' });
		expect(await giveTo(db, await group(), LEA, c!.id, { kind: 'runner', who: K.stuart }, NOW)).toMatchObject({ ok: true });
		// The pickup run with Stuart stands for it now.
		expect(await card((x) => x.id === 'out:app:b-sam')).toBeUndefined();
		expect(await card((x) => x.kind === 'pick' && x.runner === 'Stuart')).toMatchObject({ column: 'prog', stop: 6 });
	});
});

describe('a dropped shift and a report owed (spec 8.2)', () => {
	const morgan = async () => {
		await shift('app:s-morgan', '2026-12-16', 'app:place-union');
		await book('app:b-morgan', K.morgan, 'app:s-morgan', 'cancelled');
		await scoped().insert(schema.handoff, {
			source_key: 'app:h-morgan',
			source_row: 0,
			person_key: K.morgan,
			date: '2026-12-08',
			what_happened: 'Blank sheets delivered',
			volunteer: 'Morgan Mock',
			sheets: 6
		});
		at(NOW.toISOString());
	};

	test('a dropped shift with blank sheets: Call, Get the blank sheets back, keeps them', async () => {
		await morgan();
		const c = await card((x) => x.kind === 'shift');
		expect(c).toMatchObject({
			id: 'shift:app:b-morgan',
			column: 'need',
			stop: 4,
			title: "Morgan M. can't make the Wednesday, Dec 16th shift",
			why: 'The spot is open again on the calendar. Morgan M. still has 6 blank sheets.'
		});
		expect(c!.actions.map((a) => a.label)).toEqual(['Call Morgan M.', 'Get the blank sheets back', 'Morgan M. keeps them']);
		const fetched = await fetchBlank(db, await group(), LEA, c!.id, NOW);
		expect(fetched).toMatchObject({ ok: true, words: "A pick-up of Morgan's blank sheets is waiting for a runner." });
		expect(await card((x) => x.kind === 'shift')).toBeUndefined();
		expect(await card((x) => x.blank)).toMatchObject({ kind: 'pick', column: 'need', stop: 4, title: '6 blank sheets back from Morgan M.', why: 'Morgan M. dropped the shift, so the sheets can go to someone else.' });
		if (!fetched.ok) throw new Error('not fetched');
		await undo(db, orgId, fetched.change, LEA);
		expect(await card((x) => x.kind === 'shift')).toBeDefined();
	});

	test('blank sheets back, given and done, leave the volunteer and join the runner\'s stock, never signed custody', async () => {
		await morgan();
		await fetchBlank(db, await group(), LEA, 'shift:app:b-morgan', NOW);
		const c = await card((x) => x.blank);
		expect(await giveTo(db, await group(), LEA, c!.id, { kind: 'runner', who: K.rowan }, NOW)).toMatchObject({ ok: true });
		expect(await card((x) => x.blank)).toMatchObject({ column: 'prog', stop: 4, runner: 'Rowan' });
		expect(await markDone(db, await group(), LEA, c!.id, NOW)).toMatchObject({ ok: true });
		expect(await card((x) => x.blank)).toMatchObject({ column: 'done', title: 'Rowan picked up 6 blank sheets from Morgan M., Sun 13 Dec.' });
		const rows = await scoped().select(schema.handoff);
		expect(rows.some((h) => h.what_happened === 'Signed sheets with runner')).toBe(false);
		const { sheetsOutFrom, runnerStock } = await import('../../src/lib/schedule/handoffs');
		expect(sheetsOutFrom(rows.filter((h) => h.person_key === K.morgan))).toBe(0);
		expect(runnerStock(rows, K.rowan)).toBe(6);
	});

	test('"<name> keeps them" writes a note and the card goes', async () => {
		await morgan();
		expect(await keepBlank(db, await group(), LEA, 'shift:app:b-morgan', NOW)).toMatchObject({ ok: true, words: 'Done. Morgan keeps the sheets for a later shift.' });
		expect(await card((x) => x.kind === 'shift')).toBeUndefined();
		expect((await scoped().select(schema.note))[0]).toMatchObject({ person_key: K.morgan, text: keepNote('2026-12-16') });
		// Checked again under the lock: a second keeps-them and Get the blank sheets back are refused, and so is a past shift.
		expect(await keepBlank(db, await group(), LEA, 'shift:app:b-morgan', NOW)).toMatchObject({ ok: false });
		expect(await fetchBlank(db, await group(), LEA, 'shift:app:b-morgan', NOW)).toMatchObject({ ok: false });
		expect(await scoped().select(schema.note)).toHaveLength(1);
		await scoped().delete(schema.note);
		expect(await keepBlank(db, await group(), LEA, 'shift:app:b-morgan', new Date('2026-12-17T15:00:00Z'))).toMatchObject({ ok: false });
	});

	test('a report not in by the next evening is a card, from 6 pm the day after', async () => {
		await shift('app:s-taylor', '2026-12-12', 'app:place-union');
		await book('app:b-taylor', K.taylor, 'app:s-taylor');
		at(NOW.toISOString());
		const c = await card((x) => x.kind === 'report');
		expect(c).toMatchObject({ column: 'need', stop: 5, title: "Taylor T. hasn't said how the Saturday, Dec 12th shift went" });
		expect(c!.actions.map((a) => a.label)).toEqual(['Call Taylor T.', 'Open Taylor T. in People']);
		// At noon the day after it is not a card yet.
		expect(await card((x) => x.kind === 'report', LEA, new Date('2026-12-13T17:00:00Z'))).toBeUndefined();
	});

	test('the newest logged contact is the last call, in words that say message', async () => {
		await shift('app:s-taylor', '2026-12-12', 'app:place-union');
		await book('app:b-taylor', K.taylor, 'app:s-taylor');
		await scoped().insert(schema.contact, { person_key: K.taylor, at: new Date('2026-12-11T15:00:00Z'), kind: 'texted', by: LEA });
		await scoped().insert(schema.contact, { person_key: K.taylor, at: new Date('2026-12-12T15:00:00Z'), kind: 'left-message', by: LEA });
		at(NOW.toISOString());
		expect((await card((x) => x.kind === 'report'))!.lastCall).toBe('Lea called Taylor T., Sat 12 Dec: left a message.');
	});

	test('petition off: no cards', async () => {
		await morgan();
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		expect(await cards()).toEqual([]);
	});
});

test('only organizer routes and server modules import the board (M2)', () => {
	const files: string[] = [];
	const walk = (dir: string) => {
		for (const f of readdirSync(dir)) {
			const p = join(dir, f);
			if (statSync(p).isDirectory()) walk(p);
			else if (/\.(ts|js|svelte)$/.test(p)) files.push(p);
		}
	};
	walk('src');
	const importers = files.filter((f) => /from\s+['"][^'"]*(app\/board|boardCards)['"]/.test(readFileSync(f, 'utf8')));
	expect(importers.length).toBeGreaterThan(0);
	for (const f of importers) expect(f.startsWith(join('src', 'routes', '(app)')) || f.startsWith(join('src', 'lib', 'server')), f).toBe(true);
});

/** Sam reported 40 signatures on 4 sheets from Friday's shift, with a way back. */
const samReported = async (how: 'pickup' | 'handover') => {
	await shift('app:s-sam', '2026-12-11');
	await book('app:b-sam', K.sam, 'app:s-sam', 'booked', { with_circulator: 40 });
	await scoped().insert(schema.shift_report, {
		booking_key: 'app:b-sam',
		person_key: K.sam,
		shift_key: 'app:s-sam',
		went: 'yes',
		signatures: 40,
		sheets: 4,
		return_how: how,
		finished_at: new Date('2026-12-11T22:00:00Z'),
		answered_by: `volunteer:${K.sam}`
	});
};
/** A blank-sheets pick-up for Sam, open, with or without a runner. */
const samBlankRun = async (runner: string | null = null) =>
	(
		await scoped().insert(schema.sheet_run, {
			kind: 'pickup',
			blank: true,
			person_key: K.sam,
			runner: runner ? 'Rowan Example' : null,
			runner_key: runner,
			date: '2026-12-13',
			sheets: 3,
			assigned_by: LEA
		})
	)[0].id;

describe('fix round 1: blank pick-ups never read as signed (I1, I2)', () => {
	test('stillOut and the board keep Sam\'s signed sheets apart from a blank pick-up, open and done', async () => {
		await samReported('pickup');
		const blankRun = await samBlankRun(K.rowan);
		at(NOW.toISOString());
		const row = async () => (await stillOut(db, orgId, '2026-12-13', 10)).shifts.find((o) => o.bookingKey === 'app:b-sam')!;
		expect(await row()).toMatchObject({ run: null, withRunner: null });
		expect(await card((x) => x.id === 'out:app:b-sam')).toMatchObject({ kind: 'pick', column: 'need', stop: 5 });
		expect(await markDone(db, await group(), LEA, `run:${blankRun}`, NOW)).toMatchObject({ ok: true });
		expect(await row()).toMatchObject({ run: null, withRunner: null });
		expect(await card((x) => x.id === 'out:app:b-sam')).toMatchObject({ column: 'need' });
		expect((await scoped().select(schema.handoff)).some((h) => h.what_happened === 'Signed sheets with runner')).toBe(false);
	});

	test('the runner pool labels a blank pick-up as blank sheets', async () => {
		await db.update(schema.org).set({ runner_pool: true }).where(eq(schema.org.id, orgId));
		const id = await samBlankRun();
		await scoped().update(schema.sheet_run, { asked: true }, eq(schema.sheet_run.id, id));
		const near = await openRunsNear(db, orgId, K.rowan, '2026-12-13');
		expect(near.find((n) => n.runId === id)?.words).toMatch(/^Pick up blank sheets/);
	});

	test('Got them on Sam\'s signed sheets leaves the blank pick-up alone, and the bring card goes', async () => {
		await samReported('handover');
		const blankRun = await samBlankRun();
		at(NOW.toISOString());
		expect(await gotThemFor(db, await group(), LEA, 'out:app:b-sam')).toMatchObject({ ok: true });
		expect(await card((x) => x.id === 'out:app:b-sam')).toBeUndefined();
		expect((await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, blankRun)))[0]).toMatchObject({ flag: null, done_at: null });
	});
});

describe('fix round 1: more card actions (M5)', () => {
	test('a delivery the volunteer says never came: "<first> has them" settles it in a moved group, never in a synced one', async () => {
		await shift('app:s-casey', '2026-12-15');
		await book('app:b-casey', K.casey, 'app:s-casey');
		const id = await delivery(K.casey, K.rowan, 'Rowan Example');
		await scoped().update(schema.sheet_run, { done_at: new Date('2026-12-12T15:00:00Z'), flag: 'not_come' }, eq(schema.sheet_run.id, id));
		at(NOW.toISOString());
		const c = await card((x) => x.id === `run:${id}`);
		expect(c).toMatchObject({ column: 'need', stop: 3, why: "Rowan marked it done, and Casey P. says the sheets haven't come." });
		expect(c!.actions.map((a) => a.label)).toEqual(['Call Casey P.', 'Casey P. has them']);
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		expect((await card((x) => x.id === `run:${id}`))!.actions.map((a) => a.label)).toEqual(['Call Casey P.']);
		expect(await hasThem(db, await group(), LEA, `run:${id}`)).toMatchObject({ ok: false });
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		expect(await hasThem(db, await group(), LEA, `run:${id}`)).toMatchObject({ ok: true });
		expect(await card((x) => x.id === `run:${id}`)).toMatchObject({ column: 'done' });
	});

	const avery = async (has: 'pickup' | 'dropoff') => {
		await shift('app:s-avery', '2026-12-17', 'app:place-union');
		await book('app:b-avery', K.avery, 'app:s-avery');
		await scoped().insert(schema.sheet_plan, {
			booking_key: 'app:b-avery',
			person_key: K.avery,
			shift_key: 'app:s-avery',
			has,
			sheets: 3,
			answered_at: new Date('2026-12-08T15:00:00Z'),
			answered_by: `volunteer:${K.avery}`
		});
		at(NOW.toISOString());
	};

	test('synced: a lot given to a runner counts in their load until it is delivered (eight-volunteer run)', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		await avery('pickup');
		// Casey's sheets, already given to Lea on her plan: one lot, not yet delivered.
		await shift('app:s-casey', '2026-12-18', 'app:place-union');
		await book('app:b-casey', K.casey, 'app:s-casey');
		await scoped().insert(schema.sheet_plan, {
			booking_key: 'app:b-casey',
			person_key: K.casey,
			shift_key: 'app:s-casey',
			has: 'dropoff',
			sheets: 5,
			answered_at: NOW,
			answered_by: `volunteer:${K.casey}`,
			assigned_at: NOW,
			assigned_by: LEA,
			giver_kind: 'runner',
			giver: K.lea
		});
		const labels = async () => {
			const give = (await card((x) => x.id === 'plan:app:b-avery'))!.actions.find((a) => a.kind === 'give');
			return give?.kind === 'give' ? give.choices.map((x) => x.label) : [];
		};
		expect(await labels()).toEqual(expect.arrayContaining(['Lea · 1 run', 'Rowan · 0 runs']));
		// Delivered on is typed: the lot is done and leaves the load.
		await scoped().insert(schema.handoff, { source_key: 'app:h-casey', source_row: 0, person_key: K.casey, date: '2026-12-13', what_happened: 'Blank sheets delivered', volunteer: 'Casey Placeholder', sheets: 5 });
		expect(await labels()).toEqual(expect.arrayContaining(['Lea · 0 runs']));
	});

	test('blank sheets to collect at booking go to a drop spot or At the shift through markAssigned', async () => {
		await avery('pickup');
		const c = await card((x) => x.id === 'plan:app:b-avery');
		expect(c).toMatchObject({ kind: 'collect', stop: 2, why: 'Avery E. asked when booking. Picks them up from someone.' });
		const give = c!.actions.find((a) => a.kind === 'give');
		expect(give?.kind === 'give' && give.choices.map((x) => x.label)).toEqual(expect.arrayContaining(['Campaign office', 'At the shift']));
		const saved = await giveTo(db, await group(), LEA, c!.id, { kind: 'spot', who: 'Campaign office' }, NOW);
		expect(saved).toMatchObject({ ok: true });
		expect(await card((x) => x.id === 'plan:app:b-avery')).toBeUndefined();
		if (!saved.ok) throw new Error('not saved');
		await undo(db, orgId, saved.change, LEA);
		expect(await giveTo(db, await group(), LEA, c!.id, { kind: 'member', who: LEA }, NOW)).toMatchObject({ ok: true });
		expect((await scoped().select(schema.sheet_plan))[0]).toMatchObject({ giver_kind: 'member', giver: LEA, giver_day: '2026-12-17' });
	});

	test('synced: a drop-off ask is given on the ask itself, never on the booking\'s plan (final review C1); with no stack of its own it is read only', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		await avery('dropoff');
		const made = await askMore(db, await group(), K.avery, { bookingKey: 'app:b-avery', count: 3, how: 'dropoff' }, new Date('2026-12-13T15:00:00Z'));
		const c = await card((x) => x.kind === 'drop');
		expect(c).toMatchObject({ id: `ask:${made.id}`, stop: 2 });
		expect(c!.actions.map((a) => a.label)).toEqual(['Give it to']);
		const offered = c!.actions[0].kind === 'give' ? c!.actions[0].choices.map((x) => x.label) : [];
		expect(offered).toContain(BRING_THEM);
		expect((await cards()).filter((x) => x.who === 'Avery E.')).toHaveLength(1);
		const [planBefore] = await scoped().select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, 'app:b-avery'));
		// This group has no workbook to send to, so the Sheet log write cannot land, and the words say so.
		expect(await giveTo(db, await group(), LEA, c!.id, { kind: 'runner', who: K.rowan }, NOW)).toMatchObject({
			ok: true,
			words: `Saved in the app. Rowan Example hands Avery the sheets. ${NOT_IN_WORKBOOK_WORDS}`
		});
		expect(await card((x) => x.id === c!.id)).toBeUndefined();
		const [a] = await scoped().select(schema.sheet_ask, eq(schema.sheet_ask.id, made.id));
		expect(a).toMatchObject({ giver_kind: 'runner', giver: K.rowan, assigned_by: LEA });
		expect((await scoped().select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, 'app:b-avery')))[0]).toEqual(planBefore);
		await shift('app:s-kai', '2026-12-18');
		await book('app:b-kai', K.kai, 'app:s-kai');
		await askMore(db, await group(), K.kai, { bookingKey: 'app:b-kai', count: 2, how: 'dropoff' }, new Date('2026-12-13T16:00:00Z'));
		expect((await card((x) => x.who === 'Kai F.'))!.actions.map((x) => x.label)).toEqual(['Give it to']);
		// An ask with no stack (none is made outside askMore) is read only.
		await scoped().insert(schema.sheet_ask, { person_key: K.theo, count: 2, how: 'pickup', asked_at: new Date('2026-12-13T16:00:00Z') });
		expect((await card((x) => x.who === 'Theo F.'))!.actions).toEqual([]);
	});

	test('a handoff dated the ask\'s own day never hides it: it may be the morning\'s drop; one dated after its day does (fix round 2, N3)', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		await shift('app:s-kai', '2026-12-18');
		await book('app:b-kai', K.kai, 'app:s-kai');
		// Kai got sheets this morning (a handoff dated today), runs short, and asks for 2 more in the afternoon.
		await scoped().insert(schema.handoff, { source_key: 'h-kai-morning', source_row: 2, person_key: K.kai, date: '2026-12-13', what_happened: 'Blank sheets delivered', sheets: 5 });
		const made = await askMore(db, await group(), K.kai, { bookingKey: 'app:b-kai', count: 2, how: 'pickup' }, new Date('2026-12-13T19:00:00Z'));
		const c = await card((x) => x.id === `ask:${made.id}`);
		expect(c).toBeDefined();
		expect(c!.actions.map((a) => a.label)).toContain('Give it to');
		// The next day's drop answers it.
		await scoped().insert(schema.handoff, { source_key: 'h-kai-next', source_row: 3, person_key: K.kai, date: '2026-12-14', what_happened: 'Blank sheets delivered', sheets: 2 });
		expect(await card((x) => x.id === `ask:${made.id}`, LEA, new Date('2026-12-14T15:00:00Z'))).toBeUndefined();
	});

	test('synced: an ask follows the person off a cancelled shift, and with no shift left offers no At the shift (walkthrough 2026-12-07)', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		await shift('app:s-kai-1', '2026-12-15');
		await shift('app:s-kai-2', '2026-12-19', 'app:place-union');
		await book('app:b-kai-1', K.kai, 'app:s-kai-1');
		await book('app:b-kai-2', K.kai, 'app:s-kai-2');
		const made = await askMore(db, await group(), K.kai, { bookingKey: 'app:b-kai-1', count: 2, how: 'pickup' }, new Date('2026-12-13T16:00:00Z'));
		const labels = (c: Card | undefined) => {
			const g = c?.actions.find((a) => a.kind === 'give');
			return g && g.kind === 'give' ? g.choices.map((x) => x.label) : [];
		};
		expect((await card((x) => x.id === `ask:${made.id}`))!.day).toBe('2026-12-15');
		// Kai can't make the first shift: the ask moves to the next one.
		await scoped().update(schema.booking, { state: 'cancelled' }, eq(schema.booking.source_key, 'app:b-kai-1'));
		const moved = await card((x) => x.id === `ask:${made.id}`);
		expect(moved!.day).toBe('2026-12-19');
		expect(labels(moved)).toContain('At the shift');
		// And off the second: no shift left, so no At the shift, and giving it there is refused.
		await scoped().update(schema.booking, { state: 'cancelled' }, eq(schema.booking.source_key, 'app:b-kai-2'));
		const none = await card((x) => x.id === `ask:${made.id}`);
		expect(none!.place?.name).toBe('No shift booked yet');
		expect(labels(none)).not.toContain('At the shift');
		expect(await giveTo(db, await group(), LEA, `ask:${made.id}`, { kind: 'member', who: LEA }, NOW)).toMatchObject({ ok: false });
	});

	test('synced: with no runners marked, a drop-off still has Give it to, and the organizer can bring them (walkthrough 2026-12-07)', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		await scoped().update(schema.person, { can_run_sheets: false }, eq(schema.person.org_id, orgId));
		await avery('dropoff');
		const c = await card((x) => x.id === 'plan:app:b-avery');
		const give = c!.actions.find((a) => a.kind === 'give');
		expect(give && give.kind === 'give' ? give.choices : []).toEqual([{ kind: 'member', who: LEA, label: BRING_THEM }]);
		expect(await giveTo(db, await group(), LEA, c!.id, { kind: 'member', who: LEA }, NOW)).toMatchObject({ ok: true });
		expect(await card((x) => x.id === 'plan:app:b-avery')).toBeUndefined();
		await shift('app:s-kai', '2026-12-18');
		await book('app:b-kai', K.kai, 'app:s-kai');
		const made = await askMore(db, await group(), K.kai, { bookingKey: 'app:b-kai', count: 2, how: 'dropoff' }, new Date('2026-12-13T16:00:00Z'));
		expect(await giveTo(db, await group(), LEA, `ask:${made.id}`, { kind: 'spot', who: 'Anywhere' }, NOW)).toMatchObject({ ok: false });
		expect(await giveTo(db, await group(), LEA, `ask:${made.id}`, { kind: 'member', who: LEA }, NOW)).toMatchObject({ ok: true });
	});

	test('synced: a drop-off plan from booking is a card a runner can be named on', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		await avery('dropoff');
		const c = await card((x) => x.id === 'plan:app:b-avery');
		expect(c).toMatchObject({ kind: 'drop', stop: 2, why: 'Avery E. asked when booking.' });
		expect(await giveTo(db, await group(), LEA, c!.id, { kind: 'runner', who: K.rowan }, NOW)).toMatchObject({ ok: true });
		expect(await card((x) => x.id === 'plan:app:b-avery')).toBeUndefined();
	});

	test('I\'ll do it myself on signed sheets keeps the count, and is refused once someone collects them', async () => {
		await samReported('pickup');
		at(NOW.toISOString());
		expect(await doItMyself(db, await group(), LEA, 'out:app:b-sam', 'Mon 5 pm, at Sam S.\'s', NOW)).toMatchObject({ ok: true });
		expect(await card((x) => x.kind === 'pick' && x.runner === 'Lea')).toMatchObject({ sheets: 4, title: 'About 4 signed sheets from Sam S.', whenWhere: "Mon 5 pm, at Sam S.'s" });
		expect(await doItMyself(db, await group(), LEA, 'out:app:b-sam', 'again', NOW)).toMatchObject({ ok: false });
	});
});
