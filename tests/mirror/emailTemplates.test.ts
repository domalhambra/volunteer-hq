import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { runRead } from '../../src/lib/server/mirror/run';
import { EMAILS } from '../../src/lib/schedule/templates';
import { makeWorkbook } from '../fixtures/workbook';
import { makeOrg, testDb } from '../helpers/db';
import { failingGoogle, fakeGoogle, SHEET_ID, token } from './google';
import { KEYS, templatesGrid } from '../fixtures/emailTemplates';

const NOW = new Date('2025-12-07T12:00:00Z');
const LATER = new Date('2025-12-07T12:05:00Z');
const options = { token };
const TAB = 'Email templates';

afterEach(() => vi.restoreAllMocks());

async function linkedOrg() {
	const db = await testDb();
	const orgId = await makeOrg(db, 'Group');
	await db.update(schema.org).set({ workbook_id: SHEET_ID, mode: 'mirror' }).where(eq(schema.org.id, orgId));
	return { db, orgId };
}
const withTemplates = (grid: unknown[][]) => makeWorkbook({ [TAB]: grid as never });
const templateProblems = async (db: Awaited<ReturnType<typeof testDb>>, orgId: string) =>
	(await forOrg(db, orgId).select(schema.problem)).filter((p) => p.tab === TAB);

describe('the Email templates tab, mirrored', () => {
	test('a read with the tab fills the table with a row per email and lists no problem', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		expect(await runRead(db, orgId, NOW, fakeGoogle(withTemplates(templatesGrid())), options)).toEqual({ ok: true });
		const rows = await forOrg(db, orgId).select(schema.email_template);
		expect(rows).toHaveLength(KEYS.length);
		expect(rows.every((r) => r.tone === 'green' && r.check === 'ok' && r.sheet_id === null)).toBe(true);
		expect(await templateProblems(db, orgId)).toEqual([]);
	});

	test('one red email lists one problem on its subject row, named by the email', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const grid = templatesGrid();
		const at = grid.findIndex((r) => r[0] === 'welcome email');
		grid[at] = ['welcome email', '', 'No link here at all.'];
		await runRead(db, orgId, NOW, fakeGoogle(withTemplates(grid)), options);
		const problems = await templateProblems(db, orgId);
		expect(problems).toHaveLength(1);
		expect(problems[0].kind).toBe('template-needs');
		expect(problems[0].column_name).toBe(EMAILS.welcome.name);
		expect(problems[0].row_number).toBe(grid.findIndex((r) => r[0] === 'welcome subject') + 1);
		const welcome = (await forOrg(db, orgId).select(schema.email_template)).find((r) => r.source_key === 'welcome')!;
		expect([welcome.tone, welcome.check]).toEqual(['red', 'needs']);
	});

	test('an email missing from the tab is listed on row 1 and has no row', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		await runRead(db, orgId, NOW, fakeGoogle(withTemplates(templatesGrid(['report']))), options);
		const problems = await templateProblems(db, orgId);
		expect(problems.map((p) => [p.kind, p.row_number, p.column_name])).toEqual([['template-missing', 1, EMAILS.report.name]]);
	});

	test('the emails the restructure deleted from the tab are not listed when absent', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		await runRead(db, orgId, NOW, fakeGoogle(withTemplates(templatesGrid(['sheets', 'week']))), options);
		expect(await templateProblems(db, orgId)).toEqual([]);
		expect(await forOrg(db, orgId).select(schema.email_template)).toHaveLength(Object.keys(EMAILS).length - 2);
	});

	test('a tab without the Runner, the two other reminder rows and A spot opened up lists no problem; a leftover row is ignored (2026-12-09, 2026-12-10)', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const leftover = [
			['reminder-confirmed subject', '', 'Made-up subject'],
			['reminder-confirmed email', '', 'Made-up words {your link}'],
			['runner subject', '', 'Made-up subject'],
			['runner email', '', 'Made-up words {runs link}'],
			['ask subject', '', 'Made-up subject'],
			['ask email', '', 'Made-up words {yes or no link}'],
			['lost-link subject', '', 'Made-up subject'],
			['lost-link email', '', 'Made-up words {your link}']
		];
		await runRead(db, orgId, NOW, fakeGoogle(withTemplates(templatesGrid())), options);
		expect(await templateProblems(db, orgId)).toEqual([]);
		await runRead(db, orgId, NOW, fakeGoogle(withTemplates([...templatesGrid(), ...leftover])), options);
		expect(await templateProblems(db, orgId)).toEqual([]);
		expect((await forOrg(db, orgId).select(schema.email_template)).map((r) => r.source_key).sort()).toEqual(Object.keys(EMAILS).sort());
	});

	test('a read without the tab empties the table and lists no template problem', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		await runRead(db, orgId, NOW, fakeGoogle(withTemplates(templatesGrid(['week']))), options);
		expect(await forOrg(db, orgId).select(schema.email_template)).toHaveLength(KEYS.length - 1);
		await runRead(db, orgId, LATER, fakeGoogle(makeWorkbook()), options);
		expect(await forOrg(db, orgId).select(schema.email_template)).toEqual([]);
		expect(await templateProblems(db, orgId)).toEqual([]);
	});

	test('a failed read leaves the table as it was', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await runRead(db, orgId, NOW, fakeGoogle(withTemplates(templatesGrid())), options);
		const before = await forOrg(db, orgId).select(schema.email_template);
		const result = await runRead(db, orgId, LATER, failingGoogle(500, 'x'), options);
		expect(result.ok).toBe(false);
		expect(await forOrg(db, orgId).select(schema.email_template)).toEqual(before);
	});

	test('no log line carries a subject or a body', async () => {
		const { db, orgId } = await linkedOrg();
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const info = vi.spyOn(console, 'info').mockImplementation(() => {});
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		await runRead(db, orgId, NOW, fakeGoogle(withTemplates(templatesGrid(['week']))), options);
		await runRead(db, orgId, LATER, failingGoogle(500, 'x'), options);
		const all = JSON.stringify([log, error, info, warn].map((s) => s.mock.calls));
		expect(all).not.toContain('Made-up');
	});

	test('stores mode from Email templates on email_template, including booked-scheduled using booked mode', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const grid = [
			...templatesGrid(),
			['welcome mode', '', 'Send'],
			['booked mode', '', 'Draft'],
			['reminder mode', '', 'Off'],
			['report mode', '', 'invalid']
		];
		expect(await runRead(db, orgId, NOW, fakeGoogle(withTemplates(grid)), options)).toEqual({ ok: true });
		const byKey = new Map((await forOrg(db, orgId).select(schema.email_template)).map((r) => [r.source_key, r.mode]));
		expect(byKey.get('welcome')).toBe('send');
		expect(byKey.get('booked')).toBe('draft');
		expect(byKey.get('booked-scheduled')).toBe('draft');
		expect(byKey.get('reminder')).toBe('off');
		expect(byKey.get('report')).toBeNull();
		expect(byKey.get('generic-link')).toBeNull();
	});
});
