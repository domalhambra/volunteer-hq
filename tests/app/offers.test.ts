import { beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { dismissMessage, markSent, offers, oneMessage, undoSent, type Offer } from '../../src/lib/server/app/outbox';
import { movePerson } from '../../src/lib/server/app/book';
import { applyRead } from '../../src/lib/server/mirror/store';
import { forOrg } from '../../src/lib/server/db/scope';
import { readWorkbook } from '../../src/lib/workbook/read';
import { TABS, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import { makeWorkbook } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

const ORIGIN = 'https://app.example.org';
const FRI = 45996;
const DEVON = 'email:devon@example.org';
const EMERY = 'email:emery@example.org';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';

/** Dec 1, 1 pm in New York: an hour after the seed's first read. */
const SECOND_READ = new Date('2025-12-01T18:00:00Z');
/** Dec 3, 6 pm in New York: after 5 pm two days before Friday's shift. */
const WED_6PM = new Date('2025-12-03T23:00:00Z');
/** Dec 4, noon in New York: the reminder for Friday is due at 8 pm tonight. */
const THU_NOON = new Date('2025-12-04T17:00:00Z');

/** A copy with one made-up row added at the end of a tab, by header text. */
function withRow(tab: string, record: Record<string, Cell>, base: Workbook = makeWorkbook()): Workbook {
	const headerRow = Object.values(TABS).find((t) => t.name === tab)?.headerRow ?? 1;
	const headers = base[tab][headerRow - 1];
	return { ...base, [tab]: [...base[tab].map((r) => r.slice()), headers.map((h) => record[String(h)] ?? null)] };
}

/** The made-up workbook plus one Tentative Shifts row for Devon on Friday and a new People row. */
const grown = (status = 'Tentative') =>
	withRow(
		'People',
		{ Name: 'Emery Madeup', Phone: '202-555-0105', Email: 'emery@example.org', Status: 'New' },
		withRow('Shifts', { Date: FRI, Time: '11am–2pm', Location: 'Test Plaza', Spots: '2 of 3', Volunteer: 'Devon Testwell', Status: status })
	);

async function readAgain(wb: Workbook, at: Date) {
	const r = readWorkbook(wb);
	if (!r.ok) throw new Error('the made-up workbook did not read');
	await applyRead(db, orgId, r, at);
}

const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const setGroup = (v: Partial<typeof schema.org.$inferInsert>) => db.update(schema.org).set(v).where(eq(schema.org.id, orgId));
const list = async (now: Date) => offers(db, await group(), now, ORIGIN);
const devonBooking = async () => (await forOrg(db, orgId).select(schema.booking, eq(schema.booking.shift_key, PLAZA_FRI))).find((b) => b.person_key === DEVON)!;
const kinds = (os: Offer[], kind: string) => os.filter((o) => o.message.kind === kind);

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
	await setGroup({ mode: 'synced' });
});

describe("You're booked", () => {
	test('a Tentative row added by a second read is offered, typed on Shifts, with a link', async () => {
		await readAgain(grown(), SECOND_READ);
		const b = await devonBooking();
		const o = (await list(new Date('2025-12-02T15:00:00Z'))).find((x) => x.message.about === `booked:${b.source_key}`);
		expect(o).toBeTruthy();
		expect(o!.step).toBe('confirm');
		expect(o!.note).toBe('Typed on Shifts');
		expect(o!.what).toBe('Fri Dec 5, Test Plaza, 11 am to 2 pm');
		expect(o!.due.words).toBe('Send now');
		expect(o!.due.at).toEqual(SECOND_READ);
		expect(o!.message.body).toContain(`${ORIGIN}/v/`);
		// Dennis's words are on it, the bracketed ones held.
		expect(o!.message.lines?.some((l) => l.held && l.text.startsWith('- '))).toBe(true);
	});

	test('a row present at the first read is not offered', async () => {
		await readAgain(grown(), SECOND_READ);
		const booked = kinds(await list(new Date('2025-12-02T15:00:00Z')), 'booked');
		expect(booked).toHaveLength(1);
		expect(booked[0].message.personKey).toBe(DEVON);
	});

	test('the same booking cancelled is no longer offered', async () => {
		await readAgain(grown(), SECOND_READ);
		await readAgain(grown('Cancelled'), new Date('2025-12-02T12:00:00Z'));
		expect(kinds(await list(new Date('2025-12-02T15:00:00Z')), 'booked')).toEqual([]);
	});

	test("a mirror group's You're booked has no link and asks for a reply", async () => {
		await setGroup({ mode: 'mirror' });
		await readAgain(grown(), SECOND_READ);
		const [o] = kinds(await list(new Date('2025-12-02T15:00:00Z')), 'booked');
		expect(o).toBeTruthy();
		expect(o.message.body).not.toContain('/v/');
		expect(o.message.body).toContain('Reply');
	});

	test('the moved-to booking of a move is not offered: Shift changed covers it', async () => {
		await readAgain(grown(), SECOND_READ);
		await setGroup({ mode: 'moved' });
		const b = await devonBooking();
		const [plaza] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, PLAZA_FRI));
		await db
			.insert(schema.shift)
			.values({ org_id: orgId, source_key: 'shift:move-test', source_row: 0, place_key: plaza.place_key, date: '2025-12-10', start_time: '10:00', end_time: '12:00', spots: 3 });
		const r = await movePerson(db, orgId, 'America/New_York', b.source_key, 'shift:move-test', 'o@example.org', new Date('2025-12-02T12:00:00Z'));
		expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
		const os = await list(new Date('2025-12-02T15:00:00Z'));
		expect(kinds(os, 'booked')).toEqual([]);
		const [c] = kinds(os, 'changed');
		expect(c.note).toBe('Changed in the app');
		expect(c.what).toBe('Was Fri Dec 5, Test Plaza, 11 am to 2 pm. Now Wed Dec 10, Test Plaza, 10 am to noon');
	});

	test('a sent one is not offered again', async () => {
		await readAgain(grown(), SECOND_READ);
		const b = await devonBooking();
		await forOrg(db, orgId).insert(schema.message_sent, { about: `booked:${b.source_key}`, kind: 'booked', person_key: DEVON, at: SECOND_READ, by: 'o@example.org' });
		expect(kinds(await list(new Date('2025-12-02T15:00:00Z')), 'booked')).toEqual([]);
	});
});

describe('archived people', () => {
	test("an archived person with a live booking gets no You're booked", async () => {
		await readAgain(grown(), SECOND_READ);
		await db.update(schema.person).set({ archived: true }).where(eq(schema.person.source_key, DEVON));
		expect(kinds(await list(new Date('2025-12-02T15:00:00Z')), 'booked')).toEqual([]);
	});

	test('an archived person is not asked about sheets', async () => {
		await setGroup({ petition_on: true });
		const asked = async () => kinds(await list(new Date('2025-12-03T17:00:00Z')), 'sheets').map((o) => o.message.personKey);
		expect(await asked()).toContain('email:blake@example.org');
		await db.update(schema.person).set({ archived: true }).where(eq(schema.person.source_key, 'email:blake@example.org'));
		expect(await asked()).not.toContain('email:blake@example.org');
	});
});

describe('the work grows with what is offered, not with what was handled', () => {
	/** Made-up people `from` to `to`, each with a booking first seen on Friday's shift and its You're booked already sent. */
	async function handledBookings(from: number, to: number) {
		const scoped = forOrg(db, orgId);
		for (let i = from; i < to; i++) {
			const key = `email:handled${i}@example.org`;
			await scoped.insert(schema.person, { source_key: key, source_row: 0, name: `Handled Madeup${i}`, email: `handled${i}@example.org` });
			await scoped.insert(schema.booking, { source_key: `booking:handled${i}`, source_row: 0, person_key: key, shift_key: PLAZA_FRI, state: 'booked', booked_seen_at: SECOND_READ });
			await scoped.insert(schema.message_sent, { about: `booked:booking:handled${i}`, kind: 'booked', person_key: key, at: SECOND_READ, by: 'o@example.org' });
		}
	}

	/** Counts the statements `offers` starts. */
	async function statements(now: Date): Promise<number> {
		let count = 0;
		const counted = new Proxy(db, {
			get(target, prop, receiver) {
				if (prop === 'select' || prop === 'insert' || prop === 'update' || prop === 'delete') count++;
				return Reflect.get(target, prop, receiver);
			}
		});
		await offers(counted, await group(), now, ORIGIN);
		return count;
	}

	test('handled bookings make no token and add no statement', async () => {
		await readAgain(grown(), SECOND_READ);
		const now = new Date('2025-12-02T15:00:00Z');
		await handledBookings(0, 1);
		// The first call makes Devon's link; count from the second.
		await statements(now);
		const one = await statements(now);
		await handledBookings(1, 6);
		expect(await statements(now)).toBe(one);
		const tokens = (await forOrg(db, orgId).select(schema.token)).filter((t) => t.person_key?.startsWith('email:handled'));
		expect(tokens).toEqual([]);
		expect(kinds(await list(now), 'booked').map((o) => o.message.personKey)).toEqual([DEVON]);
	});
});

describe('own links are read in one statement, however many people', () => {
	/** Made-up people `from` to `to`, each booked on Friday's shift, first seen at the second read. */
	async function moreOnFriday(from: number, to: number) {
		const scoped = forOrg(db, orgId);
		for (let i = from; i < to; i++) {
			const key = `email:extra${i}@example.org`;
			await scoped.insert(schema.person, { source_key: key, source_row: 0, name: `Extra Madeup${i}`, email: `extra${i}@example.org` });
			await scoped.insert(schema.booking, { source_key: `booking:extra${i}`, source_row: 0, person_key: key, shift_key: PLAZA_FRI, state: 'booked', booked_seen_at: SECOND_READ });
		}
	}

	async function statements(now: Date): Promise<number> {
		let count = 0;
		const counted = new Proxy(db, {
			get(target, prop, receiver) {
				if (prop === 'select' || prop === 'insert' || prop === 'update' || prop === 'delete') count++;
				return Reflect.get(target, prop, receiver);
			}
		});
		await offers(counted, await group(), now, ORIGIN);
		return count;
	}

	/** Dec 6, noon in New York: Friday's shift ended, so each person on it is asked How did it go. */
	const SAT_NOON = new Date('2025-12-06T17:00:00Z');

	for (const [what, now, kind] of [
		['reminders', THU_NOON, 'reminder'],
		['How did it go', SAT_NOON, 'report']
	] as const) {
		test(what, async () => {
			await setGroup({ mode: 'moved' });
			await moreOnFriday(0, 1);
			// The first call makes the links; count from the second.
			await statements(now);
			const one = await statements(now);
			await moreOnFriday(1, 6);
			await statements(now);
			expect(await statements(now)).toBe(one);
			const os = kinds(await list(now), kind).filter((o) => o.shiftDate === '2025-12-05');
			expect(os.filter((o) => o.message.personKey?.startsWith('email:extra'))).toHaveLength(6);
			for (const o of os) expect(o.message.body).toContain(`${ORIGIN}/v/`);
		});
	}
});

describe("You're booked wins over the reminder", () => {
	test('a booking first seen after 5 pm two days before gets You\'re booked and no reminder', async () => {
		await readAgain(grown(), WED_6PM);
		const b = await devonBooking();
		const os = await list(THU_NOON);
		expect(os.map((o) => o.message.about)).toContain(`booked:${b.source_key}`);
		expect(os.map((o) => o.message.about)).not.toContain(`reminder:${b.source_key}`);
	});

	test('a booking seen earlier gets its reminder with no contact line', async () => {
		await readAgain(grown(), SECOND_READ);
		const b = await devonBooking();
		const o = (await list(THU_NOON)).find((x) => x.message.about === `reminder:${b.source_key}`);
		expect(o).toBeTruthy();
		expect(o!.step).toBe('remind');
		expect(o!.note).toBe('Not confirmed yet');
		expect(o!.due.words).toBe('Send before 8 pm today');
		expect(o!.message.body).not.toContain('Questions on the day');
	});

	/** `grown()` plus Emery, Tentative on the same Friday shift. */
	const two = () =>
		withRow('Shifts', { Date: FRI, Time: '11am–2pm', Location: 'Test Plaza', Spots: '3 of 3', Volunteer: 'Emery Madeup', Status: 'Tentative' }, grown());

	test('each reminder carries the place email to everyone on the shift', async () => {
		await readAgain(two(), SECOND_READ);
		const plaza = kinds(await list(THU_NOON), 'reminder').filter((o) => o.shiftDate === '2025-12-05');
		expect(plaza.map((o) => o.message.personKey).sort()).toEqual([DEVON, EMERY]);
		for (const o of plaza) {
			expect(o.together?.about).toBe(`reminder-place:${PLAZA_FRI}`);
			expect(o.together?.to.sort()).toEqual(['devon@example.org', 'emery@example.org']);
			expect(o.together?.body).not.toContain('Questions on the day');
		}
	});

	test('marking the place email sent leaves out each own reminder for that shift; undoing it brings them back', async () => {
		await readAgain(two(), SECOND_READ);
		const place = `reminder-place:${PLAZA_FRI}`;
		const onFri = async () => kinds(await list(THU_NOON), 'reminder').filter((o) => o.shiftDate === '2025-12-05');
		expect(await onFri()).toHaveLength(2);
		await markSent(db, orgId, 'o@example.org', { about: place, kind: 'reminder-place', personKey: null });
		expect(await onFri()).toEqual([]);
		expect(await undoSent(db, orgId, 'o@example.org', place)).toBe(true);
		expect(await onFri()).toHaveLength(2);
	});

	test("dismissing the place email leaves every person's own reminder offered", async () => {
		await readAgain(two(), SECOND_READ);
		const place = `reminder-place:${PLAZA_FRI}`;
		const onFri = async () => kinds(await list(THU_NOON), 'reminder').filter((o) => o.shiftDate === '2025-12-05');
		await dismissMessage(db, orgId, 'o@example.org', place, 'reminder-place', null);
		const left = await onFri();
		expect(left.map((o) => o.message.personKey).sort()).toEqual([DEVON, EMERY]);
		// The place email itself is not offered again.
		for (const o of left) expect(o.together).toBeNull();
	});

	test('the place email leaves out a person who gets You\'re booked instead', async () => {
		await readAgain(grown(), SECOND_READ);
		await readAgain(two(), WED_6PM);
		const plaza = kinds(await list(THU_NOON), 'reminder').filter((o) => o.shiftDate === '2025-12-05');
		expect(plaza.map((o) => o.message.personKey)).toEqual([DEVON]);
		expect(plaza[0].together).toBeNull();
	});

	test('a confirmed person is noted Confirmed', async () => {
		const confirmed = kinds(await list(WED_6PM), 'reminder').find((o) => o.message.personKey === 'email:avery@example.org');
		expect(confirmed?.note).toBe('Confirmed');
	});

	test('one reminder for every held booking: Tentative and confirmed both use the reminder template (2026-12-09)', async () => {
		await forOrg(db, orgId).insert(schema.email_template, {
			source_key: 'reminder',
			source_row: 2,
			subject: 'Made-up reminder for {place}',
			body: 'Made-up words, {first name}. {your link}',
			tone: 'green',
			check: 'ok'
		});
		const thu = kinds(await list(WED_6PM), 'reminder').filter((o) => o.shiftDate === '2025-12-04' && !o.message.about.startsWith('reminder-place'));
		expect(thu.map((o) => o.note).sort()).toEqual(['Confirmed', 'Not confirmed yet']);
		for (const o of thu) expect(o.message.subject).toMatch(/^Made-up reminder for /);
	});
});

describe('Onboarding form', () => {
	beforeEach(async () => {
		await setGroup({ setup_form_url: 'https://forms.example.org/setup' });
		await readAgain(grown(), SECOND_READ);
	});

	test('a person added on a second read is offered the Onboarding form that day', async () => {
		const o = (await list(new Date('2025-12-01T22:00:00Z'))).find((x) => x.message.about === `setup:${EMERY}`);
		expect(o).toBeTruthy();
		expect(o!.step).toBe('before');
		expect(o!.what).toBe('Added to People today');
		expect(o!.note).toBe('No Onboarding form on file');
		expect(o!.due.at).toEqual(SECOND_READ);
		expect(kinds(await list(new Date('2025-12-01T22:00:00Z')), 'setup')).toHaveLength(1);
	});

	test('a later day names the day it was added', async () => {
		const o = (await list(new Date('2025-12-03T15:00:00Z'))).find((x) => x.message.about === `setup:${EMERY}`);
		expect(o?.what).toBe('Added to People on Dec 1');
	});

	test('not 8 days later', async () => {
		expect(kinds(await list(new Date('2025-12-09T22:00:00Z')), 'setup')).toEqual([]);
	});

	test('not when the group has no Onboarding form link', async () => {
		await setGroup({ setup_form_url: null });
		expect(kinds(await list(new Date('2025-12-01T22:00:00Z')), 'setup')).toEqual([]);
	});

	test('not once the Onboarding form is on file', async () => {
		await db.update(schema.person).set({ setup_on_file: true }).where(eq(schema.person.source_key, EMERY));
		expect(kinds(await list(new Date('2025-12-01T22:00:00Z')), 'setup')).toEqual([]);
	});
});

describe('Ask about sheets', () => {
	const SAT_BLAKE = async () =>
		(await forOrg(db, orgId).select(schema.booking)).find((b) => b.person_key === 'email:blake@example.org' && b.shift_key.includes('2025-12-06') && b.state === 'confirmed')!;
	/** Dec 3, noon in New York: Saturday is 3 days out. */
	const WED_NOON = new Date('2025-12-03T17:00:00Z');

	test('a booking 3 days out with no sheets plan is offered, and not once a plan exists', async () => {
		await setGroup({ petition_on: true });
		const b = await SAT_BLAKE();
		const o = (await list(WED_NOON)).find((x) => x.message.about === `sheets:${b.source_key}`);
		expect(o).toBeTruthy();
		expect(o!.step).toBe('before');
		expect(o!.note).toBe('No sheets plan yet');
		expect(o!.message.body).toContain(`${ORIGIN}/v/`);
		await db.insert(schema.sheet_plan).values({ org_id: orgId, booking_key: b.source_key, person_key: b.person_key, shift_key: b.shift_key, answered_at: WED_NOON, answered_by: 'o@example.org', has: 'print' });
		expect((await list(WED_NOON)).map((x) => x.message.about)).not.toContain(`sheets:${b.source_key}`);
	});

	test('not 4 days out, and not with the petition off', async () => {
		const b = await SAT_BLAKE();
		expect((await list(WED_NOON)).map((x) => x.message.about)).not.toContain(`sheets:${b.source_key}`);
		await setGroup({ petition_on: true });
		expect((await list(new Date('2025-12-02T17:00:00Z'))).map((x) => x.message.about)).not.toContain(`sheets:${b.source_key}`);
	});
});

describe('How did it go', () => {
	const thursday = (os: Offer[]) => kinds(os, 'report').filter((o) => o.shiftDate === '2025-12-04');

	test('offered all of day 5, not day 6', async () => {
		// 11 pm in New York on day 5: more than 5 times 24 hours after the Thursday shifts ended.
		const evening5 = thursday(await list(new Date('2025-12-10T04:00:00Z')));
		expect(evening5.length).toBeGreaterThan(0);
		expect(evening5[0].note).toBe('No report yet');
		expect(evening5[0].due.words).toBe('Last day to ask');
		expect(thursday(await list(new Date('2025-12-10T14:00:00Z')))).toEqual([]);
	});

	test('never for a shift dated before 11 December 2026, once that day has come (B16)', async () => {
		// The made-up Thursday shifts, moved to Wednesday 9 and Friday 11 December 2026.
		const shifts = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.date, '2025-12-04'));
		expect(shifts.length).toBeGreaterThan(1);
		const [old, ...rest] = shifts;
		await forOrg(db, orgId).update(schema.shift, { date: '2026-12-09' }, eq(schema.shift.id, old.id));
		for (const x of rest) await forOrg(db, orgId).update(schema.shift, { date: '2026-12-11' }, eq(schema.shift.id, x.id));
		const dates = async (now: Date) => [...new Set(kinds(await list(now), 'report').map((o) => o.shiftDate))].sort();
		// Saturday 12 December 2026, noon in New York: the 11th is asked about, the 9th is not.
		expect(await dates(new Date('2026-12-12T17:00:00Z'))).toEqual(['2026-12-11']);
		// The 10th, before the fresh start: the 9th was still asked about, as it was then.
		expect(await dates(new Date('2026-12-10T17:00:00Z'))).toEqual(['2026-12-09']);
		// An organizer's Write the ask (/messages?only=report:...) cannot draft one for the 9th either.
		const sat = new Date('2026-12-12T17:00:00Z');
		const [oldBooking] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.shift_key, old.source_key));
		const [newBooking] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.shift_key, rest[0].source_key));
		expect(oldBooking && newBooking).toBeTruthy();
		expect(await oneMessage(db, await group(), `report:${oldBooking.source_key}`, sat, ORIGIN)).toBeNull();
		expect(await oneMessage(db, await group(), `report:${newBooking.source_key}`, sat, ORIGIN)).not.toBeNull();
	});
});

describe('the list', () => {
	test('is sorted, with the reminder due tonight before a report', async () => {
		await readAgain(grown(), SECOND_READ);
		const os = await list(THU_NOON);
		expect(os.map((o) => [o.message.kind, o.due.words])).toEqual([
			['booked', 'Send now'],
			['reminder', 'Send before 8 pm today'],
			['report', '5 days left to ask']
		]);
	});
});
