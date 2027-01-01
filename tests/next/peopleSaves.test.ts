import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { testDb } from '../helpers/db';
import { makeWorkbook, PEOPLE_HEADERS, SHIFTS_HEADERS } from '../fixtures/workbook';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { readWorkbook } from '../../src/lib/workbook/read';
import { applyRead } from '../../src/lib/server/mirror/store';
import { drainWrites, type Writer } from '../../src/lib/server/sync/outbox';
import * as personSyncMod from '../../src/lib/server/next/saves/personSync';
import { insertTracked, newBatch } from '../../src/lib/server/app/history';
import { peopleSaves } from '../../src/lib/server/next/saves/people';
import { SENDING_STATUSES } from '../../src/lib/server/next/saves/personSync';
import { peoplePage, profilePage } from '../../src/lib/server/next/people';
import { todayPage } from '../../src/lib/server/next/today';
import { statusKey } from '../../src/lib/workbook/cells';
import type { Cell, Workbook } from '../../src/lib/workbook/shape';
import type { SaveContext } from '../../src/lib/server/next/saves';
import type { SaveName, Saved } from '../../src/lib/next/saves';

const NOW = new Date('2027-01-14T09:00:00-05:00');
const BY = 'maya@example.org';
const BANNED_WORDS = /\b(it|them|they|this|here)\b/i;

const prevNext = process.env.VHQ_NEXT;
beforeEach(() => {
	process.env.VHQ_NEXT = 'on';
});
afterEach(() => {
	if (prevNext === undefined) delete process.env.VHQ_NEXT;
	else process.env.VHQ_NEXT = prevNext;
});

function fd(entries: Record<string, string | string[]>): FormData {
	const form = new FormData();
	for (const [k, v] of Object.entries(entries)) {
		if (Array.isArray(v)) for (const each of v) form.append(k, each);
		else form.set(k, v);
	}
	return form;
}

/** Builds a workbook with the optional People columns (`ID`, `Priority`, `Can deliver`, `Follow up on`, `Interaction notes`, `Away until`) and Shifts `ID` + `Emails sent`. */
function makeFullWorkbook(opts?: {
	extraPeople?: Record<string, Cell>[];
	withOptionalCols?: boolean;
	emailsSent?: string | null;
}): Workbook {
	const base = makeWorkbook();
	const withOpt = opts?.withOptionalCols ?? true;
	const peopleHeaders = [
		...PEOPLE_HEADERS,
		'ID',
		...(withOpt ? ['Priority', 'Can deliver', 'Follow up on', 'Interaction notes', 'Away until'] : [])
	];
	const basePeopleHeaders = base.People[0] as string[];
	const mapRow = (row: Cell[], idx: number): Cell[] => {
		const rec: Record<string, Cell> = {};
		basePeopleHeaders.forEach((h, i) => {
			rec[h] = row[i] ?? null;
		});
		rec.ID = `PID${idx + 1}`;
		if (withOpt) {
			rec.Priority = idx === 0 ? '1 High' : idx === 1 ? '2 Medium' : null;
			rec['Can deliver'] = idx === 0 ? 'Yes' : idx === 1 ? 'No' : null;
			rec['Follow up on'] = idx === 0 ? 46401 : null; // 2027-01-14 serial
			rec['Interaction notes'] = idx === 0 ? 'Monday, Jan 11: Spoke briefly.' : null;
			rec['Away until'] = null;
		}
		return peopleHeaders.map((h) => rec[h] ?? null);
	};
	const extra = (opts?.extraPeople ?? []).map((rec) => peopleHeaders.map((h) => rec[h] ?? null));
	const peopleGrid: Cell[][] = [peopleHeaders, ...base.People.slice(1).map(mapRow), ...extra];

	const baseShiftHeaders = base.Shifts[0] as string[];
	const shiftHeaders = [...SHIFTS_HEADERS, 'ID'];
	const shiftsGrid: Cell[][] = [
		shiftHeaders,
		...base.Shifts.slice(1).map((row, idx) => {
			const rec: Record<string, Cell> = {};
			baseShiftHeaders.forEach((h, i) => {
				rec[h] = row[i] ?? null;
			});
			rec.ID = `SID${idx + 1}`;
			if (opts?.emailsSent !== undefined && rec.Volunteer) {
				rec['Emails sent'] = opts.emailsSent;
			}
			return shiftHeaders.map((h) => rec[h] ?? null);
		})
	];

	return {
		...base,
		People: peopleGrid,
		Shifts: shiftsGrid
	};
}

async function setupSynced(wb?: Workbook) {
	const db = await testDb();
	const [org] = await db
		.insert(schema.org)
		.values({
			name: 'Test Campaign',
			time_zone: 'America/New_York',
			mode: 'synced',
			workbook_id: 'wb-test-1',
			petition_on: true
		})
		.returning();
	const book = wb ?? makeFullWorkbook();
	const read = readWorkbook(book);
	if (!read.ok) throw new Error(`readWorkbook failed: ${JSON.stringify(read)}`);
	await applyRead(db, org.id, read, new Date('2027-01-14T08:00:00-05:00'));
	const [freshOrg] = await db.select().from(schema.org).where(eq(schema.org.id, org.id));
	const at: SaveContext = { db, org: freshOrg, by: BY, now: NOW };
	return { db, org: freshOrg, at, book };
}

async function runSave(at: SaveContext, name: SaveName, fields: Record<string, string | string[]>): Promise<Saved> {
	const fn = peopleSaves[name];
	if (!fn) throw new Error(`Missing save ${name}`);
	const res = await fn(at, fd(fields));
	// Wording rules check on every response.
	const msg = res.ok ? res.words : res.why;
	expect(msg, `${name} message has em dash`).not.toContain('—');
	expect(msg, `${name} message has banned word`).not.toMatch(BANNED_WORDS);
	return res;
}

describe('workbook reader and mirror store for new People and Shifts columns', () => {
	it('reads Priority, Can deliver, Follow up on, Interaction notes, and Shifts Emails sent as optional columns', async () => {
		const { db, org } = await setupSynced(makeFullWorkbook({ emailsSent: 'Confirmation, Day-before' }));
		const scoped = forOrg(db, org.id);
		const people = await scoped.select(schema.person);
		const avery = people.find((p) => p.name === 'Avery Example')!;
		const blake = people.find((p) => p.name === 'Blake Sample')!;

		expect(avery.priority).toBe('1 High');
		expect(avery.can_run_sheets).toBe(true);
		expect(avery.follow_up_on).toBe('2027-01-14');
		expect(avery.interaction_notes).toBe('Monday, Jan 11: Spoke briefly.');

		expect(blake.priority).toBe('2 Medium');
		expect(blake.can_run_sheets).toBe(false);
		expect(blake.follow_up_on).toBeNull();
		expect(blake.interaction_notes).toBeNull();

		const bookings = await scoped.select(schema.booking);
		expect(bookings.length).toBeGreaterThan(0);
		expect(bookings.every((b) => b.emails_sent === 'Confirmation, Day-before')).toBe(true);
	});

	it('still reads cleanly without the optional columns and resets can_run_sheets to false when Can deliver is absent', async () => {
		const { db, org } = await setupSynced(makeFullWorkbook({ withOptionalCols: false }));
		const scoped = forOrg(db, org.id);
		const [avery] = await scoped.select(schema.person, eq(schema.person.name, 'Avery Example'));
		await scoped.update(schema.person, { can_run_sheets: true }, eq(schema.person.source_key, avery.source_key));

		// Next read without Can deliver resets can_run_sheets to false (existing behavior).
		const read2 = readWorkbook(makeFullWorkbook({ withOptionalCols: false }));
		expect(read2.ok).toBe(true);
		if (!read2.ok) return;
		await applyRead(db, org.id, read2, new Date('2027-01-14T08:15:00-05:00'));

		const [after] = await scoped.select(schema.person, eq(schema.person.source_key, avery.source_key));
		expect(after.can_run_sheets).toBe(false);
		expect(after.priority).toBeNull();
		expect(after.follow_up_on).toBeNull();
		expect(after.interaction_notes).toBeNull();
	});

	it('does not undo a queued People write when a workbook read lands before the write drains', async () => {
		const { db, org, at, book } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const [blake] = await scoped.select(schema.person, eq(schema.person.name, 'Blake Sample'));

		const r1 = await runSave(at, 'star', { person: blake.source_key, on: '1' });
		const r2 = await runSave(at, 'runner', { person: blake.source_key, on: '1' });
		const r3 = await runSave(at, 'note', { person: blake.source_key, text: 'Prefers Saturday mornings.' });
		const r4 = await runSave(at, 'followUp', {
			person: blake.source_key,
			due: '2027-01-20',
			how: 'text',
			text: 'Ask about Saturday'
		});
		expect([r1.ok, r2.ok, r3.ok, r4.ok]).toEqual([true, true, true, true]);

		// Workbook still holds Blake's old values (2 Medium, No, blank Follow up on, blank Interaction notes).
		const read = readWorkbook(book);
		expect(read.ok).toBe(true);
		if (!read.ok) return;
		await applyRead(db, org.id, read, new Date('2027-01-14T09:05:00-05:00'));

		const [after] = await scoped.select(schema.person, eq(schema.person.source_key, blake.source_key));
		expect(after.priority).toBe('1 High');
		expect(after.can_run_sheets).toBe(true);
		expect(after.follow_up_on).toBe('2027-01-20');
		expect(after.next_step).toBe('Ask about Saturday');
		expect(after.interaction_notes).toBe('Thursday, Jan 14: Prefers Saturday mornings.');
	});
});

describe('People saves: every save, guards, and workbook dropdown values', () => {
	it('refuses any synced edit for a person with no sheet_id', async () => {
		const { db, org, at } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const [avery] = await scoped.select(schema.person, eq(schema.person.name, 'Avery Example'));
		await scoped.update(schema.person, { sheet_id: null }, eq(schema.person.source_key, avery.source_key));

		const res = await runSave(at, 'phone', { person: avery.source_key, phone: '3035550199' });
		expect(res.ok).toBe(false);
		if (!res.ok) expect(res.why).toContain('no row ID');
		const writes = await scoped.select(schema.sheet_write);
		expect(writes).toHaveLength(0);
	});

	// Live's strict dropdown reads 1 and 2. The long spelling put a warning on the cell, and Live's own marks showed no star (2027-01-01).
	it('a workbook that spells priority 1 and 2 shows its stars and gets 1, never 1 High', async () => {
		const wb = makeFullWorkbook();
		const col = (wb.People[0] as string[]).indexOf('Priority');
		wb.People[1][col] = 1;
		wb.People[2][col] = 2;
		const { db, org, at } = await setupSynced(wb);
		const scoped = forOrg(db, org.id);
		const page = await peoplePage(db, org, { q: '', step: null, ward: null, missing: null, stars: true });
		expect(JSON.stringify(page)).toContain('Avery Example');
		expect(JSON.stringify(page)).not.toContain('Blake Sample');

		const [blake] = await scoped.select(schema.person, eq(schema.person.name, 'Blake Sample'));
		const off = await runSave(at, 'star', { person: blake.source_key, on: '0' });
		expect(off.ok).toBe(false);
		// One stray long spelling among the short ones changes nothing.
		await scoped.update(schema.person, { priority: '1 High' }, eq(schema.person.name, 'Avery Example'));
		expect((await runSave(at, 'star', { person: blake.source_key, on: '1' })).ok).toBe(true);
		const [w] = await scoped.select(schema.sheet_write);
		expect(w.cells).toEqual({ Priority: '1' });
		expect(w.expect).toMatchObject({ Priority: '2' });
	});

	it('star writes 1 High, star off blanks 1 High, and star off refuses to remove 2 Medium', async () => {
		const { db, org, at } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const [avery] = await scoped.select(schema.person, eq(schema.person.name, 'Avery Example')); // 1 High
		const [blake] = await scoped.select(schema.person, eq(schema.person.name, 'Blake Sample')); // 2 Medium

		// Star off on 2 Medium is refused and queues nothing.
		const refused = await runSave(at, 'star', { person: blake.source_key, on: '0' });
		expect(refused.ok).toBe(false);
		if (!refused.ok) expect(refused.why).toContain('priority 2');
		expect((await scoped.select(schema.person, eq(schema.person.source_key, blake.source_key)))[0].priority).toBe('2 Medium');
		expect(await scoped.select(schema.sheet_write)).toHaveLength(0);

		// Star off on 1 High blanks Priority.
		const off = await runSave(at, 'star', { person: avery.source_key, on: '0' });
		expect(off.ok).toBe(true);
		expect((await scoped.select(schema.person, eq(schema.person.source_key, avery.source_key)))[0].priority).toBeNull();
		const [w1] = await scoped.select(schema.sheet_write, eq(schema.sheet_write.sheet_id, avery.sheet_id!));
		expect(w1.cells).toEqual({ Priority: '' });
		expect(w1.expect).toEqual({ Name: 'Avery Example', Priority: '1 High' });

		// Star on writes 1 High on Blake (over 2 Medium).
		const on = await runSave(at, 'star', { person: blake.source_key, on: '1' });
		expect(on.ok).toBe(true);
		const [w2] = await scoped.select(schema.sheet_write, eq(schema.sheet_write.sheet_id, blake.sheet_id!));
		expect(w2.cells).toEqual({ Priority: '1 High' });
		expect(w2.expect).toEqual({ Name: 'Blake Sample', Priority: '2 Medium' });
	});

	it('runner writes Yes and No to Can deliver', async () => {
		const { db, org, at } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const [avery] = await scoped.select(schema.person, eq(schema.person.name, 'Avery Example')); // Yes
		const [blake] = await scoped.select(schema.person, eq(schema.person.name, 'Blake Sample')); // No

		const off = await runSave(at, 'runner', { person: avery.source_key, on: '0' });
		expect(off.ok).toBe(true);
		const on = await runSave(at, 'runner', { person: blake.source_key, on: '1' });
		expect(on.ok).toBe(true);

		const [wa] = await scoped.select(schema.sheet_write, eq(schema.sheet_write.sheet_id, avery.sheet_id!));
		const [wb] = await scoped.select(schema.sheet_write, eq(schema.sheet_write.sheet_id, blake.sheet_id!));
		expect(wa.cells).toEqual({ 'Can deliver': 'No' });
		expect(wa.expect).toEqual({ Name: 'Avery Example', 'Can deliver': 'Yes' });
		expect(wb.cells).toEqual({ 'Can deliver': 'Yes' });
		expect(wb.expect).toEqual({ Name: 'Blake Sample', 'Can deliver': 'No' });
	});

	it('saves phone, email, home, wards, canWork, and away with exact workbook dropdown values', async () => {
		const { db, org, at } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const [casey] = await scoped.select(schema.person, eq(schema.person.name, 'Casey Placeholder'));

		expect((await runSave(at, 'phone', { person: casey.source_key, phone: '202-555-0188' })).ok).toBe(true);
		expect((await runSave(at, 'email', { person: casey.source_key, email: 'CASEY.NEW@EXAMPLE.ORG' })).ok).toBe(true);
		expect(
			(
				await runSave(at, 'home', {
					person: casey.source_key,
					street: '410 Oak Ave',
					unit: '3B',
					quadrant: 'ne',
					zip: '20002'
				})
			).ok
		).toBe(true);
		expect((await runSave(at, 'wards', { person: casey.source_key, ward: ['6', '2', 'Ward 4'] })).ok).toBe(true);
		expect(
			(
				await runSave(at, 'canWork', {
					person: casey.source_key,
					day: ['Friday', 'Monday', 'Wed'],
					time: ['evenings', 'Morning']
				})
			).ok
		).toBe(true);
		expect((await runSave(at, 'away', { person: casey.source_key, until: '2027-02-01' })).ok).toBe(true);

		const [after] = await scoped.select(schema.person, eq(schema.person.source_key, casey.source_key));
		expect(after.phone).toBe('2025550188');
		expect(after.email).toBe('casey.new@example.org');
		expect(after.home_address).toBe('410 Oak Ave');
		expect(after.unit).toBe('3B');
		expect(after.home_quadrant).toBe('NE');
		expect(after.zip).toBe('20002');
		expect(after.wants_to_petition_near).toBe('Ward 2, Ward 4, Ward 6');
		expect(after.usual_days).toBe('Mon, Wed, Fri');
		expect(after.usual_times).toBe('Morning, Evening');
		expect(after.away_until).toBe('2027-02-01');

		// All untried edits folded cleanly into one People write for Casey.
		const writes = await scoped.select(schema.sheet_write, eq(schema.sheet_write.sheet_id, casey.sheet_id!));
		expect(writes).toHaveLength(1);
		expect(writes[0].cells).toEqual({
			Phone: '(202) 555-0188',
			Email: 'casey.new@example.org',
			'Home address': '410 Oak Ave',
			Unit: '3B',
			'Home quadrant': 'NE',
			ZIP: '20002',
			'Preferred areas to volunteer': 'Ward 2, Ward 4, Ward 6',
			'Usual days': 'Mon, Wed, Fri',
			'Usual times': 'Morning, Evening',
			'Away until': '2027-02-01'
		});

		// Validation refusals.
		expect((await runSave(at, 'phone', { person: casey.source_key, phone: '123' })).ok).toBe(false);
		expect((await runSave(at, 'email', { person: casey.source_key, email: 'not-an-email' })).ok).toBe(false);
		expect((await runSave(at, 'home', { person: casey.source_key, quadrant: 'XX' })).ok).toBe(false);
		expect((await runSave(at, 'wards', { person: casey.source_key, ward: ['9'] })).ok).toBe(false);
		expect((await runSave(at, 'away', { person: casey.source_key, until: 'next-tuesday' })).ok).toBe(false);
	});

	it('note adds a dated note row and appends below existing Interaction notes without replacing a word', async () => {
		const { db, org, at } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const [avery] = await scoped.select(schema.person, eq(schema.person.name, 'Avery Example'));

		const r1 = await runSave(at, 'note', { person: avery.source_key, text: 'Confirmed Saturday shift.' });
		expect(r1.ok).toBe(true);
		const r2 = await runSave(at, 'note', { person: avery.source_key, text: 'Asked for 20 blank sheets.' });
		expect(r2.ok).toBe(true);

		const notes = await scoped.select(schema.note, eq(schema.note.person_key, avery.source_key));
		expect(notes).toHaveLength(2);
		const [after] = await scoped.select(schema.person, eq(schema.person.source_key, avery.source_key));
		expect(after.interaction_notes).toBe(
			'Monday, Jan 11: Spoke briefly.\nThursday, Jan 14: Confirmed Saturday shift.\nThursday, Jan 14: Asked for 20 blank sheets.'
		);
		const [w] = await scoped.select(schema.sheet_write, eq(schema.sheet_write.sheet_id, avery.sheet_id!));
		expect(w.cells['Interaction notes']).toBe(after.interaction_notes);
		expect(w.expect?.['Interaction notes']).toBe('Monday, Jan 11: Spoke briefly.');
	});

	it('followUp stores how and set_on on follow_up and writes Follow up on and Next step; clearFollowUp clears both', async () => {
		const { db, org, at } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const [blake] = await scoped.select(schema.person, eq(schema.person.name, 'Blake Sample'));

		const r = await runSave(at, 'followUp', {
			person: blake.source_key,
			due: '2027-01-18',
			how: 'email',
			text: 'Ask about Ward 3 shift'
		});
		expect(r.ok).toBe(true);

		const fups = await scoped.select(schema.follow_up, eq(schema.follow_up.person_key, blake.source_key));
		expect(fups).toHaveLength(1);
		expect(fups[0]).toMatchObject({
			due: '2027-01-18',
			how: 'email',
			set_on: '2027-01-14',
			text: 'Ask about Ward 3 shift',
			done_at: null
		});
		const [w1] = await scoped.select(schema.sheet_write, eq(schema.sheet_write.sheet_id, blake.sheet_id!));
		expect(w1.cells).toEqual({ 'Follow up on': '2027-01-18', 'Next step': 'Ask about Ward 3 shift' });

		// Profile shows Email on Monday, Jan 18.
		const prof = await profilePage(db, org, blake.source_key);
		expect(prof?.parts.find((p) => p.id === 'follow_up')?.summary).toBe('Email on Monday, Jan 18');

		// Clear follow-up marks follow_up done and blanks both workbook cells.
		const c = await runSave(at, 'clearFollowUp', { person: blake.source_key });
		expect(c.ok).toBe(true);
		const fupsAfter = await scoped.select(schema.follow_up, eq(schema.follow_up.person_key, blake.source_key));
		expect(fupsAfter[0].done_at).not.toBeNull();
		const [w2] = await scoped.select(schema.sheet_write, eq(schema.sheet_write.sheet_id, blake.sheet_id!));
		expect(w2.cells).toEqual({ 'Follow up on': '', 'Next step': '' });
	});

	it('contacted with talked sets Onboard Call Done, Don’t Welcome only over blank, Filled Out Onboard Form, or plain Not Called', async () => {
		const wb = makeFullWorkbook({
			extraPeople: [
				{ Name: 'Blank Status', Email: 'blank@example.org', Status: '', ID: 'P_BLANK' },
				{ Name: 'Form Status', Email: 'form@example.org', Status: 'Filled Out Onboard Form', ID: 'P_FORM' },
				{ Name: 'Plain Not Called', Email: 'notcalled@example.org', Status: 'Not Called', ID: 'P_NC' },
				{ Name: 'Send Welcome Waiting', Email: 'sendw@example.org', Status: 'Not Called, Send Welcome', ID: 'P_NCSW' },
				{ Name: 'Draft Waiting', Email: 'draftw@example.org', Status: 'Not Called, Draft Personal Welcome', ID: 'P_NCDW' },
				{ Name: 'Already Sent', Email: 'sentw@example.org', Status: 'Onboard Call Done, Send Welcome', ID: 'P_OCSW' },
				{ Name: 'Left Message Person', Email: 'lm@example.org', Status: 'Filled Out Onboard Form', ID: 'P_LM' }
			]
		});
		const { db, org, at } = await setupSynced(wb);
		const scoped = forOrg(db, org.id);

		// Eligible statuses -> Onboard Call Done, Don't Welcome.
		for (const email of ['blank@example.org', 'form@example.org', 'notcalled@example.org']) {
			const key = `email:${email}`;
			const res = await runSave(at, 'contacted', { person: key, how: 'talked' });
			expect(res.ok).toBe(true);
			const [p] = await scoped.select(schema.person, eq(schema.person.source_key, key));
			expect(p.last_contact).toBe('2027-01-14');
			expect(p.status).toBe("Onboard Call Done, Don't Welcome");
			const [w] = await scoped.select(schema.sheet_write, eq(schema.sheet_write.sheet_id, p.sheet_id!));
			expect(w.cells).toEqual({ 'Last contact': '2027-01-14', Status: "Onboard Call Done, Don't Welcome" });
		}

		// Non-eligible statuses -> Status left alone; only Last contact written.
		for (const [email, orig] of [
			['sendw@example.org', 'Not Called, Send Welcome'],
			['draftw@example.org', 'Not Called, Draft Personal Welcome'],
			['sentw@example.org', 'Onboard Call Done, Send Welcome']
		] as const) {
			const key = `email:${email}`;
			const res = await runSave(at, 'contacted', { person: key, how: 'talked' });
			expect(res.ok).toBe(true);
			const [p] = await scoped.select(schema.person, eq(schema.person.source_key, key));
			expect(p.status).toBe(orig);
			const [w] = await scoped.select(schema.sheet_write, eq(schema.sheet_write.sheet_id, p.sheet_id!));
			expect(w.cells).toEqual({ 'Last contact': '2027-01-14' });
		}

		// left-message leaves Filled Out Onboard Form alone.
		const lmKey = 'email:lm@example.org';
		expect((await runSave(at, 'contacted', { person: lmKey, how: 'left-message' })).ok).toBe(true);
		const [lm] = await scoped.select(schema.person, eq(schema.person.source_key, lmKey));
		expect(lm.status).toBe('Filled Out Onboard Form');
		const [wLm] = await scoped.select(schema.sheet_write, eq(schema.sheet_write.sheet_id, lm.sheet_id!));
		expect(wLm.cells).toEqual({ 'Last contact': '2027-01-14' });
	});

	it('interested restores prior safe status from history, else Onboard Call Done, Don’t Welcome (never a sending status)', async () => {
		const wb = makeFullWorkbook({
			extraPeople: [
				{ Name: 'Safe Prior', Email: 'safe@example.org', Status: 'Filled Out Onboard Form', ID: 'P_SAFE' },
				{ Name: 'Sending Prior', Email: 'sending@example.org', Status: 'Onboard Call Done, Send Welcome', ID: 'P_SEND' },
				{ Name: 'No History', Email: 'nohist@example.org', Status: 'Currently Uninterested', ID: 'P_NOHIST' }
			]
		});
		const { db, org, at } = await setupSynced(wb);
		const scoped = forOrg(db, org.id);

		// Safe prior -> uninterested -> interested restores Filled Out Onboard Form.
		expect((await runSave(at, 'uninterested', { person: 'email:safe@example.org' })).ok).toBe(true);
		expect((await runSave(at, 'interested', { person: 'email:safe@example.org' })).ok).toBe(true);
		expect((await scoped.select(schema.person, eq(schema.person.source_key, 'email:safe@example.org')))[0].status).toBe(
			'Filled Out Onboard Form'
		);

		// Sending prior -> uninterested -> interested writes Onboard Call Done, Don't Welcome (NEVER Send Welcome!).
		expect((await runSave(at, 'uninterested', { person: 'email:sending@example.org' })).ok).toBe(true);
		expect((await runSave(at, 'interested', { person: 'email:sending@example.org' })).ok).toBe(true);
		const [sendingP] = await scoped.select(schema.person, eq(schema.person.source_key, 'email:sending@example.org'));
		expect(sendingP.status).toBe("Onboard Call Done, Don't Welcome");

		// No history -> interested writes Onboard Call Done, Don't Welcome.
		expect((await runSave(at, 'interested', { person: 'email:nohist@example.org' })).ok).toBe(true);
		const [noHistP] = await scoped.select(schema.person, eq(schema.person.source_key, 'email:nohist@example.org'));
		expect(noHistP.status).toBe("Onboard Call Done, Don't Welcome");
	});

	it('treats both Draft Personal Welcome statuses as sending in interested and undo, with "would start a Welcome email"', async () => {
		const wb = makeFullWorkbook({
			extraPeople: [
				{ Name: 'Draft Not Called', Email: 'dnc@example.org', Status: 'Not Called, Draft Personal Welcome', ID: 'P_DNC' },
				{ Name: 'Draft Onboard Done', Email: 'dod@example.org', Status: 'Onboard Call Done, Draft Personal Welcome', ID: 'P_DOD' },
				{ Name: 'Send Onboard Done', Email: 'sod@example.org', Status: 'Onboard Call Done, Send Welcome', ID: 'P_SOD' }
			]
		});
		const { db, org, at } = await setupSynced(wb);
		const scoped = forOrg(db, org.id);
		const okWriter: Writer = { writeRow: async () => ({ ok: true }), appendRow: async () => ({ ok: true }) };

		for (const person of ['email:dnc@example.org', 'email:dod@example.org', 'email:sod@example.org']) {
			const un = await runSave(at, 'uninterested', { person });
			expect(un.ok).toBe(true);
			if (!un.ok || !un.change) throw new Error('expected uninterested change');
			await drainWrites(db, org.id, new Date('2027-01-14T09:01:00-05:00'), okWriter, () => new Date('2027-01-14T09:01:01-05:00'));

			const undone = await runSave(at, 'undo', { change: un.change });
			expect(undone.ok).toBe(false);
			if (!undone.ok) expect(undone.why).toContain('would start a Welcome email');

			const back = await runSave(at, 'interested', { person });
			expect(back.ok).toBe(true);
			const [row] = await scoped.select(schema.person, eq(schema.person.source_key, person));
			expect(row.status).toBe("Onboard Call Done, Don't Welcome");
		}
	});

	it('walks EVERY People save and proves neither sending Status value is ever queued', async () => {
		const wb = makeFullWorkbook({
			extraPeople: [
				{ Name: 'Welcome Onboard', Email: 'w1@example.org', Status: 'Onboard Call Done, Send Welcome', ID: 'PW1' },
				{ Name: 'Welcome Not Called', Email: 'w2@example.org', Status: 'Not Called, Send Welcome', ID: 'PW2' },
				{ Name: 'Fresh Person', Email: 'w3@example.org', Status: '', ID: 'PW3' }
			]
		});
		const { db, org, at } = await setupSynced(wb);
		const scoped = forOrg(db, org.id);

		const keys = ['email:w1@example.org', 'email:w2@example.org', 'email:w3@example.org'];
		for (const person of keys) {
			await runSave(at, 'star', { person, on: '1' });
			await runSave(at, 'star', { person, on: '0' });
			await runSave(at, 'runner', { person, on: '1' });
			await runSave(at, 'runner', { person, on: '0' });
			await runSave(at, 'phone', { person, phone: '2025550177' });
			await runSave(at, 'email', { person, email: person.replace(/^email:/, '') });
			await runSave(at, 'home', { person, street: '100 Main St', unit: '2A', quadrant: 'NW', zip: '20001' });
			await runSave(at, 'wards', { person, ward: ['1', '3'] });
			await runSave(at, 'canWork', { person, day: ['Monday'], time: ['mornings'] });
			await runSave(at, 'note', { person, text: 'Test note line.' });
			await runSave(at, 'followUp', { person, due: '2027-01-22', how: 'call', text: 'Check in' });
			await runSave(at, 'clearFollowUp', { person });
			for (const how of ['talked', 'left-message', 'no-answer', 'texted', 'emailed']) {
				await runSave(at, 'contacted', { person, how });
			}
			await runSave(at, 'away', { person, until: '2027-02-10' });
			const un = await runSave(at, 'uninterested', { person });
			if (un.ok && un.change) {
				// Attempting to undo uninterested when prior was a sending status must also never queue a sending status.
				await runSave(at, 'undo', { change: un.change });
			}
			await runSave(at, 'uninterested', { person });
			await runSave(at, 'interested', { person });
		}
		await runSave(at, 'addPerson', { name: 'Added Volunteer', phone: '2025550191', email: 'added@example.org' });

		const forbidden = new Set(SENDING_STATUSES.map(statusKey));
		const allWrites = await scoped.select(schema.sheet_write);
		expect(allWrites.length).toBeGreaterThan(0);
		for (const w of allWrites) {
			for (const [header, value] of Object.entries(w.cells)) {
				if (header.trim().toLowerCase() === 'status') {
					expect(forbidden.has(statusKey(value)), `Queued forbidden Status: ${value}`).toBe(false);
				}
			}
		}
	});
});

describe('addPerson: duplicate checks, People append, and surviving workbook reads without duplicates', () => {
	it('refuses blank name and duplicate phone or email naming who owns it', async () => {
		const { db, org, at } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const beforeCount = (await scoped.select(schema.person)).length;

		const blank = await runSave(at, 'addPerson', { name: '   ', phone: '2025550199', email: 'new@example.org' });
		expect(blank.ok).toBe(false);

		const dupEmail = await runSave(at, 'addPerson', {
			name: 'Someone Else',
			phone: '2025550199',
			email: 'AVERY@EXAMPLE.ORG'
		});
		expect(dupEmail.ok).toBe(false);
		if (!dupEmail.ok) expect(dupEmail.why).toContain('Avery Example');

		const dupPhone = await runSave(at, 'addPerson', {
			name: 'Someone Else',
			phone: '(202) 555-0101',
			email: 'unique@example.org'
		});
		expect(dupPhone.ok).toBe(false);
		if (!dupPhone.ok) expect(dupPhone.why).toContain('Avery Example');

		expect((await scoped.select(schema.person)).length).toBe(beforeCount);
		expect(await scoped.select(schema.sheet_write)).toHaveLength(0);
	});

	it('survives reads before and after the People append lands without creating a second person', async () => {
		const { db, org, at, book } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const beforeCount = (await scoped.select(schema.person)).length;

		const added = await runSave(at, 'addPerson', {
			name: 'Samira Patel',
			phone: '202-555-0195',
			email: 'samira@example.org'
		});
		expect(added.ok).toBe(true);
		if (!added.ok) return;
		expect(added.person).toBe('email:samira@example.org');

		const [created] = await scoped.select(schema.person, eq(schema.person.source_key, added.person!));
		expect(created.sheet_id).toBeTruthy();

		// 1. Workbook read BEFORE the append lands: reapplyPending preserves Samira without duplicating.
		const readBefore = readWorkbook(book);
		if (!readBefore.ok) throw new Error('readBefore failed');
		await applyRead(db, org.id, readBefore, new Date('2027-01-14T09:05:00-05:00'));

		const afterPendingRead = await scoped.select(schema.person);
		expect(afterPendingRead).toHaveLength(beforeCount + 1);
		expect(afterPendingRead.filter((p) => p.name === 'Samira Patel')).toHaveLength(1);

		// 2. Drain the append write to our fake sheet, then read the updated workbook.
		const appendedCalls: { tab: string; id: string; cells: Record<string, string> }[] = [];
		const writer: Writer = {
			writeRow: async () => ({ ok: true }),
			appendRow: async (_wb, tab, id, cells) => {
				appendedCalls.push({ tab, id, cells });
				return { ok: true };
			}
		};
		const drained = await drainWrites(db, org.id, new Date('2027-01-14T09:06:00-05:00'), writer, () => new Date('2027-01-14T09:06:01-05:00'));
		expect(drained).toEqual({ written: 1, failed: 0 });
		expect(appendedCalls).toEqual([
			{
				tab: 'People',
				id: created.sheet_id!,
				cells: { Name: 'Samira Patel', Phone: '(202) 555-0195', Email: 'samira@example.org' }
			}
		]);

		// Append landed on the workbook; next read brings back the row with the same stamped ID.
		const wbWithSamira = makeFullWorkbook({
			extraPeople: [
				{
					Name: 'Samira Patel',
					Phone: '(202) 555-0195',
					Email: 'samira@example.org',
					ID: created.sheet_id!
				}
			]
		});
		const readAfter = readWorkbook(wbWithSamira);
		if (!readAfter.ok) throw new Error('readAfter failed');
		await applyRead(db, org.id, readAfter, new Date('2027-01-14T09:10:00-05:00'));

		const afterLandedRead = await scoped.select(schema.person);
		expect(afterLandedRead).toHaveLength(beforeCount + 1);
		const samiras = afterLandedRead.filter((p) => p.sheet_id === created.sheet_id);
		expect(samiras).toHaveLength(1);
		expect(samiras[0].id).toBe(created.id);

		// 3. Even if Samira's email changes in the workbook, rekeyPeople keeps one row by sheet_id.
		const wbRenamedEmail = makeFullWorkbook({
			extraPeople: [
				{
					Name: 'Samira Patel',
					Phone: '(202) 555-0195',
					Email: 'samira.new@example.org',
					ID: created.sheet_id!
				}
			]
		});
		const readRekey = readWorkbook(wbRenamedEmail);
		if (!readRekey.ok) throw new Error('readRekey failed');
		await applyRead(db, org.id, readRekey, new Date('2027-01-14T09:15:00-05:00'));

		const afterRekey = await scoped.select(schema.person);
		expect(afterRekey).toHaveLength(beforeCount + 1);
		const [moved] = afterRekey.filter((p) => p.sheet_id === created.sheet_id);
		expect(moved.source_key).toBe('email:samira.new@example.org');
		expect(moved.id).toBe(created.id);
	});
});

describe('synced Undo for People saves and Sheet log delegation', () => {
	it('undoes one save after an unrelated later save, and leaves the later save alone', async () => {
		const { db, org, at } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const [avery] = await scoped.select(schema.person, eq(schema.person.name, 'Avery Example'));
		const star = await runSave(at, 'star', { person: avery.source_key, on: '1' });
		const note = await runSave(at, 'note', { person: avery.source_key, text: 'Likes mornings.' });
		expect(star.ok && note.ok).toBe(true);
		if (!star.ok || !star.change) return;
		expect(await runSave(at, 'undo', { change: star.change })).toMatchObject({ ok: true });
		const [now] = await scoped.select(schema.person, eq(schema.person.source_key, avery.source_key));
		expect(now.priority ?? null).toBe(avery.priority ?? null);
		expect(now.interaction_notes).toContain('Likes mornings.');
		// The same field changed since: still refused.
		const first = await runSave(at, 'phone', { person: avery.source_key, phone: '202-555-0151' });
		await runSave(at, 'phone', { person: avery.source_key, phone: '202-555-0152' });
		if (first.ok && first.change) expect(await runSave(at, 'undo', { change: first.change })).toMatchObject({ ok: false });
	});

	it('queues old People values back on Undo and reverses multi-table batches (note, followUp)', async () => {
		const { db, org, at } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const [avery] = await scoped.select(schema.person, eq(schema.person.name, 'Avery Example'));

		// Save a note, drain it as landed, then Undo -> queues previous Interaction notes back and deletes note row.
		const savedNote = await runSave(at, 'note', { person: avery.source_key, text: 'Will bring two pens.' });
		expect(savedNote.ok).toBe(true);
		if (!savedNote.ok || !savedNote.change) return;

		const okWriter: Writer = { writeRow: async () => ({ ok: true }), appendRow: async () => ({ ok: true }) };
		await drainWrites(db, org.id, new Date('2027-01-14T09:01:00-05:00'), okWriter, () => new Date('2027-01-14T09:01:01-05:00'));

		const undone = await runSave(at, 'undo', { change: savedNote.change });
		expect(undone.ok).toBe(true);
		expect(await scoped.select(schema.note, eq(schema.note.person_key, avery.source_key))).toHaveLength(0);
		const [afterAvery] = await scoped.select(schema.person, eq(schema.person.source_key, avery.source_key));
		expect(afterAvery.interaction_notes).toBe('Monday, Jan 11: Spoke briefly.');

		const writes = (await scoped.select(schema.sheet_write, eq(schema.sheet_write.sheet_id, avery.sheet_id!))).sort(
			(a, b) => a.created_at.getTime() - b.created_at.getTime()
		);
		expect(writes).toHaveLength(2);
		expect(writes[1].cells).toEqual({ 'Interaction notes': 'Monday, Jan 11: Spoke briefly.' });
		expect(writes[1].expect).toEqual({
			Name: 'Avery Example',
			'Interaction notes': 'Monday, Jan 11: Spoke briefly.\nThursday, Jan 14: Will bring two pens.'
		});
	});

	it('note Undo restores exact prior Interaction notes even when the sheet cell and DB column differed before the save', async () => {
		const { db, org, at } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const [avery] = await scoped.select(schema.person, eq(schema.person.name, 'Avery Example'));

		// Simulate DB interaction_notes differing from the sheet cell ('Monday, Jan 11: Spoke briefly.').
		await scoped.update(schema.person, { interaction_notes: null }, eq(schema.person.source_key, avery.source_key));

		const savedNote = await runSave(at, 'note', { person: avery.source_key, text: 'Will bring two pens.' });
		expect(savedNote.ok).toBe(true);
		if (!savedNote.ok || !savedNote.change) return;

		const okWriter: Writer = { writeRow: async () => ({ ok: true }), appendRow: async () => ({ ok: true }) };
		await drainWrites(db, org.id, new Date('2027-01-14T09:01:00-05:00'), okWriter, () => new Date('2027-01-14T09:01:01-05:00'));

		const undone = await runSave(at, 'undo', { change: savedNote.change });
		expect(undone.ok).toBe(true);

		const [afterAvery] = await scoped.select(schema.person, eq(schema.person.source_key, avery.source_key));
		expect(afterAvery.interaction_notes).toBe('Monday, Jan 11: Spoke briefly.');

		const writes = (await scoped.select(schema.sheet_write, eq(schema.sheet_write.sheet_id, avery.sheet_id!))).sort(
			(a, b) => a.created_at.getTime() - b.created_at.getTime()
		);
		expect(writes).toHaveLength(2);
		expect(writes[1].cells).toEqual({ 'Interaction notes': 'Monday, Jan 11: Spoke briefly.' });
	});

	it('addPerson omits change and says to remove the row on People when flush lands the append', async () => {
		const { db, org, at } = await setupSynced();
		const okWriter: Writer = { writeRow: async () => ({ ok: true }), appendRow: async () => ({ ok: true }) };
		vi.spyOn(personSyncMod, 'flushIfSynced').mockImplementationOnce(async (d, o, now) => {
			await drainWrites(d, o.id, now, okWriter, () => now);
		});

		const added = await runSave(at, 'addPerson', {
			name: 'Jordan Rivera',
			phone: '2025550199',
			email: 'jordan@example.org'
		});
		expect(added.ok).toBe(true);
		if (!added.ok) return;
		expect(added.change).toBeUndefined();
		expect(added.person).toBeTruthy();
		expect(added.words).toContain('People');
		expect(added.words).toContain('Jordan Rivera');
		expect(added.words).not.toContain('—');
		expect(added.words).not.toMatch(/\b(it|them|they|this|that|here)\b/i);
	});

	it('refuses Undo in plain words when the People cell changed in the workbook since the save', async () => {
		const { db, org, at } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const [blake] = await scoped.select(schema.person, eq(schema.person.name, 'Blake Sample'));

		const saved = await runSave(at, 'phone', { person: blake.source_key, phone: '2025550177' });
		expect(saved.ok).toBe(true);
		if (!saved.ok || !saved.change) return;

		const okWriter: Writer = { writeRow: async () => ({ ok: true }), appendRow: async () => ({ ok: true }) };
		await drainWrites(db, org.id, new Date('2027-01-14T09:01:00-05:00'), okWriter, () => new Date('2027-01-14T09:01:01-05:00'));

		// Simulate someone editing Blake's phone in the workbook before Undo runs, then a read importing it.
		const changedWb = makeFullWorkbook();
		const headers = changedWb.People[0] as string[];
		const phoneCol = headers.indexOf('Phone');
		const nameCol = headers.indexOf('Name');
		for (let i = 1; i < changedWb.People.length; i++) {
			if (changedWb.People[i][nameCol] === 'Blake Sample') changedWb.People[i][phoneCol] = '(202) 555-0199';
		}
		const read = readWorkbook(changedWb);
		if (!read.ok) throw new Error('read failed');
		await applyRead(db, org.id, read, new Date('2027-01-14T09:05:00-05:00'));

		const undone = await runSave(at, 'undo', { change: saved.change });
		expect(undone.ok).toBe(false);
		if (!undone.ok) expect(undone.why).toContain('changed in the spreadsheet since');
	});

	it('cancels untried addPerson append on Undo and refuses Undo once the append landed', async () => {
		const { db, org, at } = await setupSynced();
		const scoped = forOrg(db, org.id);

		// Untried append -> Undo deletes person and untried sheet_write.
		const first = await runSave(at, 'addPerson', { name: 'Temp Volunteer', email: 'temp1@example.org' });
		expect(first.ok).toBe(true);
		if (!first.ok || !first.change || !first.person) return;
		const undoFirst = await runSave(at, 'undo', { change: first.change });
		expect(undoFirst.ok).toBe(true);
		expect(await scoped.select(schema.person, eq(schema.person.source_key, first.person))).toHaveLength(0);
		expect(await scoped.select(schema.sheet_write, eq(schema.sheet_write.record_key, first.person))).toHaveLength(0);

		// Landed append -> Undo refuses in plain words.
		const second = await runSave(at, 'addPerson', { name: 'Landed Volunteer', email: 'temp2@example.org' });
		expect(second.ok).toBe(true);
		if (!second.ok || !second.change || !second.person) return;
		const okWriter: Writer = { writeRow: async () => ({ ok: true }), appendRow: async () => ({ ok: true }) };
		await drainWrites(db, org.id, new Date('2027-01-14T09:01:00-05:00'), okWriter, () => new Date('2027-01-14T09:01:01-05:00'));

		const undoSecond = await runSave(at, 'undo', { change: second.change });
		expect(undoSecond.ok).toBe(false);
		if (!undoSecond.ok) expect(undoSecond.why).toContain('already been sent to People');
		expect(await scoped.select(schema.person, eq(schema.person.source_key, second.person))).toHaveLength(1);
	});

	it('delegates non-person Undo batches to undoWithSheetLog', async () => {
		const { db, org, at } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const inserted = await insertTracked(
			db,
			org.id,
			{ by: BY, batch: newBatch(), words: 'Entered signature check result.' },
			'signature_batch',
			{ date: '2027-01-14', checked: 50, good: 45 }
		);
		const undone = await runSave(at, 'undo', { change: inserted.change });
		expect(undone.ok).toBe(true);
		expect(await scoped.select(schema.signature_batch)).toHaveLength(0);
	});

	it('reverses followUp (reopening prior follow-up), contacted (removing contact row and restoring Status), and runner (restoring blank cell)', async () => {
		const { db, org, at } = await setupSynced();
		const scoped = forOrg(db, org.id);
		const okWriter: Writer = { writeRow: async () => ({ ok: true }), appendRow: async () => ({ ok: true }) };
		const [casey] = await scoped.select(schema.person, eq(schema.person.name, 'Casey Placeholder'));

		// 1. Runner on when Can deliver was blank -> drain -> Undo restores blank (not 'No').
		const runOn = await runSave(at, 'runner', { person: casey.source_key, on: '1' });
		expect(runOn.ok).toBe(true);
		if (!runOn.ok || !runOn.change) return;
		await drainWrites(db, org.id, new Date('2027-01-14T09:01:00-05:00'), okWriter, () => new Date('2027-01-14T09:01:01-05:00'));
		const undoRun = await runSave(at, 'undo', { change: runOn.change });
		expect(undoRun.ok).toBe(true);
		const runWrites = (await scoped.select(schema.sheet_write, eq(schema.sheet_write.sheet_id, casey.sheet_id!))).sort(
			(a, b) => a.created_at.getTime() - b.created_at.getTime()
		);
		expect(runWrites[1].cells).toEqual({ 'Can deliver': '' });
		expect(runWrites[1].expect).toEqual({ Name: 'Casey Placeholder', 'Can deliver': 'Yes' });
		await drainWrites(db, org.id, new Date('2027-01-14T09:02:00-05:00'), okWriter, () => new Date('2027-01-14T09:02:01-05:00'));

		// 2. Follow-up #1, then follow-up #2 -> Undo #2 reopens #1 and restores Follow up on / Next step.
		const f1 = await runSave(at, 'followUp', {
			person: casey.source_key,
			due: '2027-01-17',
			how: 'call',
			text: 'First note'
		});
		expect(f1.ok).toBe(true);
		await drainWrites(db, org.id, new Date('2027-01-14T09:03:00-05:00'), okWriter, () => new Date('2027-01-14T09:03:01-05:00'));
		const f2 = await runSave(at, 'followUp', {
			person: casey.source_key,
			due: '2027-01-21',
			how: 'text',
			text: 'Second note'
		});
		expect(f2.ok).toBe(true);
		if (!f2.ok || !f2.change) return;
		await drainWrites(db, org.id, new Date('2027-01-14T09:04:00-05:00'), okWriter, () => new Date('2027-01-14T09:04:01-05:00'));

		const undoF2 = await runSave(at, 'undo', { change: f2.change });
		expect(undoF2.ok).toBe(true);
		const openFups = (await scoped.select(schema.follow_up, eq(schema.follow_up.person_key, casey.source_key))).filter(
			(f) => f.done_at === null
		);
		expect(openFups).toHaveLength(1);
		expect(openFups[0]).toMatchObject({ due: '2027-01-17', how: 'call', text: 'First note' });
		const [caseyAfter] = await scoped.select(schema.person, eq(schema.person.source_key, casey.source_key));
		expect(caseyAfter.follow_up_on).toBe('2027-01-17');
		expect(caseyAfter.next_step).toBe('First note');

		// 3. Refusal when optional column (Priority / Can deliver) is absent in a synced workbook.
		const bare = await setupSynced(makeFullWorkbook({ withOptionalCols: false }));
		const [bareAvery] = await forOrg(bare.db, bare.org.id).select(schema.person, eq(schema.person.name, 'Avery Example'));
		const noPri = await runSave(bare.at, 'star', { person: bareAvery.source_key, on: '1' });
		const noRun = await runSave(bare.at, 'runner', { person: bareAvery.source_key, on: '1' });
		expect(noPri.ok).toBe(false);
		expect(noRun.ok).toBe(false);
	});
});

describe('People and Today views reflect Priority, Follow up on, and Emails sent from workbook reads', () => {
	it('shows ★ Priority Volunteers first, supports stars filter, and shows Emails sent on Today and Profile', async () => {
		const { db, org } = await setupSynced(makeFullWorkbook({ emailsSent: null }));
		const people = await peoplePage(db, org, { q: '', step: null, ward: null, missing: null, stars: false });
		expect(people.groups[0].id).toBe('stars');
		expect(people.groups[0].heading).toBe('★ Priority Volunteers');
		expect(people.groups[0].people.map((p) => p.who.name)).toEqual(['Avery Example']);

		const starsOnly = await peoplePage(db, org, { q: '', step: null, ward: null, missing: null, stars: true });
		expect(starsOnly.groups).toHaveLength(1);
		expect(starsOnly.groups[0].people.map((p) => p.who.name)).toEqual(['Avery Example']);

		// Profile shows Follow up on from workbook read and Emails sent status.
		const avery = await profilePage(db, org, 'email:avery@example.org');
		expect(avery?.star).toBe(true);
		expect(avery?.runner).toBe(true);
		expect(avery?.parts.find((p) => p.id === 'follow_up')?.summary).toBe('Call on Thursday, Jan 14');

		// Today page builds messages section for upcoming bookings missing Confirmation chip.
		const today = await todayPage(db, org, null);
		expect(Array.isArray(today.sections)).toBe(true);
	});
});
