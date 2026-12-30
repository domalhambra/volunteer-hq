import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook, withSetupForms } from '../fixtures/workbook';
import { controls, elements } from '../helpers/html';
import { COLLECTING_ID } from '../../src/lib/schedule/collecting';
import { eventFor, outcome } from '../helpers/event';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken } from '../../src/lib/server/app/tokens';
import { placePerson, takeSpots } from '../../src/lib/server/app/book';
import { saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { dayRows } from '../../src/lib/schedule/ownLink';
import type { PublicShift } from '../../src/lib/server/app/volunteer';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { sheetsHolding, shown } from '../helpers/fakeSheets';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
import * as own from '../../src/routes/(public)/v/[token]/+page.server';
import ownPage from '../../src/routes/(public)/v/[token]/+page.svelte';
import SheetsStep from '../../src/lib/components/SheetsStep.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
const ZONE = 'America/New_York';
const BLAKE = 'email:blake@example.org';
const DEVON = 'email:devon@example.org';
const MARKET_THU = 'shift:place:example market:2025-12-04:09:00-12:00';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const MARKET_NEXT = 'shift:place:example market:2025-12-11:09:00-12:00';
const LIBRARY_NEXT = 'shift:place:sample library:2025-12-11:19:30-20:30';
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
const primaries = (body: string) => (body.match(/class="[^"]*\bkey-primary\b/g) ?? []).length;

let db: Db;
let orgId: string;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db, makeWorkbook());
	await moveOver(db, orgId, new Date());
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const ev = (token: string, path: string, form?: Record<string, string | string[]>) => eventFor(db, orgId, { params: { token }, path, form, signedOut: true });
type Data = {
	screen: 'cal' | 'sheets' | 'check' | 'done';
	selected: string | null;
	selectedWords: string | null;
	sheetOpen: boolean;
	picks: { shifts: string[]; step: string; sheets: unknown; swap: string | null; day: string | null };
	steps: string[];
	tray: { key: string }[];
	rows: { key: string; kind: string; priority: boolean }[];
	booked: { key: string }[];
	countError: string | null;
	sheetsError: string | null;
};
const load = async (token: string, query = '') => (await own.load((await ev(token, `/v/${token}${query}`)) as never)) as unknown as Data;
const page = async (token: string, query = '') => {
	const data = await load(token, query);
	const out = render(ownPage as never, { props: { data, form: null } as never });
	return { data, body: out.body, head: out.head };
};
const book = async (token: string, form: Record<string, string | string[]>) => outcome(async () => own.actions.book((await ev(token, `/v/${token}`, form)) as never));
const counts = async () => ({
	bookings: (await db.select().from(schema.booking)).length,
	plans: (await db.select().from(schema.sheet_plan)).length,
	changes: (await db.select().from(schema.change)).length
});
const bookingOf = async (personKey: string, shiftKey: string) =>
	(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey))))[0];
const locationOf = (r: { thrown?: unknown }) => new URL((r.thrown as { location: string }).location, 'http://x');
/** A value as the page writes it in a link (URLSearchParams: a space is +). */
const enc = (v: string) => new URLSearchParams({ v }).toString().slice(2);
const q = (...keys: string[]) => keys.map((k) => `pick=${enc(k)}`).join('&');

describe('the own link: the calendar first', () => {
	test('with no query: the calendar, the line above it, the step bar, and no tray', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { data, body } = await page(token);
		expect(data.screen).toBe('cal');
		expect(data.tray).toEqual([]);
		const t = text(body);
		expect(t).toContain("Pick a day you're available on the calendar to see shifts.");
		expect(t).toContain('Book a shift');
		expect(t).toContain('Pick shifts');
		expect(t).not.toContain('Not booked yet');
		expect(body).toMatch(/class="cal[ "]/);
		// Tell us when you are free, the checkbox list, and the Weekdays/Weekends filter are gone.
		for (const gone of ['Tell us when you are free', 'Showing ', 'Sign me up for the shifts I checked', 'Show more days', 'Part of town', 'Weekdays', 'Weekends', 'All days', 'Priority places only']) expect(t).not.toContain(gone);
		expect(body).not.toContain('/free/');
		expect(t).toContain('Time of day Any Morning Afternoon Evening');
		expect(primaries(body)).toBeLessThanOrEqual(1);
	});

	test('a second pick in the query is ignored so only one shift is picked, with its card, date tile, remove link and Continue booking', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { data, body } = await page(token, `?${q(PLAZA_FRI, MARKET_NEXT)}`);
		expect(data.tray.map((x) => x.key)).toEqual([PLAZA_FRI]);
		const t = text(body);
		expect(t).toContain('1 shift picked');
		expect(t).toContain('Not booked yet. Next, tell us if you need sheets.');
		const trayHtml = body.match(/<section class="pick-tray[^"]*"[\s\S]*?<\/section>/)?.[0] ?? '';
		expect(trayHtml).toContain('aria-label="Friday, December 5th"');
		expect(trayHtml).toContain('datetime="2025-12-05"');
		expect(trayHtml).toMatch(/<p class="shift-time[^"]*">11 am to 2 pm<\/p>/);
		expect(trayHtml).toMatch(/<p class="shift-place[^"]*">Test Plaza<\/p>/);
		const remove = controls(trayHtml).find((c) => c.attrs.class?.includes('remove'));
		expect(remove?.text).toBe('Never mind, remove this shift (Friday, December 5th, 11 am to 2 pm)');
		expect(remove?.attrs.href).toBe(`/v/${token}`);
		expect(remove?.attrs['data-sveltekit-reset']).toBe('false');
		expect(controls(body).some((c) => c.text === 'Continue booking')).toBe(true);
		expect(controls(body).some((c) => c.text === 'Next: sheets')).toBe(false);
		expect(controls(body).some((c) => c.text === 'Finish your booking')).toBe(false);
		expect(primaries(body)).toBe(1);
	});

	test('P-3: Pick this shift links to the picked-shifts box (the phone sheet to the row), target row has id and tabindex=-1 when picked, and day panel does not block fragment scroll', async () => {
		const token = await personToken(db, orgId, DEVON);
		const anchor = `pick-${encodeURIComponent(PLAZA_FRI)}`;
		// SvelteKit decodes the #fragment before looking up the row, and browsers try it decoded too, so the id is the plain key.
		const rowId = `pick-${PLAZA_FRI}`;
		const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const before = await page(token, '?day=2025-12-05');
		const openRow = (before.data.rows as unknown as { key: string; pickHref: string }[]).find((r) => r.key === PLAZA_FRI)!;
		// 2026-12-14 (Dom): on a computer a pick lands on the picked-shifts box and its Continue booking key, not the row.
		expect(openRow.pickHref).toMatch(/#pick-tray$/);
		// Day panel section itself does not keep scroll, so picking lands on the anchor.
		expect(before.body).not.toMatch(/<section class="paper panel day"[^>]*data-sveltekit-(noscroll|reset)/);
		// Desktop and phone sheet carry distinct ids and anchors so ids never collide.
		expect(decodeURIComponent(anchor)).toBe(rowId);
		expect(before.body).toContain(`id="${rowId}"`);
		expect(before.body).toContain(`id="sheet-${rowId}"`);
		expect(before.body).toContain('#pick-tray"');
		expect(before.body).toContain(`#sheet-${anchor}"`);
		const after = await page(token, `?${q(PLAZA_FRI)}&day=2025-12-05`);
		expect(after.body).toMatch(new RegExp(`<li[^>]*id="${esc(rowId)}"[^>]*tabindex="-1"`));
		expect(after.body).toMatch(new RegExp(`<li[^>]*id="sheet-${esc(rowId)}"[^>]*tabindex="-1"`));
		expect(after.body).toMatch(/<section class="pick-tray[^"]*" id="pick-tray" tabindex="-1"/);
	});

	test('P-5: when a shift is picked, Continue booking is the single primary even when a report and I got them are due', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		// Past shift -> report due; delivery due today -> I got them due.
		const pastKey = 'shift:place:test plaza:2025-12-01:09:00-11:00';
		await db.insert(schema.shift).values({ org_id: orgId, source_key: pastKey, source_row: 97, place_key: 'place:test plaza', date: '2025-12-01', start_time: '09:00', end_time: '11:00', spots: 2 });
		await db.insert(schema.booking).values({ org_id: orgId, source_key: 'booking:past-devon', source_row: 97, shift_key: pastKey, person_key: DEVON, state: 'confirmed' });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: DEVON, runner: 'Casey Placeholder', runner_key: 'email:casey@example.org', date: '2025-12-02', sheets: 5 });
		const token = await personToken(db, orgId, DEVON);
		// Without a pick: report button is primary, I got them is non-primary.
		const unpicked = await page(token);
		expect(primaries(unpicked.body)).toBe(1);
		expect(controls(unpicked.body).find((c) => c.text === 'Return sheets')?.attrs.class).toContain('key-primary');
		expect(controls(unpicked.body).find((c) => c.text === 'I got them')?.attrs.class).not.toContain('key-primary');
		// With a pick: tray Next: sheets takes primary; report and I got them drop to non-primary.
		const picked = await page(token, `?${q(PLAZA_FRI)}`);
		expect(primaries(picked.body)).toBe(1);
		expect(controls(picked.body).find((c) => c.text === 'Continue booking')?.attrs.class).toContain('key-primary');
		expect(controls(picked.body).find((c) => c.text === 'Return sheets')?.attrs.class).not.toContain('key-primary');
		expect(controls(picked.body).find((c) => c.text === 'I got them')?.attrs.class).not.toContain('key-primary');
	});

	test('with no day asked, the first open day shows under the calendar for phones, from the sheet copy, with no sheet open (Dom, 2026-12-17)', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { data, body } = await page(token);
		expect(data.selected).toBeTruthy();
		expect(data.sheetOpen).toBe(false);
		expect(body).not.toMatch(/role="dialog" aria-label="Shifts on /);
		const phone = body.slice(body.indexOf('<div class="day-phone'));
		expect(body).toContain('<div class="day-phone');
		expect(phone).toContain(`aria-label="Shifts on ${data.selectedWords}"`);
		expect(phone).toContain('id="sheet-pick-');
		expect(text(phone)).toContain('None of these work?');
		// One copy of each row id: the side copy uses pick-, the phone copy sheet-pick-.
		const ids = [...body.matchAll(/id="((?:sheet-)?pick-[^"]+)"/g)].map((m) => m[1]);
		expect(new Set(ids).size).toBe(ids.length);
		const { body: open } = await page(token, `?day=${data.selected}`);
		expect(open).not.toContain('<div class="day-phone');
	});
	test('with a day open the tray under the sheet is marked hidden on a phone, and the sheet renders the tray card and is not modal (final review M7, D10)', async () => {
		const token = await personToken(db, orgId, DEVON);
		const shut = (await page(token, `?${q(PLAZA_FRI)}`)).body;
		expect(shut).not.toContain('under-sheet');
		const { body } = await page(token, `?${q(PLAZA_FRI)}&day=2025-12-05`);
		expect(body).toMatch(/class="side[^"]*under-sheet/);
		expect(body).toMatch(/role="dialog" aria-label="Shifts on /);
		expect(body).not.toContain('aria-modal');
		// The side column renders the D10 pick-tray card with its date tile and remove link; the phone sheet renders
		// the short tray pinned to the bottom of the screen (B14 and B21, 2026-12-12), with Continue booking.
		const trays = body.match(/<section class="pick-tray[^"]*"[\s\S]*?<\/section>/g) ?? [];
		expect(trays).toHaveLength(2);
		const pinned = trays.filter((t) => t.startsWith('<section class="pick-tray pinned'));
		expect(pinned).toHaveLength(1);
		expect(text(pinned[0])).toContain('1 shift picked Friday, December 5th, 11 am to 2 pm, Test Plaza. Not booked yet.');
		expect(controls(pinned[0]).map((c) => c.text)).toEqual(['Continue booking']);
		// The pinned tray comes after the day panel in the sheet: without script it still sits at the end of the list.
		const sheet = body.slice(body.indexOf('role="dialog" aria-label="Shifts on '));
		expect(sheet.indexOf('pick-tray pinned')).toBeGreaterThan(sheet.indexOf('class="paper panel day"'));
		for (const trayHtml of trays.filter((t) => !pinned.includes(t))) {
			expect(trayHtml).toContain('aria-label="Friday, December 5th"');
			expect(trayHtml).toMatch(/<p class="shift-time[^"]*">11 am to 2 pm<\/p>/);
			expect(trayHtml).toMatch(/<p class="shift-place[^"]*">Test Plaza<\/p>/);
			const remove = controls(trayHtml).find((c) => c.attrs.class?.includes('remove'));
			expect(remove?.attrs.href).toBe(`/v/${token}?day=2025-12-05`);
			expect(remove?.attrs['data-sveltekit-reset']).toBe('false');
		}
	});

	test('a pick that is not open, or repeated, is dropped', async () => {
		const token = await personToken(db, orgId, DEVON);
		const data = await load(token, `?${q(PLAZA_FRI, PLAZA_FRI, 'shift:nope')}`);
		expect(data.picks.shifts).toEqual([PLAZA_FRI]);
	});

	test('a day shows its shifts as rows: open, picked, and the same time as a pick', async () => {
		const token = await personToken(db, orgId, DEVON);
		const data = await load(token, `?${q(PLAZA_FRI)}&day=2025-12-05`);
		const kinds = Object.fromEntries(data.rows.map((r) => [r.key, r.kind]));
		expect(kinds[PLAZA_FRI]).toBe('picked');
		const { body } = await page(token, `?${q(PLAZA_FRI)}&day=2025-12-05`);
		// The phone sheet: a dialog with Close back to the calendar, without the day.
		expect(body).toContain('role="dialog"');
		expect(body).toContain(`href="/v/${token}?${q(PLAZA_FRI)}"`);
	});

	test('a bad day or swap is dropped without a word', async () => {
		const token = await personToken(db, orgId, DEVON);
		const data = await load(token, `?day=tomorrow&swap=booking:not-mine`);
		expect(data.picks).toMatchObject({ day: null, swap: null });
	});

	test('a GET never writes, whatever the query says', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		const before = await counts();
		for (const query of ['', `?${q(PLAZA_FRI)}`, `?${q(PLAZA_FRI, MARKET_NEXT)}&step=sheets&want=need`, `?${q(PLAZA_FRI)}&step=check&n=3&how=pickup`, `?${q(PLAZA_FRI)}&step=check&have=1`])
			await page(token, query);
		expect(await counts()).toEqual(before);
	});
});

describe('the own link: steps', () => {
	beforeEach(async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
	});

	test('a person with no sheets has the Sheets step; Check and book without an answer falls back to Sheets', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { data, body } = await page(token, `?${q(PLAZA_FRI)}&step=check`);
		// No sheets choice yet: "I already have sheets" books from here, so Check and book is not a step until "I need sheets" (S2-9).
		expect(data.steps).toEqual(['pick', 'sheets']);
		expect(data.picks.step).toBe('sheets');
		expect(data.screen).toBe('sheets');
		const t = text(body);
		expect(t).toContain('Use only the official sheets we give you, or use a printer that can print 8½ × 14.');
		expect(t).not.toContain('Signatures are collected on official petition sheets');
		expect(t).toContain("Whenever you need more sheets, go to your Volunteer Scheduling Page and tap 'Get sheets without picking a shift'.");
		expect(t).toContain('Do you have petition sheets?');
		expect(body).toMatch(/<h2 id="sheets-have"[^>]*>Do you have petition sheets\?<\/h2>/);
		expect(body).toMatch(/role="group" aria-labelledby="sheets-have"/);
		expect(t).toContain('I need sheets');
		expect(t).toContain('I already have sheets');
		expect(t).toContain("Tapping 'I already have sheets' books your shift right away.");
		expect(body.indexOf('I already have sheets')).toBeLessThan(body.indexOf("Tapping 'I already have sheets' books your shift right away."));
		expect(t).not.toContain('Each sheet has 10 signature rows');
	});

	test('P-7 & P-8: SheetsStep uses plural copy for several shifts and quotes the own-time button word for word', async () => {
		const multi = render(SheetsStep as never, {
			props: {
				action: '/v/test',
				shifts: [PLAZA_FRI, MARKET_NEXT],
				want: null,
				buddy: { answer: null },
				backHref: '/v/test',
				typed: { n: '', how: '' }
			} as never
		}).body;
		const multiText = text(multi);
		expect(multiText).toContain("Whenever you need more sheets, go to your Volunteer Scheduling Page and tap 'Get sheets without picking a shift'.");
		expect(multiText).toContain("Tapping 'I already have sheets' books your shifts right away.");
		// Drift guard: compare the quoted button text from SheetsStep against the live button on +page.svelte.
		const quoted = multiText.match(/tap '([^']+)'\./)?.[1];
		expect(quoted).toBe('Get sheets without picking a shift');
		await db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		const live = await page(token);
		const liveBtn = controls(live.body).find((c) => c.attrs.href === `/v/${token}/request`);
		expect(liveBtn?.text).toBe(quoted);
	});

	test('I need sheets asks the count and how, with 4 in grey', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { body } = await page(token, `?${q(PLAZA_FRI)}&step=sheets&want=need`);
		const t = text(body);
		expect(t).toContain('Each sheet has 10 signature rows. How many sheets would you like?');
		expect(t).toContain('Most people take 3 to 5 sheets.');
		expect(t).toContain('I can pick them up');
		expect(t).toContain("I can pick them up We'll message you soon with where and when.");
		expect(t).not.toContain("We'll figure out who you can get them from.");
		expect(t).toContain('I will need them dropped off');
		expect(t).toContain("I will need them dropped off We'll message you soon.");
		expect(t).not.toContain("You'll hear from us soon to schedule pickup or drop-off.");
		// No example number in the box: a grey 4 read as an answer, so Next looked dead (Dennis, 2026-12-12).
		// B4 (2026-12-12): the browser's own check is off, so Next always reaches the server, which says what is missing under the box.
		expect(body).not.toMatch(/<input[^>]*name="n"[^>]*\srequired/);
		expect(body).toMatch(/<input[^>]*name="n"[^>]*aria-required="true"/);
		expect(body).toMatch(/<form[^>]*class="sheets[^"]*"[^>]*novalidate/);
		expect(text(body)).not.toContain('How many sheets? Type a number.');
		expect(body).not.toMatch(/<input[^>]*name="n"[^>]*placeholder=/);
		expect(body).not.toMatch(/<input[^>]*name="n"[^>]*value="[45]"/);
		// With the questions open the form posts, so a drop-off note never rides in the address (2026-12-11).
		expect(body).toContain('method="POST" action="?/sheets"');
		expect(primaries(body)).toBe(1);
	});

	test('a count over 500 is no answer: the count question shows again', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { data, body } = await page(token, `?${q(PLAZA_FRI)}&step=check&n=501&how=pickup&want=need`);
		expect(data.picks.step).toBe('sheets');
		expect(text(body)).toContain('How many sheets? Type a number.');
	});

	test('B4: Next with the count box empty says "How many sheets? Type a number." under the box, from the server', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { data, body } = await page(token, `?${q(PLAZA_FRI)}&step=check&n=&how=pickup&want=need`);
		expect(data.picks.step).toBe('sheets');
		expect(data.countError).toBe('How many sheets? Type a number.');
		expect(data.sheetsError).toBeNull();
		// Under the box: the message follows the input and the input points to it.
		const input = body.indexOf('name="n"');
		const err = body.indexOf('How many sheets? Type a number.');
		expect(err).toBeGreaterThan(input);
		expect(err).toBeLessThan(body.indexOf('How do you want to get them?'));
		expect(body).toMatch(/<input[^>]*aria-invalid="true"[^>]*aria-describedby="need-hint need-err"|<input[^>]*aria-describedby="need-hint need-err"[^>]*aria-invalid="true"/);
		expect(body).toContain('id="need-err"');
		// A count with no way still says so below the choices.
		const noWay = await page(token, `?${q(PLAZA_FRI)}&step=check&n=3&want=need`);
		expect(noWay.data.countError).toBeNull();
		expect(text(noWay.body)).toContain('Pick how you want to get them.');
	});

	test('I already have sheets is a POST to Book, not a link (S2-9)', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { body } = await page(token, `?${q(PLAZA_FRI)}&step=sheets`);
		expect(body).not.toContain('have=1');
		const have = controls(body).find((c) => c.text === 'I already have sheets');
		expect(have?.tag).toBe('button');
		expect(have?.attrs).toMatchObject({ formmethod: 'POST', formaction: '?/book', name: 'have', value: '1' });
		// An old Check and book address with have=1 still shows Check and book, and books nothing on its own.
		const check = await page(token, `?${q(PLAZA_FRI)}&step=check&have=1`);
		expect(check.data.screen).toBe('check');
		const t = text(check.body);
		expect(t).toContain('Book this shift');
		expect(t).toContain('You already have sheets.');
		expect(primaries(check.body)).toBe(1);
	});

	test('a person with sheets on record sees the Sheets step with what they hold and I already have sheets as primary', async () => {
		await db.insert(schema.handoff).values({ org_id: orgId, source_key: 'h1', source_row: 2, person_key: DEVON, date: '2025-11-20', what_happened: 'Blank sheets delivered', sheets: 10 });
		const token = await personToken(db, orgId, DEVON);
		const { data, body } = await page(token, `?${q(PLAZA_FRI)}&step=sheets`);
		expect(data.steps).toEqual(['pick', 'sheets']);
		expect(data.screen).toBe('sheets');
		const t = text(body);
		expect(t).toContain('You have 10 sheets from Thu, Nov 20.');
		const have = controls(body).find((c) => c.text === 'I already have sheets');
		const need = controls(body).find((c) => c.text === 'I need sheets');
		expect(have?.attrs.class).toContain('key-primary');
		expect(need?.attrs.class).toContain('key-action');
		expect(need?.attrs.class).not.toContain('key-primary');
		expect(primaries(body)).toBe(1);
		// Navigating directly to step=check with no answer falls back to the Sheets step.
		const fallback = await load(token, `?${q(PLAZA_FRI)}&step=check`);
		expect(fallback.screen).toBe('sheets');
	});

	test('a holder printing their own or with an assigned runner sees that line and I already have sheets as primary', async () => {
		await db.update(schema.org).set({ print_own: true }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, ZONE, { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		const bookingKey = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		expect(await saveSheetPlan(db, orgId, 'x', [bookingKey], { has: 'print', sheets: null, deliverTo: null, wantBy: null, pickupAt: null })).toMatchObject({ ok: true });
		const printPage = await page(token, `?${q(MARKET_NEXT)}&step=sheets`);
		expect(text(printPage.body)).toContain('You print your own: bring them all back after, used or not.');
		expect(controls(printPage.body).find((c) => c.text === 'I already have sheets')?.attrs.class).toContain('key-primary');
		expect(primaries(printPage.body)).toBe(1);

		await saveSheetPlan(db, orgId, 'x', [bookingKey], { has: 'dropoff', sheets: 5, deliverTo: '12 Sample St NE', wantBy: null, pickupAt: null });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: DEVON, runner: 'Blake Sample', runner_key: BLAKE, date: '2025-12-04', sheets: 5, booking_key: bookingKey });
		await db.update(schema.sheet_plan).set({ assigned_at: new Date(), giver_kind: 'runner', giver: BLAKE }).where(eq(schema.sheet_plan.booking_key, bookingKey));
		const runnerPage = await page(token, `?${q(MARKET_NEXT)}&step=sheets`);
		expect(text(runnerPage.body)).toContain('Blake is bringing you sheets.');
		expect(controls(runnerPage.body).find((c) => c.text === 'I already have sheets')?.attrs.class).toContain('key-primary');
		expect(primaries(runnerPage.body)).toBe(1);
	});

	test('a holder pressing I need sheets gets the normal count and way questions with Next as the single primary', async () => {
		await db.insert(schema.handoff).values({ org_id: orgId, source_key: 'h1', source_row: 2, person_key: DEVON, date: '2025-11-20', what_happened: 'Blank sheets delivered', sheets: 10 });
		const token = await personToken(db, orgId, DEVON);
		const { data, body } = await page(token, `?${q(PLAZA_FRI)}&step=sheets&want=need`);
		expect(data.steps).toEqual(['pick', 'sheets', 'check']);
		expect(text(body)).toContain('You have 10 sheets from Thu, Nov 20.');
		expect(text(body)).toContain('Each sheet has 10 signature rows. How many sheets would you like?');
		expect(primaries(body)).toBe(1);
		expect(controls(body).filter((c) => c.text === 'Next' && !c.attrs['aria-hidden'])[0]?.attrs.class).toContain('key-primary');
		expect(controls(body).find((c) => c.text === 'I already have sheets')?.attrs.class).not.toContain('key-primary');
		const r = await book(token, { pick: [PLAZA_FRI], n: '4', how: 'dropoff' });
		expect(locationOf(r).searchParams.getAll('done')).toEqual([PLAZA_FRI]);
		const b = await bookingOf(DEVON, PLAZA_FRI);
		const [plan] = await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, b.source_key));
		expect(plan).toMatchObject({ has: 'dropoff', sheets: 4 });
		expect(await db.select().from(schema.sheet_request).where(eq(schema.sheet_request.person_key, DEVON))).toHaveLength(1);
	});

	test('a non-holder sees the Sheets step unchanged: no held line and neither choice primary', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { body } = await page(token, `?${q(PLAZA_FRI)}&step=sheets`);
		expect(body).not.toContain('class="held');
		expect(primaries(body)).toBe(0);
		expect(body.indexOf('I need sheets')).toBeLessThan(body.indexOf('I already have sheets'));
		expect(controls(body).find((c) => c.text === 'I need sheets')?.attrs.class).toContain('key-action');
		expect(controls(body).find((c) => c.text === 'I already have sheets')?.attrs.class).toContain('key-action');
	});

	test('with the petition off there is no Sheets step', async () => {
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		expect((await load(token, `?${q(PLAZA_FRI)}`)).steps).toEqual(['pick', 'check']);
	});
});

describe('the own link: Book', () => {
	test('Book books one pick, goes to the Booked screen, and Book your next shift lets them book a second', async () => {
		const token = await personToken(db, orgId, DEVON);
		const r = await book(token, { pick: [PLAZA_FRI] });
		expect(r.thrown).toMatchObject({ status: 303 });
		const to = locationOf(r);
		expect(to.pathname).toBe(`/v/${token}`);
		expect(to.searchParams.getAll('done')).toEqual([PLAZA_FRI]);
		expect((await bookingOf(DEVON, PLAZA_FRI)).state).toBe('booked');
		const { data, body } = await page(token, to.search);
		expect(data.screen).toBe('done');
		expect(data.booked.map((b) => b.key)).toEqual([PLAZA_FRI]);
		const t = text(body);
		expect(t).toContain('Book your next shift');
		expect(t).toContain('Test Plaza');
		expect(primaries(body)).toBe(1);
		// Book your next shift takes them back to the calendar itself, not the page's top (B12), after the bold line (B11).
		expect(controls(body).find((c) => c.text === 'Book your next shift')?.attrs.href).toBe(`/v/${token}#open-spots`);
		expect(body).toMatch(/<p class="done-line[^"]*">You are done booking this shift\. If you wish, you can book an additional shift\.<\/p>/);
		expect(body.indexOf('You are done booking this shift.')).toBeLessThan(body.indexOf('Book your next shift'));
		expect(t).toContain("You're booked, Devon");
		const r2 = await book(token, { pick: [MARKET_NEXT] });
		expect(locationOf(r2).searchParams.getAll('done')).toEqual([MARKET_NEXT]);
		expect((await bookingOf(DEVON, MARKET_NEXT)).state).toBe('booked');
	});

	test('Book saves the sheets answer on each new booking', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], n: '3', how: 'pickup' });
		await book(token, { pick: [MARKET_NEXT], n: '3', how: 'pickup' });
		for (const k of [PLAZA_FRI, MARKET_NEXT]) {
			const b = await bookingOf(DEVON, k);
			const [plan] = await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, b.source_key));
			expect(plan).toMatchObject({ has: 'pickup', sheets: 3 });
		}
	});

	test('Book with the sheets question unanswered goes back to it and books nothing', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		const r = await book(token, { pick: [PLAZA_FRI] });
		expect(locationOf(r).searchParams.get('step')).toBe('sheets');
		expect(await bookingOf(DEVON, PLAZA_FRI)).toBeUndefined();
	});

	test('someone who already holds sheets presses I already have sheets and the new booking says Has sheets', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], have: '1' });
		const r = await book(token, { pick: [MARKET_NEXT], have: '1' });
		expect(locationOf(r).searchParams.getAll('done')).toEqual([MARKET_NEXT]);
		const b = await bookingOf(DEVON, MARKET_NEXT);
		const [plan] = await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, b.source_key));
		expect(plan).toMatchObject({ has: 'have' });
		const first = await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, (await bookingOf(DEVON, PLAZA_FRI)).source_key));
		expect(plan.stack_id).toBe(first[0].stack_id);
	});

	test('pressing I already have sheets as a holder books identically to the old skipped path (same plan, stack, no Sheet log row or delivery request)', async () => {
		const pickPlan = (p: typeof schema.sheet_plan.$inferSelect) => ({
			has: p.has,
			sheets: p.sheets,
			deliver_to: p.deliver_to,
			want_by: p.want_by,
			pickup_at: p.pickup_at,
			return_how: p.return_how,
			return_where: p.return_where,
			answered_by: p.answered_by
		});

		// 1. Moved group: holder via handoff + prior booking
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		await db.insert(schema.handoff).values({ org_id: orgId, source_key: 'h-par', source_row: 2, person_key: DEVON, date: '2025-11-20', what_happened: 'Blank sheets delivered', sheets: 5 });
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], have: '1' });
		await book(token, { pick: [MARKET_NEXT], have: '1' });
		const newBooking = await bookingOf(DEVON, MARKET_NEXT);
		const [newPlan] = await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, newBooking.source_key));
		const [firstPlan] = await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, (await bookingOf(DEVON, PLAZA_FRI)).source_key));
		const newReqs = await db.select().from(schema.sheet_request).where(eq(schema.sheet_request.person_key, DEVON));
		const newRuns = await db.select().from(schema.sheet_run).where(eq(schema.sheet_run.person_key, DEVON));

		// Compare against a fresh DB running the old skipped path (`takeSpots` with `{ have: true }`).
		const oldDb = await testDb();
		const oldOrgId = await seededGroup(oldDb, makeWorkbook());
		await moveOver(oldDb, oldOrgId, new Date());
		await oldDb.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, oldOrgId));
		await oldDb.insert(schema.handoff).values({ org_id: oldOrgId, source_key: 'h-par', source_row: 2, person_key: DEVON, date: '2025-11-20', what_happened: 'Blank sheets delivered', sheets: 5 });
		await takeSpots(oldDb, oldOrgId, ZONE, { personKey: DEVON, shiftKeys: [PLAZA_FRI], sheets: { have: true }, by: `volunteer:${DEVON}` });
		await takeSpots(oldDb, oldOrgId, ZONE, { personKey: DEVON, shiftKeys: [MARKET_NEXT], sheets: { have: true }, by: `volunteer:${DEVON}` });
		const [oldBooking] = await oldDb.select().from(schema.booking).where(and(eq(schema.booking.person_key, DEVON), eq(schema.booking.shift_key, MARKET_NEXT)));
		const [oldPlan] = await oldDb.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, oldBooking.source_key));
		const [oldFirstPlan] = await oldDb.select().from(schema.sheet_plan).where(and(eq(schema.sheet_plan.person_key, DEVON), eq(schema.sheet_plan.has, 'have')));

		expect(pickPlan(newPlan)).toEqual(pickPlan(oldPlan));
		expect(newPlan.stack_id).toBe(firstPlan.stack_id);
		expect(oldPlan.stack_id).toBe(oldFirstPlan.stack_id);
		expect(newReqs).toEqual([]);
		expect(newRuns).toEqual([]);

		// 2. Synced group: holder via handoff, books with I already have sheets -> Confirmed with sheets, no Sheet log row.
		const wb = syncedWorkbook();
		const syncDb = await testDb();
		held.db = syncDb;
		const syncOrg = await seededGroup(syncDb, shown(wb, syncedCompute));
		await syncDb.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, syncOrg));
		sheetsHolding(wb, syncedCompute);
		await syncDb.insert(schema.handoff).values({ org_id: syncOrg, source_key: 'h-sync', source_row: 2, person_key: DEVON, date: '2025-11-20', what_happened: 'Blank sheets delivered', sheets: 5 });
		const syncToken = await personToken(syncDb, syncOrg, DEVON);
		const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';
		await outcome(async () => own.actions.book((await eventFor(syncDb, syncOrg, { params: { token: syncToken }, path: `/v/${syncToken}`, form: { pick: [PLAZA_EARLY], have: '1' }, signedOut: true })) as never));
		const writes = await syncDb.select().from(schema.sheet_write);
		expect(writes.filter((w) => w.tab === 'Sheet log')).toEqual([]);
		expect(writes.filter((w) => w.tab === 'Shifts')).toHaveLength(1);
		expect(writes[0].cells.Status).toBe('Confirmed with sheets');
	});

	test('a double press says the shifts are already booked, never not open', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI] });
		const again = await book(token, { pick: [PLAZA_FRI] });
		const to = locationOf(again);
		expect(to.searchParams.getAll('done')).toEqual([PLAZA_FRI]);
		const t = text((await page(token, to.search)).body);
		// B13 (2026-12-12): only that it is already booked, never "You're booked" as well.
		expect(t).toContain('This shift is already booked');
		expect(t).not.toContain("You're booked");
		expect(t).not.toContain('not open any more');
	});
	// A pick that filled up: tests/routes/personLinks.test.ts.
});

describe('the own link: Your shifts and what is kept', () => {
	test('a booking shows with Change to a different shift and I can\'t make it; the area says Book an additional shift', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const { body } = await page(token);
		const t = text(body);
		expect(t).toContain('Your shifts');
		expect(t).toContain('Change to a different shift');
		expect(t).not.toContain('Change to another shift');
		expect(t).toContain("I can't make it");
		expect(t).toContain('Book an additional shift');
		expect(t).not.toContain('Book more shifts');
		// B8 (2026-12-12): Going with a friend? is gone, with its action.
		expect(body).not.toContain('Going with a friend');
		expect(body).not.toContain('?/friend');
		const key = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		expect(body).toContain(`href="/v/${token}?swap=${enc(key)}"`);
	});

	test('changing a shift: Pick your new shift, swap prompt on plate and keys, and a pick goes straight to Check and book', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const key = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		const { body } = await page(token, `?swap=${encodeURIComponent(key)}&day=2025-12-11`);
		const t = text(body);
		expect(t).toContain('Pick your new shift');
		expect(t).toContain('shift stays yours until you book the new one.');
		expect(t).toContain('Press a time to pick it instead.');
		expect(t).toContain('Pick this one instead: Example Market,');
		expect(body).toContain(`?pick=${enc(MARKET_NEXT)}&amp;step=check&amp;swap=${enc(key)}`);
	});

	test('a synced group: no Change to another shift, and book-first: no Onboarding form gate on the booking area', async () => {
		db = await testDb();
		held.db = db;
		orgId = await seededGroup(db, withSetupForms(makeWorkbook(), ['Blake Sample']));
		await db.update(schema.org).set({ mode: 'synced', setup_form_url: 'https://forms.example.org/setup' }).where(eq(schema.org.id, orgId));
		const blake = text((await page(await personToken(db, orgId, BLAKE))).body);
		expect(blake).not.toContain('Change to a different shift');
		// Devon has no Onboarding form on file and still sees the calendar (2026-12-08).
		const devon = await page(await personToken(db, orgId, DEVON));
		expect(text(devon.body)).not.toContain('Fill in the volunteer sign-up form first.');
		expect(devon.body).toContain('id="open-spots"');
		expect(devon.body).toMatch(/class="cal[ "-]/);
	});
});

describe('the status tag (A5)', () => {
	test('a "have" answer counts for the person: both cards read in hand, and the Booked screen carries the tag', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], have: '1' });
		await book(token, { pick: [MARKET_NEXT], have: '1' });
		const { body } = await page(token);
		// A booked card shows only its sheets tag (no "Booked" state word).
		const cards = body.split('<li').filter((c) => c.includes('class="tag sheets'));
		const plaza = cards.find((c) => c.includes('Test Plaza'))!;
		const market = cards.find((c) => c.includes('Example Market'))!;
		expect(text(plaza)).toContain('Booked, sheets in hand');
		expect(text(market)).toContain('Booked, sheets in hand');
		expect(text(body)).not.toContain('We will contact you to make sure you have sheets');
		// A label only: no button of its own.
		expect(body).not.toMatch(/<(a|button)[^>]*>\s*Booked, sheets/);
		const done = await page(token, `?done=${enc(MARKET_NEXT)}`);
		expect(text(done.body)).toContain('Booked, sheets in hand');
	});

	test('a shift needing sheets stays Tentative beside a later "have" booking (R-e)', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], n: '3', how: 'pickup' });
		await book(token, { pick: [MARKET_NEXT], have: '1' });
		const { body } = await page(token);
		const cards = body.split('<li').filter((c) => c.includes('class="tag sheets'));
		const plaza = cards.find((c) => c.includes('Test Plaza'))!;
		const market = cards.find((c) => c.includes('Example Market'))!;
		expect(text(plaza)).toContain('We will contact you to make sure you have sheets.');
		expect(text(plaza)).not.toContain('Booked, sheets in hand');
		expect(text(market)).toContain('Booked, sheets in hand');
		const done = await page(token, `?done=${enc(PLAZA_FRI)}`);
		expect(text(done.body)).toContain('We will contact you to make sure you have sheets.');
	});

	test('a cancelled "have" booking does not treat them as holding sheets or tag a new booking as sheets in hand', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], have: '1' });
		await db.update(schema.booking).set({ state: 'cancelled' }).where(eq(schema.booking.person_key, DEVON));
		// Booking the next shift shows the Sheets step with no held-sheets line and neither choice primary.
		const picked = await page(token, `?pick=${enc(MARKET_NEXT)}&step=check`);
		expect(text(picked.body)).toContain('I need sheets');
		expect(picked.body).not.toContain('class="held');
		// An organizer-placed booking with no plan of its own stays Tentative (the cancelled "have" does not carry over).
		await placePerson(db, orgId, ZONE, { personKey: DEVON, shiftKey: MARKET_NEXT, source: 'organizer', by: 'x' });
		const t = text((await page(token)).body);
		expect(t).toContain('We will contact you to make sure you have sheets.');
		expect(t).not.toContain('Booked, sheets in hand');
	});

	test('a booking with no plan of its own reads in hand when the person said have on another booking', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, ZONE, { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		await book(token, { pick: [MARKET_NEXT], have: '1' });
		const t = text((await page(token)).body);
		expect(t.match(/Booked, sheets in hand/g)).toHaveLength(2);
		expect(t).not.toContain('We will contact you to make sure you have sheets');
	});

	test('one done delivery turns both coming bookings to in hand', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], n: '3', how: 'dropoff' });
		await book(token, { pick: [MARKET_NEXT], n: '3', how: 'dropoff' });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-04', sheets: 3, done_at: new Date() });
		const t = text((await page(token)).body);
		expect(t.match(/Booked, sheets in hand/g)).toHaveLength(2);
		expect(t).not.toContain('We will contact you to make sure you have sheets');
	});

	test('a done delivery turns the tag to in hand; the petition off reads Booked', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [MARKET_NEXT], n: '3', how: 'dropoff' });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-09', sheets: 3, done_at: new Date() });
		expect(text((await page(token)).body)).toContain('Booked, sheets in hand');
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		const off = text((await page(token)).body);
		expect(off).not.toContain('sheets in hand');
		expect(off).not.toContain('We will contact you to make sure you have sheets');
		expect(off).toContain('Booked');
	});
});

describe('fix round 1: sheets answers carried back, double press on a swap, a swap asks Sheets', () => {
	beforeEach(async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
	});
	const devonOnPlaza = async () => {
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, ZONE, { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		return { token, old: (await bookingOf(DEVON, PLAZA_FRI)).source_key };
	};

	test('Back and Change from Check and book carry a valid answer and show no error', async () => {
		const token = await personToken(db, orgId, DEVON);
		const plain = await page(token, `?${q(PLAZA_FRI)}&step=sheets&n=3&how=pickup`);
		expect(plain.body).not.toContain('role="alert"');
		const check = await page(token, `?${q(PLAZA_FRI)}&step=check&n=3&how=pickup`);
		expect(check.data.screen).toBe('check');
		const hrefs = [...check.body.matchAll(/href="([^"]*step=sheets[^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
		expect(hrefs.length).toBeGreaterThanOrEqual(2);
		for (const h of hrefs) {
			const { data, body } = await page(token, h.slice(h.indexOf('?')));
			expect(data.screen).toBe('sheets');
			expect(body).not.toContain('role="alert"');
			expect(text(body)).not.toContain('Pick how you want to get them.');
			expect(text(body)).not.toContain('How many sheets? Type a number.');
		}
	});

	test('the Sheets step suggests 4 in grey, shows N7 drop-off details, and saves instructions through booking', async () => {
		const token = await personToken(db, orgId, DEVON);
		await db.update(schema.person).set({ home_address: null, unit: null, drop_off_instructions: null }).where(eq(schema.person.source_key, DEVON));
		const sheetsNoAddr = await page(token, `?${q(PLAZA_FRI)}&step=sheets&want=need`);
		expect(text(sheetsNoAddr.body)).toContain('Most people take 3 to 5 sheets.');
		expect(sheetsNoAddr.body).not.toMatch(/<input[^>]*name="n"[^>]*placeholder=/);
		expect(sheetsNoAddr.body).not.toMatch(/<input[^>]*name="n"[^>]*value="[45]"/);
		expect(text(sheetsNoAddr.body)).toContain('Drop-off address');
		expect(sheetsNoAddr.body).toContain('name="deliverTo"');
		expect(text(sheetsNoAddr.body)).toContain('Delivery instructions (optional)');
		expect(sheetsNoAddr.body).toContain('placeholder="Gate code, unit number, or where to leave them"');

		const none = await page(token, `?${q(PLAZA_FRI)}&step=check&n=3&how=dropoff`);
		expect(text(none.body)).toContain("3 sheets, you will need them dropped off. Your shift won't be confirmed until someone contacts you to schedule the sheet drop-off.");
		expect(text(none.body)).not.toContain("We don't have your address yet.");
		await db.update(schema.person).set({ home_address: '12 Sample St NE', unit: 'Apt 2', drop_off_instructions: null }).where(eq(schema.person.source_key, DEVON));
		const sheetsWithAddr = await page(token, `?${q(PLAZA_FRI)}&step=sheets&want=need`);
		expect(sheetsWithAddr.body).toContain('value="12 Sample St NE, Apt 2, 20024"');

		// The note itself never rides in the address (tests/routes/dropOffNote.test.ts): Book takes it from its POST body.
		const withAddress = await page(token, `?${q(PLAZA_FRI)}&step=check&n=3&how=dropoff`);
		expect(text(withAddress.body)).toContain("3 sheets, you will need them dropped off. Your shift won't be confirmed until someone contacts you to schedule the sheet drop-off.");
		expect(text(withAddress.body)).not.toContain('We drop them at');
		await book(token, { pick: [PLAZA_FRI], n: '3', how: 'dropoff', instructions: 'Ring twice' });
		const b = await bookingOf(DEVON, PLAZA_FRI);
		const [plan] = await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, b.source_key));
		expect(plan.delivery_instructions).toBe('Ring twice');
		expect((await db.select().from(schema.person).where(eq(schema.person.source_key, DEVON)))[0].drop_off_instructions).toBe('Ring twice');

		const pickup = await page(token, `?${q(MARKET_NEXT)}&step=check&n=3&how=pickup`);
		expect(text(pickup.body)).toContain("3 sheets, you can pick them up. Your shift won't be confirmed until someone contacts you to schedule the sheet pickup.");
	});

	test('a swap for a person with no sheets on record goes to the Sheets step and books with the plan', async () => {
		const { token, old } = await devonOnPlaza();
		const data = await load(token, `?${q(MARKET_NEXT)}&step=check&swap=${enc(old)}`);
		expect(data.steps).toEqual(['pick', 'sheets']);
		expect(data.screen).toBe('sheets');
		// Book without an answer goes back to it.
		const unanswered = await book(token, { pick: MARKET_NEXT, swap: old });
		expect(locationOf(unanswered).searchParams.get('step')).toBe('sheets');
		expect((await bookingOf(DEVON, PLAZA_FRI)).state).toBe('booked');
		const r = await book(token, { pick: MARKET_NEXT, swap: old, n: '2', how: 'dropoff' });
		expect(locationOf(r).searchParams.getAll('done')).toEqual([MARKET_NEXT]);
		expect(await bookingOf(DEVON, PLAZA_FRI)).toMatchObject({ state: 'cancelled', cancel_reason: 'swapped' });
		const b = await bookingOf(DEVON, MARKET_NEXT);
		const [plan] = await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, b.source_key));
		expect(plan).toMatchObject({ has: 'dropoff', sheets: 2 });
	});

	test('a double press of Book on a swap lands on the Booked screen and says already booked', async () => {
		const { token, old } = await devonOnPlaza();
		await book(token, { pick: MARKET_NEXT, swap: old, n: '3', how: 'pickup' });
		// The second press: the old booking is gone, and a stale form may carry no answer.
		for (const form of [{ pick: MARKET_NEXT, swap: old, n: '3', how: 'pickup' }, { pick: MARKET_NEXT, swap: old }] as Record<string, string>[]) {
			const again = await book(token, form);
			const to = locationOf(again);
			expect(to.searchParams.getAll('done')).toEqual([MARKET_NEXT]);
			const { data, body } = await page(token, to.search);
			expect(data.screen).toBe('done');
			expect(text(body)).toContain('This shift is already booked');
			expect(text(body)).not.toContain("You're booked");
		}
	});
});

describe('Add to my calendar and Before your shift dropped (B2, S1-30/31)', () => {
	const bookedPage = async (query = '') => {
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI] });
		const done = `done=${enc(PLAZA_FRI)}`;
		return { token, ...(await page(token, `?${done}${query}`)) };
	};

	test('the Booked screen drops the Before your shift checklist', async () => {
		const { body } = await bookedPage();
		const t = text(body);
		expect(t).not.toContain('Before your shift');
		expect(t).not.toContain('Draft for Dennis to approve');
		expect(t).not.toContain('A black pen.');
		expect(t).not.toContain('Two clipboards, with the campaign QR code on the back.');
		expect(t).not.toContain('\u2014');
	});

	test('Add to Google Calendar is the one primary key, Apple/Outlook downloads the invite file, and Book your next shift waits', async () => {
		const { body, head, data } = await bookedPage();
		const t = text(body);
		expect(t).toContain('Add to Google Calendar');
		expect(t).toContain('Add to Apple or Outlook (downloads invite file)');
		expect(t).toContain('Google Calendar opens in a new tab. Apple or Outlook downloads a calendar invite file you can open to save your shift with a day-before reminder.');
		expect(t).toContain("Our emails come from a JainForDC.com address. Watch for your confirmation and day-before reminder there, and check your spam folder if you don't see them.");
		expect(primaries(body)).toBe(1);
		const googleLink = controls(body).find((c) => c.text === 'Add to Google Calendar');
		expect(googleLink?.tag).toBe('a');
		expect(googleLink?.attrs).toMatchObject({ target: '_blank', rel: 'noopener' });
		expect(googleLink?.attrs.class).toContain('key-primary');
		const gUrl = new URL(googleLink!.attrs.href.replace(/&amp;/g, '&'));
		expect(gUrl.origin + gUrl.pathname).toBe('https://calendar.google.com/calendar/render');
		expect(gUrl.searchParams.get('text')).toBe('Petition shift: Test Plaza');
		expect(gUrl.searchParams.get('dates')).toBe('20251205T160000Z/20251205T190000Z');
		const appleLink = controls(body).find((c) => c.text === 'Add to Apple or Outlook (downloads invite file)');
		expect(appleLink?.attrs.class).toContain('key-action');
		expect(appleLink?.attrs.href).toContain('got=1');
		expect(body).toMatch(/class="key key-action" href="\/v\/[^"]*">(<!---->)?Book your next shift/);
		expect((data as unknown as { got: boolean }).got).toBe(false);
		expect(head).not.toContain('http-equiv="refresh"');
	});

	test('several bookings in done show one Google Calendar button per shift in date order, with day labels and "shifts" wording', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI] });
		await book(token, { pick: [MARKET_NEXT] });
		// Pass done in reverse order to verify date ordering on screen.
		const { body } = await page(token, `?done=${enc(MARKET_NEXT)}&done=${enc(PLAZA_FRI)}`);
		const t = text(body);
		expect(t).toContain('Add Fri Dec 5 to Google Calendar');
		expect(t).toContain('Add Thu Dec 11 to Google Calendar');
		expect(t.indexOf('Add Fri Dec 5 to Google Calendar')).toBeLessThan(t.indexOf('Add Thu Dec 11 to Google Calendar'));
		expect(t).toContain('Add to Apple or Outlook (downloads invite file)');
		expect(t).toContain('Google Calendar opens in a new tab. Apple or Outlook downloads a calendar invite file you can open to save your shifts with a day-before reminder.');
		expect(primaries(body)).toBe(1);
		const googleLinks = controls(body).filter((c) => c.text.startsWith('Add ') && c.text.endsWith('to Google Calendar'));
		expect(googleLinks).toHaveLength(2);
		for (const l of googleLinks) expect(l.attrs).toMatchObject({ target: '_blank', rel: 'noopener' });
	});

	test('after the file is taken (got=1) the page starts the download, says so, and Book your next shift is primary', async () => {
		const { body, head, token } = await bookedPage('&got=1');
		const t = text(body);
		expect(t).toContain('Calendar invite file downloaded. Open the file to add your shift to Apple Calendar or Outlook, with a day-before reminder.');
		expect(head).toMatch(new RegExp(`http-equiv="refresh" content="0;url=/v/${token}/calendar\\.ics\\?b=`));
		expect(primaries(body)).toBe(1);
		expect(body).toMatch(/class="key key-primary" href="\/v\/[^"]*">(<!---->)?Book your next shift/);
		expect(body).toMatch(/Download the invite file again/);
		expect(t).not.toContain('Add to Google Calendar');
		expect(t).not.toContain('Add to Apple or Outlook');
	});

	test('after the file is taken (got=1) for several shifts the notice says "shifts"', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI] });
		await book(token, { pick: [MARKET_NEXT] });
		const { body } = await page(token, `?done=${enc(PLAZA_FRI)}&done=${enc(MARKET_NEXT)}&got=1`);
		expect(text(body)).toContain('Calendar invite file downloaded. Open the file to add your shifts to Apple Calendar or Outlook, with a day-before reminder.');
	});

	test('the calendar link names the booking just booked, and the got link keeps the screen', async () => {
		const { data, token } = await bookedPage();
		const d = data as unknown as { icsHref: string; gotHref: string };
		const ics = new URL(d.icsHref, 'http://x');
		expect(ics.pathname).toBe(`/v/${token}/calendar.ics`);
		expect(ics.searchParams.getAll('b')).toHaveLength(1);
		const got = new URL(d.gotHref, 'http://x');
		expect(got.pathname).toBe(`/v/${token}`);
		expect(got.searchParams.getAll('done')).toEqual([PLAZA_FRI]);
		expect(got.searchParams.get('got')).toBe('1');
	});

	test('got=1 with no new booking is the ordinary page, no download', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { body, head } = await page(token, '?got=1');
		expect(head).not.toContain('http-equiv="refresh"');
		expect(text(body)).not.toContain('Calendar invite file downloaded.');
	});

	test('the Booked screen shows the sheets answer just saved (spec 4.3), and nothing for "I already have sheets"', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], n: '3', how: 'pickup' });
		const t = text((await page(token, `?done=${enc(PLAZA_FRI)}`)).body);
		expect(t).toContain('Petition sheets');
		expect(t).toContain("3 sheets, you can pick them up. Your shift won't be confirmed until someone contacts you to schedule the sheet pickup.");
		expect(t.indexOf('Petition sheets')).toBeGreaterThan(t.indexOf('Test Plaza'));
		const other = await personToken(db, orgId, BLAKE);
		await book(other, { pick: [MARKET_NEXT], have: '1' });
		expect(text((await page(other, `?done=${enc(MARKET_NEXT)}`)).body)).not.toContain('Petition sheets');
	});
});

describe('My usual days (2026-12-08)', () => {
	test('the block shows the chips, ticks what is on file, and has no primary key of its own', async () => {
		await db.update(schema.person).set({ usual_days: 'Thursdays and Saturdays', usual_times: 'Morning, Afternoon' }).where(eq(schema.person.source_key, BLAKE));
		const token = await personToken(db, orgId, BLAKE);
		const { body } = await page(token);
		const block = body.slice(body.indexOf('id="usual-days"'));
		expect(text(block)).toContain('My usual days');
		expect(text(block)).toContain('Usually Thu, Sat, Morning, Afternoon. Change them any time.');
		// D7: summary renders read-only chips (days then times) while keeping words in .sr for screen readers.
		expect(block).toMatch(/<p class="sr[^"]*">Usually Thu, Sat, Morning, Afternoon\. Change them any time\.<\/p>/);
		const summaryChips = [...block.matchAll(/<span class="tag usual-chip[^"]*">([^<]+)<\/span>/g)].map((m) => m[1]);
		expect(summaryChips).toEqual(['Thu', 'Sat', 'Morning', 'Afternoon']);
		expect(block).not.toContain('role="status"');
		for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) expect(block).toContain(`value="${d}"`);
		for (const t of ['Morning', 'Afternoon', 'Evening']) expect(block).toContain(`value="${t}"`);
		for (const t of ['7am–10am', '10am–2pm', '2pm–6pm', '6pm or later']) expect(block).not.toContain(`value="${t}"`);
		expect(block).toMatch(/value="Thu" checked/);
		expect(block).toMatch(/value="Morning" checked/);
		expect(block).toMatch(/value="Afternoon" checked/);
		expect(block).not.toMatch(/value="Evening" checked/);
		expect(block).not.toMatch(/value="Mon" checked/);
		// A plain POST form: it works without script.
		expect(block).toContain('method="POST" action="?/usualdays"');
		expect(primaries(block.slice(0, block.indexOf('</section>')))).toBe(0);
	});

	test('a person with no usual days is asked to pick them', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { body } = await page(token);
		const block = body.slice(body.indexOf('id="usual-days"'));
		expect(text(block)).toContain('Pick the days and times you can usually go out. Change them any time.');
		expect(block).not.toContain('usual-chip');
		expect(block).not.toContain('class="sr"');
	});

	test('Save writes the chips as the workbook holds them and comes back to the block with a Saved indicator', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const r = await outcome(async () => own.actions.usualdays((await ev(token, `/v/${token}`, { day: ['Sat', 'Mon'], time: ['Evening', 'Morning'] })) as never));
		expect(r.thrown).toMatchObject({ status: 303 });
		const loc = (r.thrown as { location: string }).location;
		expect(loc).toBe(`/v/${token}?done=${encodeURIComponent('Saved your usual days.')}#usual-days`);
		const [p] = await db.select().from(schema.person).where(eq(schema.person.source_key, BLAKE));
		expect(p).toMatchObject({ usual_days: 'Mon, Sat', usual_times: 'Morning, Evening' });
		// Reloading the redirected URL shows Saved next to the Save my usual days button (D7, no JS).
		const reloaded = (await page(token, loc.slice(loc.indexOf('?'), loc.indexOf('#')))).body;
		const block = reloaded.slice(reloaded.indexOf('id="usual-days"'), reloaded.indexOf('</section>', reloaded.indexOf('id="usual-days"')));
		expect(block).toMatch(/Save my usual days[\s\S]*<span class="saved-tag[^"]*" role="status"><span aria-hidden="true">✓<\/span> Saved<\/span>/);
		expect([...block.matchAll(/<span class="tag usual-chip[^"]*">([^<]+)<\/span>/g)].map((m) => m[1])).toEqual(['Mon', 'Sat', 'Morning', 'Evening']);
	});

	test('a link that is off saves nothing', async () => {
		const r = await outcome(async () => own.actions.usualdays((await ev('x'.repeat(43), '/v/x', { day: 'Mon' })) as never));
		expect(r.thrown?.status).toBe(404);
	});
});

describe('day rows: priority first (2026-12-09)', () => {
	const shift = (key: string, start: string, end: string, where: string, extra: Partial<PublicShift> = {}): PublicShift => ({
		key, date: '2025-12-05', start, end, where, address: null, part: null, ward: null, filled: 0, spots: 2, open: 2, toConfirm: false, ...extra
	});
	const o1 = shift('o1', '08:00', '09:00', 'Example Market');
	const o2 = shift('o2', '09:00', '10:00', 'Test Plaza', { placePriority: true });
	const o3 = shift('o3', '14:00', '15:00', 'Made-up Courthouse', { shiftPriority: true });
	const f1 = shift('f1', '08:00', '09:00', 'Sample Library', { placePriority: true, shiftPriority: true, open: 0 });
	const m1 = shift('m1', '07:00', '08:00', 'Another Place', { placePriority: true, shiftPriority: true });

	test('only open-spot rows are priority rows', () => {
		const rows = dayRows('2025-12-05', [o1, o2, o3], [f1], [m1], [m1], []);
		expect(Object.fromEntries(rows.map((r) => [r.key, r.priority]))).toEqual({ o1: false, o2: true, o3: true, f1: false, m1: false });
	});
	test('ticked on Shifts leads Places priority, which leads the rest by start then place', () => {
		expect(dayRows('2025-12-05', [o1, o2, o3], [f1], [m1], [m1], []).map((r) => r.key)).toEqual(['o3', 'o2', 'm1', 'o1', 'f1']);
	});
	test('a picked priority spot keeps its star and place', () => {
		expect(dayRows('2025-12-05', [o1, o2], [], [], [], [o2]).find((r) => r.key === 'o2')).toMatchObject({ kind: 'picked', priority: true });
	});
});

describe('the priority star on the own link (2026-12-09)', () => {
	const LEGEND = '★ Priority shift: please consider these first.';
	const legends = (body: string) => text(body).split(LEGEND).length - 1;
	const tick = (key: string) =>
		db.update(schema.place).set({ priority: true }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.source_key, key)));
	// Every place block of the first day panel, across both groups (priority places, then the rest).
	const dayPanelHtml = (body: string) => body.split('class="paper panel day')[1]?.split('</section>')[0] ?? '';
	const dayPlacesHtml = (body: string) => dayPanelHtml(body).split(/<ul class="place-list[^"]*">/).slice(1).map((g) => g.split('</ul>\n')[0]).join('');
	const placeBlocks = (body: string) => dayPanelHtml(body).split('<li class="place-block').slice(1).map((b) => b.split('<h3')[0]);
	const groupHeads = (body: string) => [...dayPanelHtml(body).matchAll(/<h3 class="group-head[^"]*">([\s\S]*?)<\/h3>/g)].map((m) => text(m[1]).trim());

	test('a ticked place: first in its day, priority place block, starred time key, no badge, plate hint, and place counts', async () => {
		await tick('place:test plaza');
		// A second shift that day at a place not ticked, so the day has both groups.
		await db.insert(schema.shift).values({
			org_id: orgId,
			source_key: 'shift:place:example market:2025-12-05:09:00-10:00',
			source_row: 97,
			place_key: 'place:example market',
			date: '2025-12-05',
			start_time: '09:00',
			end_time: '10:00',
			spots: 2
		});
		const token = await personToken(db, orgId, DEVON);
		const { data, body } = await page(token, '?day=2025-12-05');
		expect(data.rows[0].key).toBe(PLAZA_FRI);
		const block = placeBlocks(body).find((p) => p.includes('Test Plaza'))!;
		expect(block).toMatch(/^[^">]*is-priority/);
		expect(block).not.toContain('priority-badge');
		expect(block).toMatch(/<span class="time-star[^"]*" aria-hidden="true">★<\/span> /);
		expect(block).toContain('<span class="sr">Pick this shift: Test Plaza, </span>');
		expect(block).toContain('<span class="sr">, priority shift</span>');
		expect(block).toContain('11 am–2 pm');
		expect(block).toContain('3 open<span class="sr"> of 3 shifts</span>');
		expect(body).toMatch(/aria-label="Fri 5 December, \d+ shifts? open, Priority"/);
		// Date plate hint shows on the right when a pickable key exists.
		expect(text(dayPanelHtml(body))).toContain('Press a time to pick it.');
		// The priority checkbox sits inside the day panel above the date heading (D2b+D3), in both side and phone sheet.
		expect(legends(body)).toBe(0);
		expect(body).not.toMatch(/class="[^"]*pri-legend/);
		const dayPanelStart = body.indexOf('class="paper panel day');
		expect(dayPanelStart).toBeGreaterThan(-1);
		expect(body.indexOf('class="pri-filter', dayPanelStart)).toBeGreaterThan(dayPanelStart);
		expect(body.indexOf('class="pri-filter', dayPanelStart)).toBeLessThan(body.indexOf('Friday, December 5th</h2>', dayPanelStart));
		// Two groups under the date, counting places (Dom, 2026-12-30).
		const heads = groupHeads(body);
		expect(heads[0]).toBe('★ Priority shifts: please consider these first 1 place');
		expect(heads[1]).toBe('Other shifts this day 1 place');
		const priHead = /<h3 class="group-head[^"]*\bpri\b[^"]*">/;
		const priAt = body.slice(dayPanelStart).search(priHead) + dayPanelStart;
		expect(priAt).toBeGreaterThan(body.indexOf('Friday, December 5th</h2>', dayPanelStart));
		const priPart = body.slice(priAt, body.indexOf('Other shifts this day', priAt));
		expect(priPart).toContain('Test Plaza');
		expect(priPart).not.toContain('Example Market');
		expect(body).toContain('id="pri-filter-side"');
		expect(body).toContain('id="pri-side"');
		expect(body).toContain('id="pri-filter-sheet"');
		expect(body).toContain('id="pri-sheet"');
		expect(body).toMatch(/<input[^>]*type="checkbox"[^>]*name="pri"[^>]*value="1"/);
		expect(text(body)).toContain("Select here to show the campaign's priority shifts");
	});
	test('a picked priority shift renders filled azurite key, ✓ Picked, remove link under grid, and keeps its star', async () => {
		await tick('place:test plaza');
		const token = await personToken(db, orgId, DEVON);
		const { body } = await page(token, `?pick=${encodeURIComponent(PLAZA_FRI)}&day=2025-12-05`);
		const block = placeBlocks(body).find((p) => p.includes('Test Plaza'))!;
		expect(block).toMatch(/^[^">]*is-priority/);
		expect(block).toMatch(/<a class="key time-key is-picked[^"]*"[^>]*data-sveltekit-reset="false"/);
		expect(block).toContain('✓ Picked');
		expect(block).toMatch(/<span class="time-star[^"]*" aria-hidden="true">★<\/span> /);
		expect(block).toContain('Never mind, remove this shift');
		expect(block).not.toContain('priority-badge');
		// Only shift on that day is picked -> no open key to pick -> no plate hint.
		expect(text(dayPanelHtml(body))).not.toContain('Press a time to pick it.');
	});
	test('a clashing priority shift renders a non-pressable Not free key with its star and a line under the grid', async () => {
		await tick('place:test plaza');
		const clashShiftKey = 'shift:place:example market:2025-12-05:11:00-13:00';
		await db.insert(schema.shift).values({
			org_id: orgId,
			source_key: clashShiftKey,
			source_row: 98,
			place_key: 'place:example market',
			date: '2025-12-05',
			start_time: '11:00',
			end_time: '13:00',
			spots: 1
		});
		await placePerson(db, orgId, ZONE, { personKey: DEVON, shiftKey: clashShiftKey, source: 'organizer', by: 'x' });
		const token = await personToken(db, orgId, DEVON);
		const { body } = await page(token, '?day=2025-12-05');
		const block = placeBlocks(body).find((p) => p.includes('Test Plaza'))!;
		expect(block).toMatch(/^[^">]*is-priority/);
		expect(block).toMatch(/<div class="time-key is-clash/);
		expect(block).toContain('Not free');
		expect(block).toMatch(/<span class="time-star[^"]*" aria-hidden="true">★<\/span> /);
		expect(text(block)).toContain('Not free: you have a shift at that time.');
		expect(block).not.toContain('priority-badge');
	});
	test('full and mine shifts at a Priority-ticked place show their states cleanly, and full/mine alone do not lift a place', async () => {
		await tick('place:test plaza');
		const fullShiftKey = 'shift:place:test plaza:2025-12-05:15:00-17:00';
		await db.insert(schema.shift).values({
			org_id: orgId,
			source_key: fullShiftKey,
			source_row: 99,
			place_key: 'place:test plaza',
			date: '2025-12-05',
			start_time: '15:00',
			end_time: '17:00',
			spots: 1
		});
		await placePerson(db, orgId, ZONE, { personKey: BLAKE, shiftKey: fullShiftKey, source: 'organizer', by: 'x' });
		await placePerson(db, orgId, ZONE, { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		const token = await personToken(db, orgId, DEVON);
		const { body } = await page(token, '?day=2025-12-05');
		// Test Plaza appears ONCE with both shifts (11 am–2 pm booked, 3–5 pm full); neither is a priority row, so no is-priority or star.
		expect(placeBlocks(body)).toHaveLength(1);
		const block = placeBlocks(body)[0];
		expect(block).toContain('Test Plaza');
		expect(block).not.toMatch(/^[^">]*is-priority/);
		expect(block).not.toContain('time-star');
		expect(block).not.toContain('priority-badge');
		// Mine key: non-pressable success wash + line under grid with Change or cancel.
		expect(block).toMatch(/<div class="time-key is-mine/);
		expect(block).toContain('✓ Booked');
		expect(text(block)).toContain("You're booked 11 am–2 pm.");
		expect(block).toContain('Change or cancel');
		// Full key: non-pressable flat Full alone, no spots count.
		const fullItem = block.split('<li id="pick-').find((r) => r.includes('3–5 pm'))!.split('</li>')[0];
		expect(fullItem).toMatch(/<div class="time-key is-full/);
		expect(fullItem).toContain('Full');
		expect(fullItem).not.toContain('open');
		expect(fullItem).not.toContain('shifts');
		// No open pickable key left -> plate hint omitted.
		expect(text(dayPanelHtml(body))).not.toContain('Press a time to pick it.');
	});
	test('one block per place: a place with one pinned and one plain time stays in one block with one star under Top priority, ahead of other priority places', async () => {
		await tick('place:test plaza');
		const pinnedKey = 'shift:place:example market:2025-12-05:13:00-15:00';
		const plainKey = 'shift:place:example market:2025-12-05:15:00-17:00';
		await db.insert(schema.shift).values([
			{ org_id: orgId, source_key: pinnedKey, source_row: 95, place_key: 'place:example market', date: '2025-12-05', start_time: '13:00', end_time: '15:00', spots: 3, priority: true },
			{ org_id: orgId, source_key: plainKey, source_row: 96, place_key: 'place:example market', date: '2025-12-05', start_time: '15:00', end_time: '17:00', spots: 3, priority: false }
		]);
		const token = await personToken(db, orgId, DEVON);
		const { data, body } = await page(token, '?day=2025-12-05');
		// Example Market (pinned) comes before Test Plaza (place priority), with both times together earliest first.
		expect(data.rows.map((r) => r.key)).toEqual([pinnedKey, plainKey, PLAZA_FRI]);
		expect(groupHeads(body)).toEqual(['★ Top priority shifts: please consider these first 1 place', '★ More priority shifts 1 place']);
		const blocks = placeBlocks(body);
		expect(blocks).toHaveLength(2);
		expect(blocks[0]).toContain('Example Market');
		expect(blocks[1]).toContain('Test Plaza');
		// Inside Example Market's block: only 1–3 pm carries the star; 3–5 pm has none.
		const emItems = blocks[0].split('<li id="pick-').slice(1);
		expect(emItems).toHaveLength(2);
		expect(emItems[0]).toContain('1–3 pm');
		expect(emItems[0]).toContain('time-star');
		expect(emItems[0]).toContain(', priority shift');
		expect(emItems[1]).toContain('3–5 pm');
		expect(emItems[1]).not.toContain('time-star');
		expect(emItems[1]).not.toContain('priority shift');
	});
	test('non-dayPanel screens (Your shifts, Check and book, Booked) have zero is-priority and zero priority-badge', async () => {
		await tick('place:test plaza');
		const token = await personToken(db, orgId, DEVON);
		// Check and book screen
		const checkBody = (await page(token, `?pick=${encodeURIComponent(PLAZA_FRI)}&step=check`)).body;
		expect(checkBody).toContain('Test Plaza');
		expect(checkBody).not.toContain('is-priority');
		expect(checkBody).not.toContain('priority-badge');
		// Booked screen + Your shifts on calendar screen
		await book(token, { pick: PLAZA_FRI, have: '1' });
		const bookedBody = (await page(token, `?done=${encodeURIComponent(PLAZA_FRI)}`)).body;
		expect(bookedBody).toContain('Test Plaza');
		expect(bookedBody).not.toContain('is-priority');
		expect(bookedBody).not.toContain('priority-badge');
		const mineBody = (await page(token)).body;
		const mineList = mineBody.split(/<ul class="shift-rows mine[^"]*">/)[1]?.split('</ul>')[0] ?? '';
		expect(mineList).toContain('Test Plaza');
		expect(mineList).not.toContain('is-priority');
		expect(mineList).not.toContain('priority-badge');
	});
	test('a day with no priority spot has the checkbox in the day panel and no .pri-legend or is-priority blocks', async () => {
		await tick('place:test plaza');
		const token = await personToken(db, orgId, DEVON);
		const { body } = await page(token, '?day=2025-12-04');
		expect(legends(body)).toBe(0);
		expect(text(body)).toContain("Select here to show the campaign's priority shifts");
		expect(text(body)).toContain('Thursday, December 4th');
		expect(body).toMatch(/<input[^>]*type="checkbox"[^>]*name="pri"[^>]*value="1"/);
		// No dot legend: the rows carry no dots (Dom, 2026-12-12).
		expect(body).not.toMatch(/class="legend/);
		expect(text(body)).not.toContain('yours to pick');
		expect(body).not.toMatch(/class="[^"]*pri-legend/);
		expect(dayPlacesHtml(body)).not.toContain('is-priority');
		// One group, headed plainly, counting places, when no shift that day is a priority.
		expect(groupHeads(body)).toEqual([expect.stringMatching(/^Shifts this day \d+ places?$/)]);
		expect(body).not.toMatch(/<h3 class="group-head[^"]*\bpri\b/);
	});
	test('a shift ticked on Shifts tops its day ahead of a Places priority, under its own heading, and crosses wards', async () => {
		await tick('place:test plaza');
		const shiftKey = 'shift:place:example market:2025-12-05:14:00-16:00';
		await db.insert(schema.shift).values({
			org_id: orgId,
			source_key: shiftKey,
			source_row: 96,
			place_key: 'place:example market',
			date: '2025-12-05',
			start_time: '14:00',
			end_time: '16:00',
			spots: 2,
			priority: true
		});
		await db.update(schema.place).set({ area: 'Ward 2' }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.source_key, 'place:example market')));
		await db.update(schema.place).set({ area: 'Ward 7' }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.source_key, 'place:test plaza')));
		const token = await personToken(db, orgId, DEVON);
		const { data, body } = await page(token, '?ward=7&day=2025-12-05');
		// Ward 2 shift ticked on Shifts appears first in Ward 7 ahead of Test Plaza (Places priority in Ward 7).
		expect(data.rows.map((r) => r.key)).toEqual([shiftKey, PLAZA_FRI]);
		expect(groupHeads(body)).toEqual(['★ Top priority shifts: please consider these first 1 place', '★ More priority shifts 1 place']);
		expect(body).toMatch(/aria-label="Fri 5 December, 2 shifts open, Priority"/);
	});
	test('an unticked shift with no Places priority shows nothing priority to the volunteer', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { body } = await page(token, '?day=2025-12-05');
		expect(text(body)).not.toContain('Priority shift');
		expect(body).not.toContain('priority-badge');
		expect(body).not.toContain('aria-label="Priority"');
		expect(body).not.toContain('◆');
	});
	test('a place to be confirmed at a ticked place keeps tag tbc and note, no maps link, and stars its time', async () => {
		await tick('place:test plaza');
		await db.update(schema.place).set({ to_confirm: true }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.source_key, 'place:test plaza')));
		const token = await personToken(db, orgId, DEVON);
		const { body } = await page(token, '?day=2025-12-05');
		const block = placeBlocks(body).find((p) => p.includes('Place to be confirmed'))!;
		expect(block).toMatch(/^[^">]*is-priority/);
		expect(block).toMatch(/<span class="tag tbc[^"]*">Place to be confirmed<\/span>/);
		expect(block).toContain('We message you the place the day before.');
		expect(block).not.toContain('Open in maps');
		expect(block).toContain('time-star');
	});
});

describe('the own link: time, ward and priority filters (P-1, P-2)', () => {
	type Key = { label: string; href: string; current: boolean };
	type FilterData = Data & {
		filters: { tod: Key[]; ward: Key[] };
		hasPriority: boolean;
		priOnly: boolean;
		priFields: [string, string][];
		selected: string | null;
		days: { date: string; state: string; open: number }[];
		filteredOut: boolean;
	};
	const loadF = async (token: string, query = '') => (await load(token, query)) as unknown as FilterData;
	// Made-up wards: Test Plaza in Ward 6, Example Market in Ward 1; Sample Library's Area names none.
	const wards = async () => {
		for (const [name, area] of [['Test Plaza', 'Ward 6'], ['Example Market', 'Ward 1']])
			await db.update(schema.place).set({ area }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.name, name)));
	};

	test('the filters sit at the top in the order time, ward (no Day filter, no Priority button); old days= links still load', async () => {
		await wards();
		const token = await personToken(db, orgId, DEVON);
		const { data, body } = await page(token);
		const f = (data as unknown as FilterData).filters;
		expect(f).not.toHaveProperty('days');
		expect(f).not.toHaveProperty('priority');
		expect(f.tod.map((k) => k.label)).toEqual(['Any', 'Morning', 'Afternoon', 'Evening']);
		expect(f.ward.map((k) => k.label)).toEqual(['Any', 'Ward 1', 'Ward 6']);
		expect(f.ward[0].current).toBe(true);
		const at = (s: string) => body.indexOf(s);
		expect(at('aria-label="Day"')).toBe(-1);
		expect(at('aria-label="Priority places only"')).toBe(-1);
		expect(at('aria-label="Time of day"')).toBeGreaterThan(at('Book a shift'));
		expect(at('aria-label="Time of day"')).toBeLessThan(at('aria-label="Ward"'));
		expect(at('aria-label="Ward"')).toBeLessThan(at("Pick a day you're available"));
		expect(body).toMatch(new RegExp(`<a href="/v/${token}\\?ward=6[^"]*"[^>]*>Ward 6`));
		// Old link carrying days=we still loads all open shifts and drops days from links.
		const old = await page(token, '?days=we');
		expect((old.data as unknown as FilterData).filteredOut).toBe(false);
		expect((old.data as unknown as FilterData).days.filter((d) => d.state === 'open' && d.open > 0).length).toBeGreaterThan(0);
		expect(old.body).not.toContain('days=we');
	});

	test('a ward narrows the calendar and the day, and works from the address alone', async () => {
		await wards();
		const token = await personToken(db, orgId, DEVON);
		const six = await loadF(token, '?ward=6');
		expect(six.filters.ward.find((k) => k.label === 'Ward 6')!.current).toBe(true);
		const openDays = six.days.filter((d) => d.state === 'open' && d.open > 0).map((d) => d.date);
		expect(openDays).toContain('2025-12-05');
		// Example Market's Thursdays are Ward 1: not open under Ward 6.
		expect(openDays).not.toContain('2025-12-04');
		expect(openDays).not.toContain('2025-12-11');
		expect(six.selected).toBe('2025-12-05');
		expect(six.rows.map((r) => r.key)).toEqual([PLAZA_FRI]);
		const one = await loadF(token, '?ward=1&day=2025-12-11');
		expect(one.rows.map((r) => r.key)).toEqual([MARKET_NEXT]);
		const all = await loadF(token, '?day=2025-12-11');
		expect(all.rows.map((r) => r.key).sort()).toEqual([LIBRARY_NEXT, MARKET_NEXT].sort());
	});

	test('an event shows under its own ward and no other, ticked Priority on Places or not (2026-12-30)', async () => {
		const token = await personToken(db, orgId, DEVON);
		await db.insert(schema.event).values({ org_id: orgId, source_key: 'event:ward fair', source_row: 950, event: 'Ward Fair', area: 'Ward 2', date: '2025-12-12', bookable: true, private: false });
		await db.insert(schema.shift).values({ org_id: orgId, source_key: 'shift:ward fair', source_row: 951, event_key: 'event:ward fair', date: '2025-12-12', start_time: '13:00', end_time: '15:00', spots: 2 });
		for (const priority of [false, true]) {
			await db.update(schema.event).set({ priority }).where(eq(schema.event.source_key, 'event:ward fair'));
			const under = async (q: string) => (await loadF(token, `?day=2025-12-12${q}`)).rows.map((r) => r.key).includes('shift:ward fair');
			expect([await under(''), await under('&ward=2'), await under('&ward=7')]).toEqual([true, true, false]);
		}
		expect((await loadF(token)).filters.ward.map((k) => k.label)).toContain('Ward 2');
	});

	test('the ward combines with time, and every link keeps the filters on', async () => {
		await wards();
		const token = await personToken(db, orgId, DEVON);
		const { data, body } = await page(token, '?ward=1&tod=eve&day=2025-12-11');
		const d = data as unknown as FilterData;
		expect(d.rows).toEqual([]);
		expect(text(body)).toContain('No shifts this day match the filters. Pick a different day or change a filter.');
		// Time of day keys keep the ward; the ward keys keep the time; both keep the day.
		const mornings = new URL(d.filters.tod.find((k) => k.label === 'Morning')!.href, 'http://x').searchParams;
		expect([mornings.get('ward'), mornings.get('tod'), mornings.get('day')]).toEqual(['1', 'am', '2025-12-11']);
		const allWards = new URL(d.filters.ward[0].href, 'http://x').searchParams;
		expect([allWards.get('ward'), allWards.get('tod')]).toEqual([null, 'eve']);
		const am = await loadF(token, '?ward=1&tod=am&day=2025-12-11');
		expect(am.rows.map((r) => r.key)).toEqual([MARKET_NEXT]);
		// A pick and a calendar day carry the filters along.
		const pickHref = (am.rows[0] as unknown as { pickHref: string }).pickHref;
		expect(new URL(pickHref, 'http://x').searchParams.get('ward')).toBe('1');
		expect((am as unknown as { calQuery: string }).calQuery).toContain('ward=1');
		expect((am as unknown as { calQuery: string }).calQuery).toContain('tod=am');
		// Evening + Ward 1: no spot in either month, said plainly.
		const none = await page(token, '?ward=1&tod=eve');
		expect((none.data as unknown as FilterData).filteredOut).toBe(true);
		expect(text(none.body)).toContain('No open shifts match these filters.');
	});

	test('D1, D2, D2b+D3, D6, D8: priority checkbox sits at the top of dayPanel above the ordinal heading, swaps legend when pri=1, and keeps scroll with data-sveltekit-reset="false"', async () => {
		await wards();
		await db.update(schema.place).set({ priority: true }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.name, 'Test Plaza')));
		const token = await personToken(db, orgId, DEVON);
		// Off by default: unchecked checkbox in a GET form inside dayPanel, not in .cal-col.
		const off = await page(token);
		const offData = off.data as unknown as FilterData;
		expect(offData.priOnly).toBe(false);
		expect(offData.hasPriority).toBe(true);
		expect(off.body).not.toContain('Priority places only');
		const priForm = off.body.match(/<form[^>]*class="[^"]*pri-filter[^"]*"[\s\S]*?<\/form>/)?.[0] ?? '';
		expect(priForm).toContain('method="GET"');
		expect(priForm).toContain('id="pri-filter-side"');
		expect(priForm).toContain('data-sveltekit-reset="false"');
		expect(priForm).not.toContain('data-sveltekit-noscroll');
		expect(priForm).toMatch(/<input[^>]*id="pri-side"[^>]*type="checkbox"[^>]*name="pri"[^>]*value="1"/);
		expect(priForm).not.toMatch(/<input[^>]*name="pri"[^>]*checked/);
		expect(priForm).toMatch(/<span class="pri-star[^"]*" aria-hidden="true">★<\/span>\s*<span>Select here to show the campaign's priority shifts<\/span>/);
		expect(priForm).toMatch(/<button[^>]*type="submit"/);
		const calCol = off.body.split('class="cal-col')[1]?.split('class="side')[0] ?? '';
		expect(calCol).not.toContain('pri-filter');
		expect(calCol).not.toContain('priority-legend');
		const panelOff = off.body.split('class="paper panel day')[1] ?? '';
		expect(panelOff.indexOf('pri-filter')).toBeGreaterThan(-1);
		expect(panelOff.indexOf('pri-filter')).toBeLessThan(panelOff.indexOf('Friday, December 5th</h2>'));
		// Filter off: no priority line; the priority group's heading says it under the date (2026-12-13).
		expect(panelOff).not.toContain('priority-legend');
		expect(text(panelOff)).not.toContain('★ Priority shift: please consider these first.');
		expect(text(panelOff)).toContain('★ Priority shifts: please consider these first');
		expect(text(panelOff)).not.toContain('Only priority shifts are displayed below.');
		expect(offData.days.filter((d) => d.state === 'open' && d.open > 0).map((d) => d.date)).toContain('2025-12-11');
		// On with pri=1&tod=am: checkbox is checked, hidden fields carry tod=am (not pri), priority line switches to D2, and only Test Plaza stays open.
		const on = await page(token, '?pri=1&tod=am');
		const d = on.data as unknown as FilterData;
		expect(d.priOnly).toBe(true);
		const onForm = on.body.match(/<form[^>]*class="[^"]*pri-filter[^"]*"[\s\S]*?<\/form>/)?.[0] ?? '';
		expect(onForm).toMatch(/<input[^>]*type="checkbox"[^>]*name="pri"[^>]*value="1"[^>]*checked/);
		expect(onForm).toContain('<input type="hidden" name="tod" value="am"');
		expect(onForm).not.toContain('<input type="hidden" name="pri"');
		const panelOn = on.body.split('class="paper panel day')[1] ?? '';
		expect(panelOn.indexOf('pri-filter')).toBeLessThan(panelOn.indexOf('priority-legend'));
		expect(panelOn.indexOf('priority-legend')).toBeLessThan(panelOn.indexOf('Friday, December 5th</h2>'));
		expect(text(panelOn)).toContain('Only priority shifts are displayed below.');
		expect(text(panelOn)).not.toContain('★ Priority shift: please consider these first.');
		const openDays = d.days.filter((day) => day.state === 'open' && day.open > 0).map((day) => day.date);
		expect(openDays).toEqual(['2025-12-05', '2025-12-12', '2025-12-19', '2025-12-26']);
		expect(openDays).not.toContain('2025-12-11');
		expect(d.selected).toBe('2025-12-05');
		expect(d.rows.map((r) => r.key)).toEqual([PLAZA_FRI]);
		expect(d.filters.ward.map((k) => k.label)).toEqual(['Any', 'Ward 6']);
		const afternoons = new URL(d.filters.tod.find((k) => k.label === 'Afternoon')!.href, 'http://x').searchParams;
		expect([afternoons.get('pri'), afternoons.get('tod')]).toEqual(['1', 'pm']);
		const allWards = new URL(d.filters.ward[0].href, 'http://x').searchParams;
		expect(allWards.get('pri')).toBe('1');
		const pickHref = (d.rows[0] as unknown as { pickHref: string }).pickHref;
		expect(new URL(pickHref, 'http://x').searchParams.get('pri')).toBe('1');
		expect((d as unknown as { calQuery: string }).calQuery).toContain('pri=1');
		// Empty case when pri=1 matches nothing on the chosen day: D2 line still shows above the heading.
		const noneOnDay = await page(token, '?pri=1&day=2025-12-11');
		expect((noneOnDay.data as unknown as FilterData).rows).toEqual([]);
		expect(text(noneOnDay.body)).toContain('Thursday, December 11th');
		expect(text(noneOnDay.body)).toContain('Only priority shifts are displayed below.');
		expect(text(noneOnDay.body)).toContain('No shifts this day match the filters. Pick a different day or change a filter.');
		// Empty case when pri=1 matches nothing anywhere: fallback checkbox still renders checked so it can be unchecked.
		const noneAtAll = await page(token, '?pri=1&tod=eve');
		expect((noneAtAll.data as unknown as FilterData).filteredOut).toBe(true);
		expect(noneAtAll.body).toMatch(/<input[^>]*type="checkbox"[^>]*name="pri"[^>]*value="1"[^>]*checked/);
		expect(text(noneAtAll.body)).toContain('No open shifts match these filters. Change a filter to see more.');
	});
});

describe('Suggest a place and time block (2026-12-14)', () => {
	const sheetSplit = (body: string) => {
		const idx = body.indexOf('role="dialog" aria-label="Shifts on ');
		return idx === -1 ? { desktop: body, sheet: '' } : { desktop: body.slice(0, idx), sheet: body.slice(idx) };
	};
	const suggestLinks = (html: string) => controls(html).filter((c) => c.text === 'Suggest a place and time');

	test('renders a bounded secondary block after a day shift list on desktop and phone sheet, carrying the day', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { body } = await page(token, '?day=2025-12-05');
		const { desktop, sheet } = sheetSplit(body);
		expect(sheet).not.toBe('');
		for (const view of [desktop, sheet]) {
			const panel = view.slice(view.indexOf('class="paper panel day'));
			const listEnd = panel.indexOf('</ul>');
			const boxAt = panel.indexOf('class="suggest-box');
			expect(listEnd).toBeGreaterThan(-1);
			expect(boxAt).toBeGreaterThan(listEnd);
			const boxText = text(panel.slice(boxAt, panel.indexOf('</section>', boxAt)));
			expect(boxText).toContain('None of these work?');
			expect(boxText).toContain('Suggest a place and time. Dennis will look at it and get back to you.');
			const links = suggestLinks(view);
			expect(links).toHaveLength(1);
			expect(links[0].tag).toBe('a');
			expect(links[0].attrs.href).toBe(`/v/${token}/suggest?date=2025-12-05`);
			expect(links[0].attrs.class).toContain('key-action');
			expect(links[0].attrs.class).not.toContain('key-primary');
			expect(primaries(view)).toBe(0);
		}
	});

	test('renders in empty day and no-day-picked states as primary only when nothing else is primary', async () => {
		for (const [name, area] of [['Test Plaza', 'Ward 6'], ['Example Market', 'Ward 1']])
			await db.update(schema.place).set({ area }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.name, name)));
		const token = await personToken(db, orgId, DEVON);

		// No day picked (filters match nothing): one empty-state block, promoted to primary.
		const noDay = await page(token, '?ward=1&tod=eve');
		expect(primaries(noDay.body)).toBe(1);
		expect(text(noDay.body)).toContain('No open shifts match these filters');
		expect(text(noDay.body)).toContain('Suggest a place and time. Dennis will look at it and get back to you.');
		const noDayLinks = suggestLinks(noDay.body);
		expect(noDayLinks).toHaveLength(1);
		expect(noDayLinks[0].attrs.href).toBe(`/v/${token}/suggest`);
		expect(noDayLinks[0].attrs.class).toContain('key-primary');

		// Selected day with no matching shifts: empty message + primary Suggest button carrying ?date= in each viewport.
		const emptyDay = await page(token, '?ward=1&tod=eve&day=2025-12-11');
		const { desktop, sheet } = sheetSplit(emptyDay.body);
		for (const view of [desktop, sheet]) {
			expect(primaries(view)).toBe(1);
			expect(text(view)).toContain('No shifts this day match the filters. Pick a different day or change a filter.');
			expect(text(view)).toContain('Suggest a place and time. Dennis will look at it and get back to you.');
			const links = suggestLinks(view);
			expect(links).toHaveLength(1);
			expect(links[0].attrs.href).toBe(`/v/${token}/suggest?date=2025-12-11`);
			expect(links[0].attrs.class).toContain('key-primary');
		}

		// When a report is due in an empty state, the report stays the single primary and Suggest drops to secondary.
		const pastKey = 'shift:place:test plaza:2025-12-01:09:00-11:00';
		await db.insert(schema.shift).values({ org_id: orgId, source_key: pastKey, source_row: 97, place_key: 'place:test plaza', date: '2025-12-01', start_time: '09:00', end_time: '11:00', spots: 2 });
		await db.insert(schema.booking).values({ org_id: orgId, source_key: 'booking:past-devon-suggest', source_row: 97, shift_key: pastKey, person_key: DEVON, state: 'confirmed' });
		const withReport = await page(token, '?ward=1&tod=eve');
		expect(primaries(withReport.body)).toBe(1);
		expect(controls(withReport.body).find((c) => c.text === 'Send shift report')?.attrs.class).toContain('key-primary');
		expect(suggestLinks(withReport.body)[0].attrs.class).toContain('key-action');
		expect(suggestLinks(withReport.body)[0].attrs.class).not.toContain('key-primary');
	});

	test('is never primary when a shift is picked, even on a day with no other open shifts or empty filter', async () => {
		for (const [name, area] of [['Test Plaza', 'Ward 6'], ['Example Market', 'Ward 1']])
			await db.update(schema.place).set({ area }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.name, name)));
		const token = await personToken(db, orgId, DEVON);

		// Pick without ?day=: Continue booking is the single primary; Suggest stays secondary.
		const picked = await page(token, `?${q(PLAZA_FRI)}`);
		expect(primaries(picked.body)).toBe(1);
		expect(controls(picked.body).find((c) => c.text === 'Continue booking')?.attrs.class).toContain('key-primary');
		for (const link of suggestLinks(picked.body)) {
			expect(link.attrs.class).toContain('key-action');
			expect(link.attrs.class).not.toContain('key-primary');
		}

		// Pick on Friday (only shift on Friday is now picked, so 0 open shifts left on Friday): Continue booking stays the single primary in both desktop and phone sheet.
		const pickedOnDay = await page(token, `?${q(PLAZA_FRI)}&day=2025-12-05`);
		const { desktop, sheet } = sheetSplit(pickedOnDay.body);
		for (const view of [desktop, sheet]) {
			expect(primaries(view)).toBe(1);
			expect(controls(view).find((c) => c.text === 'Continue booking')?.attrs.class).toContain('key-primary');
			const links = suggestLinks(view);
			expect(links).toHaveLength(1);
			expect(links[0].attrs.href).toBe(`/v/${token}/suggest?date=2025-12-05`);
			expect(links[0].attrs.class).toContain('key-action');
			expect(links[0].attrs.class).not.toContain('key-primary');
		}

		// Pick + filters matching nothing (no day selected): Continue booking stays the single primary, empty-state Suggest stays secondary.
		const pickedEmpty = await page(token, `?${q(PLAZA_FRI)}&ward=1&tod=eve`);
		expect(primaries(pickedEmpty.body)).toBe(1);
		expect(controls(pickedEmpty.body).find((c) => c.text === 'Continue booking')?.attrs.class).toContain('key-primary');
		const emptyLinks = suggestLinks(pickedEmpty.body);
		expect(emptyLinks).toHaveLength(1);
		expect(emptyLinks[0].attrs.href).toBe(`/v/${token}/suggest`);
		expect(emptyLinks[0].attrs.class).toContain('key-action');
		expect(emptyLinks[0].attrs.class).not.toContain('key-primary');
	});
});

describe('the empty ward line and full ticked shifts (2026-12-22)', () => {
	test('when a ward is picked and every shown shift is a Shifts priority from another ward, shows the empty ward line; absent when one shown shift is in the ward', async () => {
		await db.update(schema.place).set({ area: 'Ward 2' }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.source_key, 'place:test plaza')));
		await db.update(schema.place).set({ area: 'Ward 1' }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.source_key, 'place:example market')));
		await db.update(schema.shift).set({ priority: true }).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.source_key, PLAZA_FRI)));
		const token = await personToken(db, orgId, DEVON);

		// Ward 7 has no open shifts, but Ward 2's ticked Test Plaza shift shows.
		const emptyWard = await page(token, '?ward=7&day=2025-12-05');
		expect(emptyWard.data.rows.map((r) => r.key)).toEqual([PLAZA_FRI]);
		const emptyText = text(emptyWard.body);
		expect(emptyText).toContain('No open shift in Ward 7 matches your filters. These priority shifts are in other wards.');
		expect(emptyWard.body.indexOf('No open shift in Ward 7 matches your filters.')).toBeGreaterThan(emptyWard.body.indexOf('aria-label="Ward"'));
		expect(emptyWard.body.indexOf('No open shift in Ward 7 matches your filters.')).toBeLessThan(emptyWard.body.indexOf("Pick a day you're available"));

		// Add an open shift in Ward 7: now one shown shift is in Ward 7, so the empty ward line is absent.
		await db.update(schema.place).set({ area: 'Ward 7' }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.source_key, 'place:example market')));
		const withWard = await page(token, '?ward=7&day=2025-12-05');
		expect(text(withWard.body)).not.toContain('No open shift in Ward 7 matches your filters.');
	});

	test('a ticked shift that is full stays hidden when another ward is picked', async () => {
		await db.update(schema.place).set({ area: 'Ward 2' }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.source_key, 'place:test plaza')));
		const fullKey = 'shift:place:test plaza:2025-12-05:15:00-17:00';
		await db.insert(schema.shift).values({
			org_id: orgId,
			source_key: fullKey,
			source_row: 95,
			place_key: 'place:test plaza',
			date: '2025-12-05',
			start_time: '15:00',
			end_time: '17:00',
			spots: 1,
			priority: true
		});
		await placePerson(db, orgId, ZONE, { personKey: BLAKE, shiftKey: fullKey, source: 'organizer', by: 'x' });
		const token = await personToken(db, orgId, DEVON);
		const otherWard = await page(token, '?ward=7&day=2025-12-05');
		expect(otherWard.data.rows.map((r) => r.key)).not.toContain(fullKey);
		const sameWard = await page(token, '?ward=2&day=2025-12-05');
		expect(sameWard.data.rows.map((r) => r.key)).toContain(fullKey);
	});
});

describe('What to do when you collect signatures, on the Volunteer Scheduling Page (Dom, 2026-12-29)', () => {
	beforeEach(async () => {
		await db.update(schema.org).set({ petition_on: true });
	});
	const sections = (body: string) => elements(body, 'section').filter((s) => s.attrs.id === COLLECTING_ID).length;
	const jumps = (body: string) => elements(body, 'a').filter((a) => (a.attrs.href ?? '').endsWith(`#${COLLECTING_ID}`)).map((a) => a.attrs.href);

	test('the calendar has one line near the top and the instructions last, after My usual days', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { body } = await page(token);
		expect(sections(body)).toBe(1);
		expect(jumps(body)).toEqual([`#${COLLECTING_ID}`]);
		expect(body.indexOf(`href="#${COLLECTING_ID}"`)).toBeLessThan(body.indexOf('id="open-spots"'));
		expect(body.indexOf(`id="${COLLECTING_ID}"`)).toBeGreaterThan(body.indexOf('id="usual-days"'));
		const t = text(body);
		for (const words of [
			'Before you go collecting, do you have:',
			'Before any voter signs your petition sheet:',
			"But don't sign your name as circulator until after the last voter has signed the sheet.",
			'Write clearly. Print their name, their address below it, and sign and date their row!'
		])
			expect(t).toContain(words);
		expect(primaries(body)).toBeLessThanOrEqual(1);
	});

	test("with a day open, the line closes the phone's day sheet first and keeps the picked shift", async () => {
		const token = await personToken(db, orgId, DEVON);
		const { data, body } = await page(token, `?${q(PLAZA_FRI)}&day=2025-12-05`);
		expect(data.sheetOpen).toBe(true);
		const [href] = jumps(body);
		const to = new URL(href!.replace(/&amp;/g, '&'), 'http://x');
		expect(to.searchParams.has('day')).toBe(false);
		expect(to.searchParams.get('pick')).toBe(PLAZA_FRI);
	});

	test("You're booked shows the instructions; the Sheets step and a group with the petition off do not", async () => {
		const token = await personToken(db, orgId, DEVON);
		expect(sections((await page(token, `?${q(PLAZA_FRI)}&step=sheets`)).body)).toBe(0);
		const done = await book(token, { pick: [PLAZA_FRI], have: '1' });
		const booked = await page(token, locationOf(done).search);
		expect(booked.data.screen).toBe('done');
		expect(sections(booked.body)).toBe(1);
		await db.update(schema.org).set({ petition_on: false });
		const off = (await page(token)).body;
		expect(sections(off)).toBe(0);
		expect(jumps(off)).toEqual([]);
	});
});
