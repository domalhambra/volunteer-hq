import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { personToken, replacePersonToken } from '../../src/lib/server/app/tokens';
import { takeSpots } from '../../src/lib/server/app/book';
import { requestSheets } from '../../src/lib/server/app/sheetRequest';
import { runRead } from '../../src/lib/server/mirror/run';
import { FOR_SHIFT_HEADER, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import { withExtraColumn } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { eventFor, outcome } from '../helpers/event';
import { token as googleToken } from '../mirror/google';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as own from '../../src/routes/(public)/v/[token]/+page.server';
import ownPage from '../../src/routes/(public)/v/[token]/+page.svelte';
import * as request from '../../src/routes/(public)/v/[token]/request/+page.server';
import requestPage from '../../src/routes/(public)/v/[token]/request/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
const DEVON = 'email:devon@example.org';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const NOW = new Date('2025-12-02T15:00:00Z');
const text = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/&#39;/g, "'")
		.replace(/\s+/g, ' ');

let db: Db;
let orgId: string;
let g: ReturnType<typeof sheetsHolding>;

function wbWithCols(): Workbook {
	let wb = syncedWorkbook();
	if (!(wb['Shifts'][0] as string[]).includes('Stack ID')) wb = withExtraColumn(wb, 'Shifts', 'Stack ID', 99);
	if (!(wb['Sheet log'][0] as string[]).includes('Delivery instructions')) wb = withExtraColumn(wb, 'Sheet log', 'Delivery instructions', 99);
	if (!(wb['Sheet log'][0] as string[]).includes(FOR_SHIFT_HEADER)) wb = withExtraColumn(wb, 'Sheet log', FOR_SHIFT_HEADER, 99);
	const sh = wb['Sheet log'][0] as string[];
	const emptyRow = (id: string): Cell[] => sh.map((h) => (h === 'ID' ? id : null));
	wb['Sheet log'] = [...wb['Sheet log'], ...['S0011', 'S0012', 'S0013'].map(emptyRow)];
	return wb;
}

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(NOW);
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	const wb = wbWithCols();
	orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
	g = sheetsHolding(wb, syncedCompute);
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const ev = (token: string, path: string, form?: Record<string, string | string[]>) =>
	eventFor(db, orgId, { params: { token }, path, form, signedOut: true });

describe('own-time sheets UI and /v/[token]/request route', () => {
	test('band and /request route are active only for synced groups with petition on, and show desktop/phone/DaySheet placements', async () => {
		const token = await personToken(db, orgId, DEVON);

		// Active: desktop under calendar (not inside cal-col reset="false"), phone after day shifts, and DaySheet after day shifts before pinned tray.
		const initialData = await own.load((await ev(token, `/v/${token}`)) as never);
		const initialBody = render(ownPage as never, { props: { data: initialData, form: null } as never }).body;
		expect(initialBody).toContain('own-time-side');
		expect(initialBody).toContain('own-time-phone');
		// Phone (no sheet open): own-time-phone sits after day-phone.
		expect(initialBody.indexOf('class="day-phone')).toBeLessThan(initialBody.indexOf('class="own-time-phone'));

		const pickedKey = (initialData as { rows: { key: string; kind: string }[]; selected: string }).rows.find((r) => r.kind === 'open')!.key;
		const openDay = (initialData as { selected: string }).selected;
		const openSheetData = await own.load((await ev(token, `/v/${token}?day=${openDay}&pick=${encodeURIComponent(pickedKey)}`)) as never);
		const openSheetBody = render(ownPage as never, { props: { data: openSheetData, form: null } as never }).body;
		expect(openSheetBody).toContain('Want to collect on your own time?');
		expect(openSheetBody).toContain('Get sheets now. No shift or set hours needed.');
		expect(openSheetBody).toContain(`href="/v/${token}/request"`);
		expect(openSheetBody).toContain('own-time-side');
		expect(openSheetBody).toContain('own-time-sheet');
		// Desktop: own-time-side sits inside left-col after cal-col, outside data-sveltekit-reset="false".
		expect(openSheetBody.indexOf('class="cal-col')).toBeLessThan(openSheetBody.indexOf('class="own-time-side'));
		expect(openSheetBody.indexOf('class="own-time-side')).toBeLessThan(openSheetBody.indexOf('class="side'));
		// DaySheet: own-time-sheet sits after the day panel and before the pinned tray.
		const sheetPart = openSheetBody.slice(openSheetBody.indexOf('role="dialog"'));
		expect(sheetPart.indexOf('class="paper panel day')).toBeLessThan(sheetPart.indexOf('class="own-time-sheet'));
		expect(sheetPart.indexOf('class="own-time-sheet')).toBeLessThan(sheetPart.indexOf('class="pick-tray'));

		// Petition off -> hidden on page & 404 on /request.
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		const offBody = render(ownPage as never, { props: { data: await own.load((await ev(token, `/v/${token}`)) as never), form: null } as never }).body;
		expect(offBody).not.toContain('Want to collect on your own time?');
		expect((await outcome(async () => request.load((await ev(token, `/v/${token}/request`)) as never))).thrown).toMatchObject({ status: 404 });

		// Moved mode -> hidden on page & 404 on /request.
		await db.update(schema.org).set({ mode: 'moved', petition_on: true }).where(eq(schema.org.id, orgId));
		const movedBody = render(ownPage as never, { props: { data: await own.load((await ev(token, `/v/${token}`)) as never), form: null } as never }).body;
		expect(movedBody).not.toContain('Want to collect on your own time?');
		expect((await outcome(async () => request.load((await ev(token, `/v/${token}/request`)) as never))).thrown).toMatchObject({ status: 404 });

		// Turned-off person token renders TurnedOff cleanly.
		await db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
		await replacePersonToken(db, orgId, DEVON);
		const oldData = await request.load((await ev(token, `/v/${token}/request`)) as never);
		expect(oldData).toMatchObject({ off: true });
		expect(render(requestPage as never, { props: { data: oldData, form: null } as never }).body).toContain('This link is turned off');
	});

	test('request page renders exact questions, read-only checklist, keeps typed inputs on refusal, and submits', async () => {
		const token = await personToken(db, orgId, DEVON);
		const data = await request.load((await ev(token, `/v/${token}/request`)) as never);
		const html = render(requestPage as never, { props: { data, form: null } as never }).body;
		const t = text(html);
		expect(t).toContain('Get sheets without picking a shift');
		expect(t).toContain('Drop-off address');
		expect(html).toContain('value="400 Example St SW, 20024"');
		expect(t).toContain('Delivery instructions (optional)');
		expect(t).toContain('Where you plan to collect (optional)');
		expect(t).toContain('Signed sheets are precious. How should they get back to us?');
		expect(t).toContain('Where should we pick them up?');
		expect(t).toContain('My address: 400 Example St SW, 20024');
		expect(t).toContain("Somewhere else (please contact us if this changes, and we'll confirm with you before picking them up)");
		expect(t).toContain('Pick a date to have the signed sheets back to us:');
		expect(t).toContain('Anything else? (optional)');
		expect(t).toContain('Before you hand in your signed sheets, check each one:');
		expect(t).toContain('Every signer\'s row has a month and day. If one is missing or wrong, flag it below.');
		expect(t).not.toContain('Did you check every sheet?');
		expect(t).toContain('Send request');
		expect(html.indexOf('Before you hand in your signed sheets')).toBeLessThan(html.indexOf('Send request'));

		// Validation error preserves typed answers.
		const bad = await request.actions.default(
			(await ev(token, `/v/${token}/request`, {
				n: '',
				how: 'dropoff',
				deliverTo: '',
				instructions: 'Side porch',
				planText: 'Library plaza',
				back: 'pickup',
				returnPlace: 'other',
				returnOther: '',
				backBy: '2025-12-01',
				anythingElse: 'After 5pm'
			})) as never
		);
		expect(bad).toMatchObject({ status: 400 });
		const errBody = render(requestPage as never, { props: { data, form: (bad as { data: unknown }).data } as never }).body;
		expect(errBody).toContain('How many sheets? Type a number.');
		expect(errBody).toContain('Tell us where to pick them up.');
		expect(errBody).toContain('Choose a date today or later.');
		expect(errBody).toContain('Library plaza');
		expect(errBody).toContain('After 5pm');

		// Valid submission redirects with notice-sheets wording and saves row.
		const res = await outcome(async () =>
			request.actions.default(
				(await ev(token, `/v/${token}/request`, {
					n: '5',
					how: 'dropoff',
					deliverTo: '400 Example St SW, 20024',
					instructions: 'Blue door',
					planText: 'Farmers market',
					back: 'pickup',
					returnPlace: 'address',
					backBy: '2025-12-19',
					anythingElse: 'Weekends'
				})) as never
			)
		);
		expect(res.thrown).toMatchObject({ status: 303 });
		const loc = (res.thrown as { location: string }).location;
		expect(loc).toContain(`/v/${token}?done=`);
		const doneData = await own.load((await ev(token, loc)) as never);
		const doneBody = render(ownPage as never, { props: { data: doneData, form: null } as never }).body;
		expect(doneBody).toMatch(/class="notice-sheets[^"]*"[^>]*role="status">/);
		expect(text(doneBody)).toContain('Your own-time sheets');
		expect(text(doneBody)).toContain('No shift');
		expect(text(doneBody)).toContain("We'll be in contact to schedule a drop-off of 5 sheets.");
		expect(text(doneBody)).toContain("When you're done: we'll pick them up at 400 Example St SW, 20024, by Fri, Dec 19.");
	});

	test('multiple cards render above Your shifts, and cancel removes card without overwriting typed counts or after delivery', async () => {
		const token = await personToken(db, orgId, DEVON);
		await takeSpots(db, orgId, 'America/New_York', {
			personKey: DEVON,
			shiftKeys: [PLAZA_FRI],
			sheets: { have: true },
			by: `volunteer:${DEVON}`,
			now: NOW,
			writer: g.writer
		});
		const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const req1 = await requestSheets(db, group, DEVON, { count: 5, how: 'dropoff', returnHow: 'pickup', returnWhere: 'Corner store', backBy: '2025-12-19' }, NOW, g.writer);
		const req2 = await requestSheets(db, group, DEVON, { count: 3, how: 'pickup', returnHow: 'bring', backBy: '2025-12-20' }, new Date('2025-12-02T16:00:00Z'), g.writer);
		if (!req1.ok || !req2.ok) throw new Error('expected ok');

		const body = render(ownPage as never, { props: { data: await own.load((await ev(token, `/v/${token}`)) as never), form: null } as never }).body;
		expect(body.indexOf('id="own-time-sheets"')).toBeLessThan(body.indexOf('id="your-shifts"'));
		expect(text(body)).toContain("We'll be in contact to schedule a drop-off of 5 sheets.");
		expect(text(body)).toContain("We'll be in contact to schedule your pickup of 3 sheets.");
		expect(text(body)).toContain("When you're done: we'll pick them up at Corner store, by Fri, Dec 19.");
		expect(text(body)).toContain("When you're done: bring them to us by Sat, Dec 20.");

		// Deliver req1 and check card shows "You have 5 sheets." with cancel button gone.
		const [st1] = await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.id, req1.stackId!));
		const grid = g.wb['Sheet log'];
		const hd = grid[0] as string[];
		const row1 = grid.find((r, i) => i > 0 && String(r[hd.indexOf('ID')] ?? '').trim() === st1.sheet_log_id)!;
		row1[hd.indexOf('Delivered on')] = 46000;
		vi.setSystemTime(new Date('2025-12-03T10:00:00Z'));
		await runRead(db, orgId, new Date('2025-12-03T10:00:00Z'), g.fetch, { token: googleToken });

		const body2 = render(ownPage as never, { props: { data: await own.load((await ev(token, `/v/${token}`)) as never), form: null } as never }).body;
		expect(text(body2)).toContain('You have 5 sheets.');

		// Cancel req2 via POST action when not delivered.
		const cancelRes = await outcome(async () => own.actions.cancelrequest((await ev(token, `/v/${token}`, { ask: req2.id })) as never));
		expect(cancelRes.thrown).toMatchObject({ status: 303 });
		const body3 = render(ownPage as never, { props: { data: await own.load((await ev(token, `/v/${token}`)) as never), form: null } as never }).body;
		expect(text(body3)).not.toContain('3 sheets');
		expect(text(body3)).toContain('You have 5 sheets.');
	});
});
