import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { runRead } from '../../src/lib/server/mirror/run';
import { rowsToFix } from '../../src/lib/server/mirror/screens';
import { drainWrites, queueWrite, type Writer } from '../../src/lib/server/sync/outbox';
import { readErrorWords } from '../../src/lib/words';
import { withoutColumns, makeWorkbook, PEOPLE_HEADERS } from '../fixtures/workbook';
import { makeOrg, testDb } from '../helpers/db';
import { cellValues, failingGoogle, fakeGoogle, SHEET_ID, token } from './google';

const NOW = new Date('2025-12-07T12:00:00Z');
const LATER = new Date('2025-12-07T12:05:00Z');
const AFTER = new Date('2025-12-07T12:10:00Z');
const options = { token };

afterEach(() => vi.restoreAllMocks());

type FakePerson = { id: string; name: string; email: string; phone: string; link?: string; status?: string };

/** Twenty made-up volunteers with stable hidden IDs, emails, phones, links, and statuses. */
function twentyPeople(count = 20, opts: { phoneOnly?: boolean } = {}): FakePerson[] {
	const firsts = ['Avery', 'Blake', 'Casey', 'Devon', 'Ellis', 'Finley', 'Gale', 'Harper', 'Indigo', 'Jordan', 'Kai', 'Logan', 'Morgan', 'Noel', 'Oakley', 'Parker', 'Quinn', 'Rowan', 'Sage', 'Taylor'];
	const lasts = ['Alvarez', 'Brooks', 'Chen', 'Diaz', 'Evans', 'Flores', 'Grant', 'Hayes', 'Ibarra', 'Jones', 'Kim', 'Lopez', 'Mills', 'Nguyen', 'Ortiz', 'Park', 'Quinn', 'Rivera', 'Singh', 'Torres'];
	const statuses = ['New', 'Left message', 'Onboarding call done', 'Active', 'Paused'];
	return Array.from({ length: count }, (_, i) => {
		const n = i + 1;
		const suffix = n > 20 ? ` ${n}` : '';
		return {
			id: `p-${String(n).padStart(3, '0')}`,
			name: `${firsts[i % firsts.length]} ${lasts[i % lasts.length]}${suffix}`,
			email: opts.phoneOnly ? '' : `person${n}@example.org`,
			phone: `202-555-${String(1000 + n)}`,
			link: `https://example.com/v/made-up-${String(n).padStart(3, '0')}`,
			status: statuses[i % statuses.length]
		};
	});
}

function workbookWithPeople(people: FakePerson[], opts: { withoutLink?: boolean } = {}) {
	const wb = makeWorkbook();
	const headers = [...PEOPLE_HEADERS, ...(opts.withoutLink ? [] : ['Web app link']), 'ID'];
	const rows = people.map((p) =>
		headers.map((h) => {
			if (h === 'Name') return p.name;
			if (h === 'Email') return p.email;
			if (h === 'Phone') return p.phone;
			if (h === 'Web app link') return p.link ?? '';
			if (h === 'Status') return p.status ?? 'Active';
			if (h === 'ID') return p.id;
			return null;
		})
	);
	// Clear dependent tabs' volunteer names that referenced default fixture names so reads stay clean.
	return {
		...wb,
		People: [headers, ...rows],
		Shifts: [wb['Shifts'][0]],
		Availability: [wb['Availability'][0]],
		'Sheet log': [wb['Sheet log'][0]]
	};
}

async function linkedOrg(mode: 'mirror' | 'synced' = 'synced') {
	const db = await testDb();
	const orgId = await makeOrg(db, 'Sort Guard Group');
	await db.update(schema.org).set({ workbook_id: SHEET_ID, mode }).where(eq(schema.org.id, orgId));
	return { db, orgId };
}

const getOrg = async (db: Awaited<ReturnType<typeof testDb>>, id: string) =>
	(await db.select().from(schema.org).where(eq(schema.org.id, id)))[0];

describe('People one-column sort guard (app)', () => {
	test('5 of 20 names rotated with IDs and emails in place: read fails with people-sorted, nothing stored, writes held, no cell values logged, and undo recovers', async () => {
		const { db, orgId } = await linkedOrg('synced');
		const lines: string[] = [];
		for (const method of ['log', 'info', 'warn', 'error'] as const) {
			vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
				lines.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
			});
		}

		const original = twentyPeople(20);
		const wb1 = workbookWithPeople(original);
		expect(await runRead(db, orgId, NOW, fakeGoogle(wb1), options)).toEqual({ ok: true });

		const scoped = forOrg(db, orgId);
		const beforePeople = await scoped.select(schema.person);
		const beforeImportRows = await scoped.select(schema.import_row);
		expect(beforePeople).toHaveLength(20);

		// Queue an outbox write to verify writes are held while people-sorted is active.
		await queueWrite(db, orgId, {
			tab: 'People',
			sheetId: 'p-001',
			kind: 'update',
			recordKey: 'email:person1@example.org',
			cells: { 'Usual days': 'Mon, Tue' }
		});

		// Sort the first 4 names descending while IDs, emails, and phones stay on their original rows.
		const sorted = original.map((p, i) => (i < 4 ? { ...p, name: original[3 - i].name } : p));
		const wbSorted = workbookWithPeople(sorted);
		const failed = await runRead(db, orgId, LATER, fakeGoogle(wbSorted), options);

		expect(failed.ok).toBe(false);
		expect(failed.kind).toBe('people-sorted');

		const group = await getOrg(db, orgId);
		expect(group.last_matched_at).toEqual(NOW);
		expect(group.last_read_error).toMatch(/^people-sorted/);

		// Mirror stays on the last good read.
		expect(await scoped.select(schema.person)).toEqual(beforePeople);
		expect(await scoped.select(schema.import_row)).toEqual(beforeImportRows);

		// Failed import_run is recorded alongside the prior good run.
		const runs = await scoped.select(schema.import_run);
		expect(runs.map((r) => [r.ok, r.error_kind]).sort()).toEqual(
			[
				[false, 'people-sorted'],
				[true, null]
			].sort()
		);

		// Outbox writes are held (writer is never called, write stays pending).
		const writeSpy = vi.fn(async () => ({ ok: true as const }));
		const writer: Writer = { writeRow: writeSpy, appendRow: vi.fn(async () => ({ ok: true as const })) };
		expect(await drainWrites(db, orgId, LATER, writer)).toEqual({ written: 0, failed: 0 });
		expect(writeSpy).not.toHaveBeenCalled();

		// Logs carry error kind and counts only, never a name, email, or cell value.
		expect(lines.some((l) => l.includes('people-sorted') && l.includes('4') && l.includes('20'))).toBe(true);
		for (const secret of cellValues(wb1)) {
			for (const line of lines) expect(line).not.toContain(secret);
		}

		// Undoing the sort lets the next read succeed, clears the error, and lets writes drain.
		expect(await runRead(db, orgId, AFTER, fakeGoogle(wb1), options)).toEqual({ ok: true });
		const recovered = await getOrg(db, orgId);
		expect(recovered.last_read_error).toBeNull();
		expect(recovered.last_matched_at).toEqual(AFTER);
		expect(await drainWrites(db, orgId, AFTER, writer)).toEqual({ written: 1, failed: 0 });
		expect(writeSpy).toHaveBeenCalledTimes(1);
	});

	test('1 or 2 genuine renames still succeed', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});

		const original = twentyPeople(20);
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithPeople(original)), options)).toEqual({ ok: true });

		// 1 person renamed.
		const oneRenamed = original.map((p, i) => (i === 0 ? { ...p, name: 'Avery Alvarez-Smith' } : p));
		expect(await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(oneRenamed)), options)).toEqual({ ok: true });
		const afterOne = await forOrg(db, orgId).select(schema.person);
		expect(afterOne.find((p) => p.sheet_id === 'p-001')?.name).toBe('Avery Alvarez-Smith');

		// 2 people renamed in one read.
		const twoRenamed = oneRenamed.map((p, i) =>
			i === 1 ? { ...p, name: 'Blake Brooks-Lee' } : i === 2 ? { ...p, name: 'Casey Chen-Wu' } : p
		);
		expect(await runRead(db, orgId, AFTER, fakeGoogle(workbookWithPeople(twoRenamed)), options)).toEqual({ ok: true });
		expect((await getOrg(db, orgId)).last_read_error).toBeNull();
	});

	test('3 genuine renames (new values) do not hold', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});

		const original = twentyPeople(40);
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithPeople(original)), options)).toEqual({ ok: true });

		const threeRenamed = original.map((p, i) => (i < 3 ? { ...p, name: `${p.name} Jr` } : p));
		expect(await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(threeRenamed)), options)).toEqual({ ok: true });
		expect((await getOrg(db, orgId)).last_read_error).toBeNull();
	});

	test('a batch of Status pipeline updates does not hold', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});

		const original = twentyPeople(20);
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithPeople(original)), options)).toEqual({ ok: true });

		// 3 New -> Left message, 3 Left message -> Onboarding call done, in one read.
		const pipeline = original.map((p, i) =>
			i === 0 || i === 5 || i === 10
				? { ...p, status: 'Left message' }
				: i === 1 || i === 6 || i === 11
					? { ...p, status: 'Onboarding call done' }
					: p
		);
		expect(await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(pipeline)), options)).toEqual({ ok: true });
		expect((await getOrg(db, orgId)).last_read_error).toBeNull();
	});

	test('4-row sub-range sort in 500 rows holds (no minShare)', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const target = twentyPeople(500);
		const original = target.map((p, i) => (i < 4 ? { ...p, name: target[(i + 1) % 4].name } : p));
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithPeople(original)), options)).toEqual({ ok: true });

		const res = await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(target)), options);
		expect(res.ok).toBe(false);
		expect(res.kind).toBe('people-sorted');
	});

	test('2 swapped rows (under minRows) do not hold', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});

		const original = twentyPeople(20);
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithPeople(original)), options)).toEqual({ ok: true });

		const swapped2 = original.map((p, i) => (i < 2 ? { ...p, name: original[(i + 1) % 2].name } : p));
		expect(await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(swapped2)), options)).toEqual({ ok: true });
		expect((await getOrg(db, orgId)).last_read_error).toBeNull();
	});

	test.each([
		['Email alone', (p: FakePerson, i: number, all: FakePerson[]) => (i < 4 ? { ...p, email: all[3 - i].email } : p)],
		['Phone alone', (p: FakePerson, i: number, all: FakePerson[]) => (i < 4 ? { ...p, phone: all[3 - i].phone } : p)],
		['Web app link alone', (p: FakePerson, i: number, all: FakePerson[]) => (i < 4 ? { ...p, link: all[3 - i].link } : p)],
		['Status alone', (p: FakePerson, i: number) => (i < 5 ? { ...p, status: ['Paused', 'Onboarding call done', 'New', 'Left message', 'Active'][i] } : p)],
		[
			'3-column block without ID',
			(p: FakePerson, i: number, all: FakePerson[]) =>
				i < 4 ? { ...p, name: all[3 - i].name, email: all[3 - i].email, phone: all[3 - i].phone } : p
		]
	])('sorting %s triggers people-sorted', async (_label, mutate) => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const original = twentyPeople(20);
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithPeople(original)), options)).toEqual({ ok: true });

		const mutated = original.map((p, i) => mutate(p, i, original));
		const res = await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(mutated)), options);
		expect(res.ok).toBe(false);
		expect(res.kind).toBe('people-sorted');
	});

	test('sorting ID alone or a block including ID sorted by Name triggers people-sorted even with scrambled import_row order', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const base = twentyPeople(8).map((p, i) => ({
			...p,
			id: `p-${[4, 6, 1, 0, 3, 7, 2, 5][i]}x`,
			name: ['Morgan Lee', 'Devon Diaz', 'Avery Alvarez', 'Blake Brooks', 'Casey Chen', 'Finley Flores', 'Ellis Evans', 'Harper Hill'][i],
			email: ['z', 'm', 'a', 'b', 'y', 'c', 'x', 'd'].map((c) => `${c}@example.org`)[i],
			phone: `202-555-01${['99', '55', '11', '22', '88', '33', '77', '44'][i]}`,
			link: `https://example.com/v/${['z9', 'm5', 'a1', 'b2', 'y8', 'c3', 'x7', 'd4'][i]}`
		}));
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithPeople(base)), options)).toEqual({ ok: true });

		// Block sort including ID on rows 0..3 (Avery, Blake, Devon, Morgan — zero fixed points so all 4 move).
		const blockOrder = [2, 3, 1, 0]; // Avery, Blake, Devon, Morgan
		const blockSorted = base.map((p, i) =>
			i < 4
				? {
						...p,
						id: base[blockOrder[i]].id,
						name: base[blockOrder[i]].name,
						status: base[blockOrder[i]].status
					}
				: p
		);
		const blockRes = await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(blockSorted)), options);
		expect(blockRes.ok).toBe(false);
		expect(blockRes.kind).toBe('people-sorted');

		// ID alone sorted ascending on rows 0..3 while Name/Email/Phone/Link stay put.
		const idsSorted = ['p-0x', 'p-1x', 'p-4x', 'p-6x'];
		const idOnly = base.map((p, i) => (i < 4 ? { ...p, id: idsSorted[i] } : p));
		const idRes = await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(idOnly)), options);
		expect(idRes.ok).toBe(false);
		expect(idRes.kind).toBe('people-sorted');
	});

	test('skips missing optional Web app link column while guarding remaining columns', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const original = twentyPeople(20);
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithPeople(original, { withoutLink: true })), options)).toEqual({ ok: true });

		const emailSorted = original.map((p, i) => (i < 4 ? { ...p, email: original[3 - i].email } : p));
		const res = await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(emailSorted, { withoutLink: true })), options);
		expect(res.ok).toBe(false);
		expect(res.kind).toBe('people-sorted');
	});

	test('phone-only rows with 4 of 20 names sorted descending also trigger people-sorted', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const original = twentyPeople(20, { phoneOnly: true });
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithPeople(original)), options)).toEqual({ ok: true });

		const sorted = original.map((p, i) => (i < 4 ? { ...p, name: original[3 - i].name } : p));
		const res = await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(sorted)), options);
		expect(res.ok).toBe(false);
		expect(res.kind).toBe('people-sorted');
	});

	test('whole-row sort (ID, name, email, phone move together) succeeds and renames nobody', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});

		const original = twentyPeople(20);
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithPeople(original)), options)).toEqual({ ok: true });

		const wholeSorted = [...original].reverse();
		expect(await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(wholeSorted)), options)).toEqual({ ok: true });
		expect((await getOrg(db, orgId)).last_read_error).toBeNull();

		const stored = await forOrg(db, orgId).select(schema.person);
		for (const p of original) {
			expect(stored.find((row) => row.sheet_id === p.id)?.name).toBe(p.name);
		}
	});

	test('organizer-facing words for people-sorted match exact wording and carry no cell values', () => {
		const words = readErrorWords('people-sorted', '5 of 20');
		expect(words).toBe(
			'On People, this may be a one-column sort, or several values moved or pasted at once. If it was a sort, undo it with Edit then Undo, or open File, then Version history, and restore the version from before the sort. Sorting again does not fix it. Otherwise, ask Dom to release the hold. The app is holding its changes.'
		);
		expect(words).toContain('this may be a one-column sort, or several values moved or pasted at once');
		expect(words).toContain('If it was a sort, undo it');
		expect(words).toContain('Otherwise, ask Dom to release the hold');
		for (const p of twentyPeople(4)) {
			expect(words).not.toContain(p.name);
			expect(words).not.toContain(p.email);
			expect(words).not.toContain(p.phone);
		}
		expect(words).not.toMatch(/[—–]/);
	});

	test('missing People ID column records a no-id-column problem without stopping reads, and clears when restored', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});

		const original = twentyPeople(5);
		const withId = workbookWithPeople(original);
		const withoutId = withoutColumns(withId, 'People', ['ID']);

		expect(await runRead(db, orgId, NOW, fakeGoogle(withoutId), options)).toEqual({ ok: true });
		expect((await getOrg(db, orgId)).last_read_error).toBeNull();
		const problems = await forOrg(db, orgId).select(schema.problem);
		expect(problems.filter((p) => p.tab === 'People').map((p) => [p.tab, p.row_number, p.kind, p.column_name])).toEqual([
			['People', 1, 'no-id-column', 'ID']
		]);
		expect(problems.some((p) => p.tab === 'Shifts' && p.kind === 'no-id-column')).toBe(true);
		expect(await rowsToFix(db, orgId)).toBe(2);

		// Restoring the People ID column clears the People problem.
		expect(await runRead(db, orgId, LATER, fakeGoogle(withId), options)).toEqual({ ok: true });
		expect((await forOrg(db, orgId).select(schema.problem)).filter((p) => p.tab === 'People')).toEqual([]);
		expect(await rowsToFix(db, orgId)).toBe(1);
	});

	test('outbox stays held across intervening non-sort read errors and 7-day failed-run pruning until a successful read clears it', async () => {
		const { db, orgId } = await linkedOrg('synced');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const original = twentyPeople(20);
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithPeople(original)), options)).toEqual({ ok: true });

		await queueWrite(db, orgId, {
			tab: 'Shifts',
			sheetId: 'shift-1',
			kind: 'update',
			cells: { Status: 'Tentative' },
			recordKey: 'row:shift-1'
		});
		const written: string[] = [];
		const writer: Writer = {
			writeRow: async (_w, tab, row) => (written.push(`${tab}:${row}`), { ok: true }) as never,
			appendRow: async () => ({ ok: true }) as never
		};

		// One-column sort triggers people-sorted hold.
		const sorted = original.map((p, i) => (i < 4 ? { ...p, name: original[3 - i].name } : p));
		expect((await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(sorted)), options)).kind).toBe('people-sorted');
		expect(await drainWrites(db, orgId, LATER, writer)).toEqual({ written: 0, failed: 0 });
		expect(written).toEqual([]);

		// A later Google error overwrites org.last_read_error, but the outbox MUST still hold.
		const errRead = await runRead(db, orgId, AFTER, failingGoogle(500, 'upstream outage'), options);
		expect(errRead.ok).toBe(false);
		expect((await getOrg(db, orgId)).last_read_error).not.toBe('people-sorted');
		expect(await drainWrites(db, orgId, AFTER, writer)).toEqual({ written: 0, failed: 0 });
		expect(written).toEqual([]);

		// Even 8 days later when >7d failed runs are pruned, the people-sorted run is preserved and the hold stays active.
		const EIGHT_DAYS_LATER = new Date(AFTER.getTime() + 8 * 86_400_000);
		await runRead(db, orgId, EIGHT_DAYS_LATER, failingGoogle(500, 'still down'), options);
		expect(await drainWrites(db, orgId, EIGHT_DAYS_LATER, writer)).toEqual({ written: 0, failed: 0 });
		expect(written).toEqual([]);

		// Undoing the sort -> next successful read lifts the hold and lets the outbox drain.
		const NINE_DAYS_LATER = new Date(EIGHT_DAYS_LATER.getTime() + 60_000);
		expect(await runRead(db, orgId, NINE_DAYS_LATER, fakeGoogle(workbookWithPeople(original)), options)).toEqual({ ok: true });
		expect(await drainWrites(db, orgId, NINE_DAYS_LATER, writer)).toEqual({ written: 1, failed: 0 });
		expect(written).toHaveLength(1);
	});

	test('People Name sort with blank Names mixed in holds with people-sorted (real input shape)', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const names = ['Blake Brooks', '', 'Avery Alvarez', '', 'Casey Chen', '', 'Devon Diaz', ''];
		const original = twentyPeople(8).map((p, i) => ({ ...p, name: names[i] }));
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithPeople(original)), options)).toEqual({ ok: true });

		const sortedNames = ['Avery Alvarez', 'Blake Brooks', 'Casey Chen', 'Devon Diaz', '', '', '', ''];
		const sorted = original.map((p, i) => ({ ...p, name: sortedNames[i] }));
		const res = await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(sorted)), options);
		expect(res.ok).toBe(false);
		expect(res.kind).toBe('people-sorted');
	});

	test('4-row Web app link punctuation order (underscore before hyphen) triggers people-sorted through runRead', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const tokens = ['m-cc', 'q1zz', 'a-bb', 'a_bb'];
		const original = twentyPeople(4).map((p, i) => ({ ...p, link: `https://example.com/v/${tokens[i]}` }));
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithPeople(original)), options)).toEqual({ ok: true });

		const sortedTokens = ['a_bb', 'a-bb', 'm-cc', 'q1zz'];
		const sorted = original.map((p, i) => ({ ...p, link: `https://example.com/v/${sortedTokens[i]}` }));
		const res = await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(sorted)), options);
		expect(res.ok).toBe(false);
		expect(res.kind).toBe('people-sorted');
	});

	test('two-value Status column holds at 8 moved values and skips 7 moved values and 3-row block swaps', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const base = twentyPeople(8).map((p, i) => ({
			...p,
			status: i < 3 ? 'New' : i === 3 ? '' : 'Active'
		}));
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithPeople(base)), options)).toEqual({ ok: true });

		// 7 moved non-blank values + 1 blank -> no hold.
		const moved7 = base.map((p, i) => ({
			...p,
			status: i < 4 ? 'Active' : i < 7 ? 'New' : ''
		}));
		expect(await runRead(db, orgId, LATER, fakeGoogle(workbookWithPeople(moved7)), options)).toEqual({ ok: true });

		// Reset baseline with 3-row block swap (6 moved values) -> no hold.
		const blockBase = twentyPeople(8).map((p, i) => ({ ...p, status: i < 3 ? 'Active' : 'New' }));
		const T3 = new Date(AFTER.getTime() + 60_000);
		const T4 = new Date(T3.getTime() + 60_000);
		expect(await runRead(db, orgId, AFTER, fakeGoogle(workbookWithPeople(blockBase)), options)).toEqual({ ok: true });
		const blockSwap = blockBase.map((p, i) => ({
			...p,
			status: i < 3 ? 'New' : i < 6 ? 'Active' : 'New'
		}));
		expect(await runRead(db, orgId, T3, fakeGoogle(workbookWithPeople(blockSwap)), options)).toEqual({ ok: true });

		// 8 moved values across 2 distinct values -> hold with people-sorted.
		const twoValBase = twentyPeople(8).map((p, i) => ({ ...p, status: i < 4 ? 'New' : 'Active' }));
		expect(await runRead(db, orgId, T4, fakeGoogle(workbookWithPeople(twoValBase)), options)).toEqual({ ok: true });
		const twoValSorted = twoValBase.map((p, i) => ({ ...p, status: i < 4 ? 'Active' : 'New' }));
		const T5 = new Date(T4.getTime() + 60_000);
		const held = await runRead(db, orgId, T5, fakeGoogle(workbookWithPeople(twoValSorted)), options);
		expect(held.ok).toBe(false);
		expect(held.kind).toBe('people-sorted');
	});
});
