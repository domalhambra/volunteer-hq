import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { applyRead } from '../../src/lib/server/mirror/store';
import { readWorkbook } from '../../src/lib/workbook/read';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import { drainWrites, EMAIL_TEMPLATES_TAB, writeProblems, type Writer } from '../../src/lib/server/sync/outbox';
import { writeKeyedCells } from '../../src/lib/server/sync/sheets';
import { runEmailUndo, runEmailWordsSave } from '../../src/lib/server/next/saves/emails';
import { RUNS } from '../../src/lib/server/next/saves';
import { defaultTemplates, EMAILS, type TemplateKey } from '../../src/lib/schedule/templates';
import { makeWorkbook } from '../fixtures/workbook';
import { bodyOf, KEYS, subjectOf, templatesGrid } from '../fixtures/emailTemplates';
import { makeOrg, testDb } from '../helpers/db';

const NOW = new Date('2027-01-14T09:00:00-05:00');
const LATER = new Date('2027-01-14T09:05:00-05:00');
const BY = 'maya@example.org';
const BANNED_WORDS = /\b(it|them|they|this|here)\b/i;

function fd(entries: Record<string, string>): FormData {
	const form = new FormData();
	for (const [k, v] of Object.entries(entries)) form.set(k, v);
	return form;
}

/** Fake Sheets fetch harness for `writeKeyedCells`: serves `grid` for `A:C` GET and records any `values:batchUpdate` POSTs. */
function makeSheetsHarness(grid: unknown[][]) {
	const writes: { valueInputOption: string; data: { range: string; values: unknown[][] }[] }[] = [];
	const fakeFetch: typeof fetch = async (input, init) => {
		const url = String(input);
		if (init?.method === 'POST' && url.includes('values:batchUpdate')) {
			const payload = JSON.parse(String(init.body));
			writes.push(payload);
			for (const item of payload.data) {
				const m = /!C(\d+)$/.exec(item.range);
				if (m) {
					const rowIdx = Number(m[1]) - 1;
					while (grid.length <= rowIdx) grid.push([]);
					grid[rowIdx][2] = item.values[0][0];
				}
			}
			return new Response(JSON.stringify({ totalUpdatedCells: payload.data.length }), { status: 200 });
		}
		if (url.includes('/values/')) {
			return new Response(JSON.stringify({ values: grid }), { status: 200 });
		}
		return new Response('{}', { status: 404 });
	};
	return {
		writes,
		opts: { token: async () => 'fake-token', fetch: fakeFetch }
	};
}

async function syncedOrgWithTemplates(gridOverride?: unknown[][]) {
	const db = await testDb();
	const orgId = await makeOrg(db, 'Made-up Campaign');
	await db
		.update(schema.org)
		.set({ mode: 'synced', workbook_id: 'wb-emails-1', sync_since: NOW })
		.where(eq(schema.org.id, orgId));
	const grid = gridOverride ?? templatesGrid();
	const wb = makeWorkbook({ [EMAIL_TEMPLATES_TAB]: grid as never });
	const parsed = readWorkbook(wb);
	if (!parsed.ok) throw new Error('Expected fixture workbook to parse');
	await applyRead(db, orgId, parsed, NOW);
	const [org] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	return { db, org, orgId, grid: grid.map((r) => [...r]) };
}

describe('writeKeyedCells safety guards for Email templates', () => {
	const baseGrid = (): unknown[][] => [
		['Key', 'Notes', 'Words', 'Preview', 'Check', 'Test draft'],
		['from address', '', 'campaign@example.org', '', '', ''],
		['from name', '', 'Made-up Campaign', '', '', ''],
		['send as', '', 'campaign@example.org', '', '', ''],
		['welcome mode', '', 'Send', '', '', ''],
		['booked mode', '', 'Off', '', '', ''],
		['reminder mode', '', 'Off', '', '', ''],
		['report mode', '', 'Off', '', '', ''],
		['Test draft', '', false, '', '', ''],
		['Send Email Blast', '', false, '', '', ''],
		['booked subject', '', 'Old booked subject', 'Preview formula', 'Check formula', false],
		['booked email', '', 'Hi {first name}.\n\nOld body.', 'Preview formula', 'Check formula', ''],
		['welcome subject', '', 'Old welcome subject', '', '', ''],
		['welcome email', '', 'Hi {first name}. {your link}', '', '', '']
	];

	it('writes ONLY column C RAW for allowed subject and body keys when current words match', async () => {
		const grid = baseGrid();
		const h = makeSheetsHarness(grid);
		const res = await writeKeyedCells(
			'wb-1',
			EMAIL_TEMPLATES_TAB,
			{ 'booked subject': '=Not a formula', 'booked email': 'Hi {first name}.\n\nNew body.' },
			{
				...h.opts,
				expect: { 'booked subject': 'Old booked subject', 'booked email': 'Hi {first name}.\n\nOld body.' }
			}
		);
		expect(res).toEqual({ ok: true });
		expect(h.writes).toHaveLength(1);
		expect(h.writes[0].valueInputOption).toBe('RAW');
		expect(h.writes[0].data).toEqual([
			{ range: "'Email templates'!C11", values: [['=Not a formula']] },
			{ range: "'Email templates'!C12", values: [['Hi {first name}.\n\nNew body.']] }
		]);
		expect(grid[10][3]).toBe('Preview formula');
		expect(grid[10][4]).toBe('Check formula');
		expect(grid[4][2]).toBe('Send');
	});

	it.each([
		['welcome mode', 'Off', 'Send'],
		['booked mode', 'Send', 'Off'],
		['booked-scheduled mode', 'Send', 'Off'],
		['reminder mode', 'Send', 'Off'],
		['report mode', 'Draft', 'Off'],
		['from address', 'other@example.org', 'campaign@example.org'],
		['from name', 'Other Name', 'Made-up Campaign'],
		['send as', 'other@example.org', 'campaign@example.org'],
		['Test draft', 'TRUE', 'FALSE'],
		['Send Email Blast', 'TRUE', 'FALSE'],
		['booked preview', 'x', 'y'],
		['booked check', 'x', 'y'],
		['unknown subject', 'x', 'y'],
		['Preview', 'x', 'y'],
		['Check', 'x', 'y']
	])('refuses forbidden key %s without calling Google Sheets', async (badKey, nextVal, prevVal) => {
		let fetched = false;
		const res = await writeKeyedCells(
			'wb-1',
			EMAIL_TEMPLATES_TAB,
			{ [badKey]: nextVal },
			{
				token: async () => 'fake',
				fetch: async () => {
					fetched = true;
					return new Response('{}', { status: 200 });
				},
				expect: { [badKey]: prevVal }
			}
		);
		expect(res).toEqual({ ok: false, why: 'refused' });
		expect(fetched).toBe(false);
	});

	it('refuses wrong tab and missing expect without touching Sheets', async () => {
		let fetched = false;
		const opts = {
			token: async () => 'fake',
			fetch: async () => {
				fetched = true;
				return new Response('{}', { status: 200 });
			}
		};
		expect(
			await writeKeyedCells('wb-1', 'People', { 'booked subject': 'New' }, { ...opts, expect: { 'booked subject': 'Old' } })
		).toEqual({ ok: false, why: 'refused' });
		expect(await writeKeyedCells('wb-1', EMAIL_TEMPLATES_TAB, { 'booked subject': 'New' }, opts)).toEqual({
			ok: false,
			why: 'refused'
		});
		expect(fetched).toBe(false);
	});

	it('refuses when the key is missing (no-row) or appears twice (duplicate)', async () => {
		const missingGrid = baseGrid().filter((r) => r[0] !== 'booked email');
		const h1 = makeSheetsHarness(missingGrid);
		expect(
			await writeKeyedCells(
				'wb-1',
				EMAIL_TEMPLATES_TAB,
				{ 'booked subject': 'New', 'booked email': 'New body' },
				{ ...h1.opts, expect: { 'booked subject': 'Old booked subject', 'booked email': 'Old' } }
			)
		).toEqual({ ok: false, why: 'no-row' });
		expect(h1.writes).toHaveLength(0);

		const dupGrid = [...baseGrid(), ['booked subject', '', 'Duplicate row']];
		const h2 = makeSheetsHarness(dupGrid);
		expect(
			await writeKeyedCells(
				'wb-1',
				EMAIL_TEMPLATES_TAB,
				{ 'booked subject': 'New' },
				{ ...h2.opts, expect: { 'booked subject': 'Old booked subject' } }
			)
		).toEqual({ ok: false, why: 'duplicate' });
		expect(h2.writes).toHaveLength(0);
	});

	it('refuses when target cell holds a formula', async () => {
		const grid = baseGrid();
		grid[10][2] = '=CONCAT("Hello", " world")';
		const h = makeSheetsHarness(grid);
		expect(
			await writeKeyedCells(
				'wb-1',
				EMAIL_TEMPLATES_TAB,
				{ 'booked subject': 'New', 'booked email': 'New body' },
				{ ...h.opts, expect: { 'booked subject': '=CONCAT("Hello", " world")', 'booked email': 'Hi {first name}.\n\nOld body.' } }
			)
		).toEqual({ ok: false, why: 'formula', row: 11 });
		expect(h.writes).toHaveLength(0);
	});

	it('refuses when the words changed in the spreadsheet since last read and writes nothing', async () => {
		const grid = baseGrid();
		grid[11][2] = 'Someone edited the body in Sheets.';
		const h = makeSheetsHarness(grid);
		const res = await writeKeyedCells(
			'wb-1',
			EMAIL_TEMPLATES_TAB,
			{ 'booked subject': 'New subject', 'booked email': 'New body' },
			{
				...h.opts,
				expect: { 'booked subject': 'Old booked subject', 'booked email': 'Hi {first name}.\n\nOld body.' }
			}
		);
		expect(res).toEqual({ ok: false, why: 'changed', row: 12, inPlace: true });
		expect(h.writes).toHaveLength(0);
		expect(grid[10][2]).toBe('Old booked subject');
	});

	it('treats a retried write whose desired text already landed as ok', async () => {
		const grid = baseGrid();
		grid[10][2] = 'New subject';
		const h = makeSheetsHarness(grid);
		const res = await writeKeyedCells(
			'wb-1',
			EMAIL_TEMPLATES_TAB,
			{ 'booked subject': 'New subject' },
			{ ...h.opts, expect: { 'booked subject': 'Old booked subject' }, retried: true }
		);
		expect(res).toEqual({ ok: true });
		expect(h.writes).toHaveLength(0);
	});
});

describe('emailWords save, Undo, and pending-write read protection', () => {
	it('refuses in plain words when checkTemplate finds any problem', async () => {
		const { db, org } = await syncedOrgWithTemplates();
		const at = { db, org, by: BY, now: NOW };

		const cases: [string, Record<string, string>, RegExp][] = [
			['blank subject', { email: 'welcome', subject: '   ', body: 'Hi {first name}. {your link}' }, /subject and the email body/i],
			['blank body', { email: 'welcome', subject: 'Welcome', body: '' }, /subject and the email body/i],
			['unknown fill-in', { email: 'welcome', subject: 'Welcome', body: 'Hi {unknown detail} {your link}' }, /\{unknown detail\}/],
			['unfit fill-in', { email: 'welcome', subject: 'Welcome {place}', body: 'Hi {first name}. {your link}' }, /cannot use \{place\}/i],
			['multi-line in subject', { email: 'booked', subject: 'Shift: {shift}', body: 'Hi {first name}.' }, /several lines/i],
			['missing required fill-in', { email: 'welcome', subject: 'Welcome', body: 'Hi {first name}, no link.' }, /must include \{your link\}/i],
			['missing report link', { email: 'report', subject: 'How did you do?', body: 'Hi {first name}.' }, /must include \{report link\}/i],
			['stray brace', { email: 'booked', subject: 'Booked {', body: 'Hi {first name}.' }, /curly bracket/i]
		];

		for (const [label, fields, pattern] of cases) {
			const res = await runEmailWordsSave(at, fd(fields));
			expect(res.ok, label).toBe(false);
			if (!res.ok) {
				expect(res.why, label).toMatch(pattern);
				expect(res.why.replace(/“[^”]+”/g, ''), `${label} banned words`).not.toMatch(BANNED_WORDS);
				expect(res.why, `${label} em dash`).not.toContain('—');
			}
		}
	});

	it('saves valid words, writes to Sheets via writeKeyedCells, and Undo restores the old words under the same rules', async () => {
		const { db, org, orgId, grid } = await syncedOrgWithTemplates();
		const h = makeSheetsHarness(grid);
		const writer: Writer = {
			writeRow: async () => ({ ok: true }),
			appendRow: async () => ({ ok: true }),
			writeKeyedCells: (w, t, c, o) => writeKeyedCells(w, t, c, { ...h.opts, ...o })
		};

		const oldSubject = subjectOf('booked');
		const oldBody = bodyOf('booked');
		const newSubject = 'Booked at {place} on {date}';
		const newBody = 'Hi **{first name}**.\n\n{shift}\n\n[Organizer note: verify parking.]';

		const saved = await runEmailWordsSave(
			{ db, org, by: BY, now: NOW },
			fd({ email: 'booked', subject: newSubject, body: newBody }),
			writer
		);
		expect(saved.ok).toBe(true);
		if (!saved.ok) return;
		expect(saved.words).toBe('Saved. Every “You’re booked (with sheets)” email sent from now on uses these words.');
		expect(saved.change).toBeTruthy();

		const [rowAfter] = await forOrg(db, orgId).select(schema.email_template, eq(schema.email_template.source_key, 'booked'));
		expect(rowAfter.subject).toBe(newSubject);
		expect(rowAfter.body).toBe(newBody);
		expect(rowAfter.tone).toBe('amber');
		expect(rowAfter.check).toBe('held');

		expect(h.writes).toHaveLength(1);
		expect(h.writes[0].valueInputOption).toBe('RAW');

		const undone = await runEmailUndo({ db, org, by: BY, now: LATER }, saved.change!, writer);
		expect(undone).toEqual({ ok: true, words: 'Undone. The previous words are back.' });

		const [rowUndone] = await forOrg(db, orgId).select(schema.email_template, eq(schema.email_template.source_key, 'booked'));
		expect(rowUndone.subject).toBe(oldSubject);
		expect(rowUndone.body).toBe(oldBody);
		expect(h.writes).toHaveLength(2);
	});

	it('refuses save and restores local row when words changed in the spreadsheet since last read', async () => {
		const { db, org, orgId, grid } = await syncedOrgWithTemplates();
		const bodyRowIdx = grid.findIndex((r) => r[0] === 'booked email');
		grid[bodyRowIdx][2] = 'Edited directly in Google Sheets.';
		const h = makeSheetsHarness(grid);
		const writer: Writer = {
			writeRow: async () => ({ ok: true }),
			appendRow: async () => ({ ok: true }),
			writeKeyedCells: (w, t, c, o) => writeKeyedCells(w, t, c, { ...h.opts, ...o })
		};

		const res = await runEmailWordsSave(
			{ db, org, by: BY, now: NOW },
			fd({ email: 'booked', subject: 'Updated subject', body: 'Updated body for {first name}.' }),
			writer
		);
		expect(res.ok).toBe(false);
		if (!res.ok) {
			expect(res.why).toMatch(/changed in the spreadsheet since/i);
			expect(res.why).not.toMatch(BANNED_WORDS);
		}
		expect(h.writes).toHaveLength(0);

		const [row] = await forOrg(db, orgId).select(schema.email_template, eq(schema.email_template.source_key, 'booked'));
		expect(row.subject).toBe(subjectOf('booked'));
		expect(row.body).toBe(bodyOf('booked'));

		const probs = await writeProblems(db, orgId);
		expect(probs.some((p) => p.tab === EMAIL_TEMPLATES_TAB && /changed in the spreadsheet since/i.test(p.words))).toBe(true);
	});

	it('Undo refuses when words changed in the spreadsheet after the save landed', async () => {
		const { db, org, orgId, grid } = await syncedOrgWithTemplates();
		const h = makeSheetsHarness(grid);
		const writer: Writer = {
			writeRow: async () => ({ ok: true }),
			appendRow: async () => ({ ok: true }),
			writeKeyedCells: (w, t, c, o) => writeKeyedCells(w, t, c, { ...h.opts, ...o })
		};

		const saved = await runEmailWordsSave(
			{ db, org, by: BY, now: NOW },
			fd({ email: 'booked', subject: 'New booked subject', body: 'Hi {first name}. New body.' }),
			writer
		);
		expect(saved.ok).toBe(true);
		if (!saved.ok) return;

		const subjIdx = grid.findIndex((r) => r[0] === 'booked subject');
		grid[subjIdx][2] = 'Hand edit in Sheets';

		const undone = await runEmailUndo({ db, org, by: BY, now: LATER }, saved.change!, writer);
		expect(undone.ok).toBe(false);
		if (!undone.ok) {
			expect(undone.why).toMatch(/changed in the spreadsheet since/i);
		}
		expect(h.writes).toHaveLength(1);
		const [row] = await forOrg(db, orgId).select(schema.email_template, eq(schema.email_template.source_key, 'booked'));
		expect(row.subject).toBe('New booked subject');
	});

	it('a workbook read that lands before a pending emailWords write drains does not undo the app row', async () => {
		const { db, org, orgId, grid } = await syncedOrgWithTemplates();
		const timeoutWriter: Writer = {
			writeRow: async () => ({ ok: true }),
			appendRow: async () => ({ ok: true }),
			writeKeyedCells: async () => ({ ok: false, why: 'timeout' })
		};

		const newSubject = 'Pending new subject';
		const newBody = 'Hi {first name}. Pending new body.';
		const saved = await runEmailWordsSave(
			{ db, org, by: BY, now: NOW },
			fd({ email: 'booked', subject: newSubject, body: newBody }),
			timeoutWriter
		);
		expect(saved.ok).toBe(true);

		const staleWb = makeWorkbook({ [EMAIL_TEMPLATES_TAB]: grid as never });
		const parsed = readWorkbook(staleWb);
		if (!parsed.ok) throw new Error('Expected parse');
		await applyRead(db, orgId, parsed, LATER);

		const [row] = await forOrg(db, orgId).select(schema.email_template, eq(schema.email_template.source_key, 'booked'));
		expect(row.subject).toBe(newSubject);
		expect(row.body).toBe(newBody);

		const h = makeSheetsHarness(grid);
		const okWriter: Writer = {
			writeRow: async () => ({ ok: true }),
			appendRow: async () => ({ ok: true }),
			writeKeyedCells: (w, t, c, o) => writeKeyedCells(w, t, c, { ...h.opts, ...o })
		};
		const drained = await drainWrites(db, orgId, new Date(NOW.getTime() + 5 * 60_000), okWriter);
		expect(drained).toEqual({ written: 1, failed: 0 });
		expect(h.writes).toHaveLength(1);
	});

	it('seedNewLook seeds email_template for every known key from defaultTemplates with made-up modes', async () => {
		const db = await testDb();
		const { org, orgId } = await seedNewLook(db);
		const rows = await forOrg(db, orgId).select(schema.email_template);
		expect(rows.map((r) => r.source_key).sort()).toEqual([...KEYS].sort());
		const defaults = defaultTemplates(org.name);
		const expectedModes: Partial<Record<TemplateKey, 'off' | 'draft' | 'send'>> = {
			welcome: 'send',
			booked: 'send',
			'booked-scheduled': 'send',
			reminder: 'draft',
			report: 'off'
		};
		for (const key of KEYS as TemplateKey[]) {
			const row = rows.find((r) => r.source_key === key)!;
			expect(row.subject).toBe(defaults[key].subject);
			expect(row.body).toBe(defaults[key].body);
			expect(row.mode).toBe(expectedModes[key] ?? null);
		}
		expect(Object.keys(EMAILS)).toHaveLength(KEYS.length);
	});

	it('RUNS.emailWords and RUNS.undo wire through saves/index.ts without breaking person Undo', async () => {
		const db = await testDb();
		const { org, orgId } = await seedNewLook(db);
		// Set mode to moved so local test doesn't try to hit real Google Sheets without a fake writer
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		const [movedOrg] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const at = { db, org: movedOrg, by: BY, now: NOW };

		const saved = await RUNS.emailWords!(
			at,
			fd({ email: 'generic-link', subject: 'Updated blast subject', body: 'Hi {first name}.\n\nJoin a shift soon.' })
		);
		expect(saved.ok).toBe(true);
		if (!saved.ok || !saved.change) return;

		const undone = await RUNS.undo!({ db, org: movedOrg, by: BY, now: LATER }, fd({ change: saved.change }));
		expect(undone).toEqual({ ok: true, words: 'Undone. The previous words are back.' });

		const [firstPerson] = await forOrg(db, orgId).select(schema.person);
		const starred = await RUNS.star!(at, fd({ person: firstPerson.source_key, on: firstPerson.priority === '1 High' ? '0' : '1' }));
		expect(starred.ok).toBe(true);
		if (starred.ok && starred.change) {
			const undoneStar = await RUNS.undo!({ db, org: movedOrg, by: BY, now: LATER }, fd({ change: starred.change }));
			expect(undoneStar.ok).toBe(true);
		}
	});
});
