import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { saveAfter } from '../../src/lib/server/app/after';
import { homeNumbers } from '../../src/lib/server/app/homeNumbers';
import { saveReport, saveWayBack } from '../../src/lib/server/app/report';
import { receiveSigned } from '../../src/lib/server/app/petition';
import { saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { moveOver } from '../../src/lib/server/app/settings';
import { applyRead } from '../../src/lib/server/mirror/store';
import { readWorkbook } from '../../src/lib/workbook/read';
import { makeWorkbook } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, outcome } from '../helpers/event';
import { elements } from '../helpers/html';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as after from '../../src/routes/(app)/after/+page.server';
import afterPage from '../../src/routes/(app)/after/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const MARKET_THU = 'shift:place:example market:2025-12-04:09:00-12:00';
const LIBRARY_THU = 'shift:place:sample library:2025-12-04:19:30-20:30';
const AVERY = 'email:avery@example.org';
const BLAKE = 'email:blake@example.org';
// Thursday, December 4, 9 pm in New York: both Thursday shifts have ended.
const THU_NIGHT = new Date('2025-12-05T02:00:00Z');

const bookingOf = async (personKey: string, shiftKey: string) =>
	(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey))))[0];
const shiftRow = async (key: string) => (await db.select().from(schema.shift).where(eq(schema.shift.source_key, key)))[0];
const appHandoffs = async () => (await db.select().from(schema.handoff)).filter((h) => h.source_key.startsWith('app:'));
/** The words on each primary control, in page order. */
const primaries = (body: string) =>
	[...body.matchAll(/<(a|button)[^>]*class="key key-primary"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => m[2].replace(/<[^>]*>/g, '').trim());
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(THU_NIGHT);
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await moveOver(db, orgId, new Date());
	await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
});

afterEach(() => {
	vi.useRealTimers();
});

describe('saveAfter: where the sheets are now, and the shift note', () => {
	test('handed to you writes a Picked up handoff to the organizer, with the sheets they held', async () => {
		const b = await bookingOf(AVERY, MARKET_THU);
		await saveAfter(db, orgId, 'organizer@example.org', MARKET_THU, [
			{ bookingKey: b.source_key, attendance: 'showed', plusOne: false, signatures: 12, sheets: 'handed', dropWhere: null }
		], null);
		const [h] = await appHandoffs();
		// Avery held 6 sheets: 10 dropped off, 4 picked up.
		expect(h).toMatchObject({ person_key: AVERY, what_happened: 'Filled sheets picked up', handed_by_or_to: 'organizer@example.org', sheets: 6, signatures: 12, date: '2025-12-04', where_text: null });
	});

	test('left at a drop spot writes that handoff with where', async () => {
		const b = await bookingOf(AVERY, MARKET_THU);
		await saveAfter(db, orgId, 'o', MARKET_THU, [
			{ bookingKey: b.source_key, attendance: 'showed', plusOne: false, signatures: 12, sheets: 'dropped', dropWhere: 'Example Library front desk' }
		], null);
		const [h] = await appHandoffs();
		expect(h).toMatchObject({ what_happened: 'Sheets left at a drop spot', where_text: 'Example Library front desk', handed_by_or_to: null, sheets: 6, signatures: 12 });
	});

	test('still with them, or no answer, writes no handoff', async () => {
		const a = await bookingOf(AVERY, MARKET_THU);
		const b = await bookingOf(BLAKE, MARKET_THU);
		await saveAfter(db, orgId, 'o', MARKET_THU, [
			{ bookingKey: a.source_key, attendance: 'showed', plusOne: false, signatures: 12, sheets: 'kept', dropWhere: null },
			{ bookingKey: b.source_key, attendance: 'showed', plusOne: false, signatures: null, sheets: null, dropWhere: null }
		], null);
		expect(await appHandoffs()).toEqual([]);
	});

	test('saving again changes the one handoff, and does not add a second', async () => {
		const b = await bookingOf(AVERY, MARKET_THU);
		const entry = { bookingKey: b.source_key, attendance: 'showed' as const, plusOne: false, signatures: 12, sheets: 'handed' as const, dropWhere: null };
		await saveAfter(db, orgId, 'o', MARKET_THU, [entry], null);
		await saveAfter(db, orgId, 'o', MARKET_THU, [{ ...entry, sheets: 'dropped', dropWhere: 'Front desk', signatures: 15 }], null);
		const rows = await appHandoffs();
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ what_happened: 'Sheets left at a drop spot', where_text: 'Front desk', sheets: 6, signatures: 15 });
	});

	test('saving again with the sheets still with them, or no answer, takes the earlier handoff off, in the history', async () => {
		const b = await bookingOf(AVERY, MARKET_THU);
		const entry = { bookingKey: b.source_key, attendance: 'showed' as const, plusOne: false, signatures: 12, sheets: 'handed' as const, dropWhere: null };
		for (const now of ['kept', null] as const) {
			await saveAfter(db, orgId, 'o', MARKET_THU, [entry], null);
			expect(await appHandoffs()).toHaveLength(1);
			await saveAfter(db, orgId, 'o', MARKET_THU, [{ ...entry, sheets: now }], null);
			expect(await appHandoffs(), String(now)).toEqual([]);
		}
		const lines = await db.select().from(schema.change).where(eq(schema.change.record_key, `app:after:${b.source_key}`));
		const off = lines.filter((l) => l.after === null);
		expect(off).toHaveLength(2);
		expect(off[0].words).toBe('Handoff taken off for Avery E.: the sheets are still with them.');
	});

	test('a sheets question never asked (undefined) leaves an earlier handoff as it is', async () => {
		const b = await bookingOf(AVERY, MARKET_THU);
		const entry = { bookingKey: b.source_key, attendance: 'showed' as const, plusOne: false, signatures: 12, sheets: 'handed' as const, dropWhere: null };
		await saveAfter(db, orgId, 'o', MARKET_THU, [entry], null);
		await saveAfter(db, orgId, 'o', MARKET_THU, [{ ...entry, sheets: undefined }], null);
		expect(await appHandoffs()).toHaveLength(1);
	});

	test('the save action with the petition off posts no sheets field and keeps the earlier handoff; turning it on again changes nothing', async () => {
		const b = await bookingOf(AVERY, MARKET_THU);
		const post = async (form: Record<string, string | string[]>) =>
			outcome(async () => after.actions.save(await eventFor(db, orgId, { form: { shift: MARKET_THU, booking: b.source_key, [`att:${b.source_key}`]: 'showed', [`sig:${b.source_key}`]: '12', ...form } })));
		await post({ [`sheets:${b.source_key}`]: 'handed' });
		expect(await appHandoffs()).toHaveLength(1);
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		await post({});
		expect(await appHandoffs()).toHaveLength(1);
		// Even a hand-built post that names the field is ignored with the petition off.
		await post({ [`sheets:${b.source_key}`]: 'kept' });
		expect(await appHandoffs()).toHaveLength(1);
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		await post({ [`sheets:${b.source_key}`]: 'kept' });
		expect(await appHandoffs()).toEqual([]);
	});

	test('signatures from a hand-built post: Infinity, a negative and text are not counts', async () => {
		const b = await bookingOf(AVERY, MARKET_THU);
		for (const [sig, want] of [['Infinity', null], ['-4', 0], ['abc', null], ['11.6', 12]] as const) {
			await outcome(async () => after.actions.save(await eventFor(db, orgId, { form: { shift: MARKET_THU, booking: b.source_key, [`sig:${b.source_key}`]: sig } })));
			expect((await bookingOf(AVERY, MARKET_THU)).signatures, sig).toBe(want);
		}
	});

	test('a null note leaves the saved note as it is', async () => {
		await saveAfter(db, orgId, 'o', MARKET_THU, [], 'Keep me.');
		await saveAfter(db, orgId, 'o', MARKET_THU, [], null);
		expect((await shiftRow(MARKET_THU)).after_note).toBe('Keep me.');
	});

	test('the shift note goes on the shift, and an empty note clears it', async () => {
		await saveAfter(db, orgId, 'o', MARKET_THU, [], 'Busy morning. The table was moved inside.');
		expect((await shiftRow(MARKET_THU)).after_note).toBe('Busy morning. The table was moved inside.');
		await saveAfter(db, orgId, 'o', MARKET_THU, [], '  ');
		expect((await shiftRow(MARKET_THU)).after_note).toBeNull();
	});
});

describe('a read of the workbook never clears the shift note', () => {
	test('after_note survives a second read', async () => {
		const fresh = await testDb();
		const id = await seededGroup(fresh);
		await fresh.update(schema.shift).set({ after_note: 'Kept by the app' }).where(eq(schema.shift.source_key, MARKET_THU));
		const result = readWorkbook(makeWorkbook());
		if (!result.ok) throw new Error('the made-up workbook did not read');
		await applyRead(fresh, id, result, new Date('2025-12-02T12:00:00Z'));
		const [row] = await fresh.select().from(schema.shift).where(and(eq(schema.shift.org_id, id), eq(schema.shift.source_key, MARKET_THU)));
		expect(row.after_note).toBe('Kept by the app');
	});
});

describe('the After a shift page', () => {
	const load = async (key: string) => after.load(await eventFor(db, orgId, { path: `/after?shift=${encodeURIComponent(key)}` }));
	const page = async (key: string) => render(afterPage as never, { props: { data: await load(key), form: null } as never }).body;

	test('Shift N of M for the shifts that ended without an after-record', async () => {
		const data = (await load(MARKET_THU)) as { place: string | null; next: string | null };
		expect(data.place).toBe('Shift 1 of 2');
		expect(data.next).toBe(LIBRARY_THU);
		expect(((await load(LIBRARY_THU)) as { place: string | null }).place).toBe('Shift 2 of 2');
	});

	test('a shift with its after-record saved is not counted', async () => {
		await saveAfter(db, orgId, 'o', MARKET_THU, [], null);
		const data = (await load(LIBRARY_THU)) as { place: string | null; next: string | null };
		expect(data.place).toBe('Shift 1 of 1');
		expect(data.next).toBeNull();
		expect(((await load(MARKET_THU)) as { place: string | null }).place).toBeNull();
	});

	/** Avery's 12 signatures on Thursday, as the app holds them once the group has moved over. */
	const averyCounted = async () => {
		const b = await bookingOf(AVERY, MARKET_THU);
		await db.update(schema.booking).set({ signatures: 12 }).where(eq(schema.booking.id, b.id));
	};

	test('the page: the place in the queue, the one primary, the running total and the sheets question', async () => {
		await averyCounted();
		const body = await page(MARKET_THU);
		const t = text(body);
		expect(t).toContain('Shift 1 of 2');
		expect(t).toContain('This shift: 12 signatures. Today so far: 12.');
		expect(t).toContain('Where are the sheets now?');
		for (const w of ['Still with them', 'Handed to you', 'Left at a drop spot']) expect(t).toContain(w);
		expect(primaries(body)).toEqual(['Save and go to the next']);
		expect(body).toMatch(/<textarea[^>]*name="note"/);
	});

	test('the form preloads the saved sheets answer and drop spot', async () => {
		const a = await bookingOf(AVERY, MARKET_THU);
		const b = await bookingOf(BLAKE, MARKET_THU);
		await saveAfter(db, orgId, 'o', MARKET_THU, [
			{ bookingKey: a.source_key, attendance: 'showed', plusOne: false, signatures: 12, sheets: 'dropped', dropWhere: 'Front desk' },
			{ bookingKey: b.source_key, attendance: 'showed', plusOne: false, signatures: null, sheets: 'handed', dropWhere: null }
		], null);
		const data = (await load(MARKET_THU)) as { people: { key: string; sheets: string | null; dropWhere: string }[] };
		expect(data.people.filter((p) => p.sheets).map((p) => [p.key, p.sheets, p.dropWhere])).toEqual([
			[a.source_key, 'dropped', 'Front desk'],
			[b.source_key, 'handed', '']
		]);
		// The form shows them: each answer's radio is the one checked, and the drop spot is filled in.
		const inputs = elements(render(afterPage as never, { props: { data, form: null } as never }).body, 'input');
		const checked = inputs.filter((i) => i.attrs.type === 'radio' && i.attrs.name.startsWith('sheets:') && 'checked' in i.attrs).map((i) => [i.attrs.name, i.attrs.value]);
		expect(checked).toEqual([
			[`sheets:${a.source_key}`, 'dropped'],
			[`sheets:${b.source_key}`, 'handed']
		]);
		expect(inputs.find((i) => i.attrs.name === `where:${a.source_key}`)?.attrs.value).toBe('Front desk');
	});

	test('the last shift in the queue saves with plain Save', async () => {
		await saveAfter(db, orgId, 'o', MARKET_THU, [], null);
		const body = await page(LIBRARY_THU);
		expect(primaries(body)).toEqual(['Save']);
	});

	test('a shift on another day names that day in the running total', async () => {
		vi.setSystemTime(new Date('2025-12-06T15:00:00Z'));
		await averyCounted();
		expect(text(await page(MARKET_THU))).toContain('This shift: 12 signatures. Thursday so far: 12.');
	});

	test('Save and go to the next writes the sheets and the note, then opens the next shift', async () => {
		const a = await bookingOf(AVERY, MARKET_THU);
		const b = await bookingOf(BLAKE, MARKET_THU);
		const r = await outcome(async () =>
			after.actions.save(
				await eventFor(db, orgId, {
					form: {
						shift: MARKET_THU,
						booking: [a.source_key, b.source_key],
						[`att:${a.source_key}`]: 'showed',
						[`sig:${a.source_key}`]: '14',
						[`sheets:${a.source_key}`]: 'dropped',
						[`where:${a.source_key}`]: 'Front desk',
						[`att:${b.source_key}`]: 'late',
						[`sheets:${b.source_key}`]: 'kept',
						note: 'Rain at ten.'
					}
				})
			)
		);
		expect(r.thrown).toMatchObject({ status: 303, location: `/after?shift=${encodeURIComponent(LIBRARY_THU)}` });
		expect((await shiftRow(MARKET_THU)).after_note).toBe('Rain at ten.');
		const rows = await appHandoffs();
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ person_key: AVERY, what_happened: 'Sheets left at a drop spot', where_text: 'Front desk', signatures: 14 });
	});

	test('with no shift left, Save goes back to the schedule', async () => {
		await saveAfter(db, orgId, 'o', MARKET_THU, [], null);
		const r = await outcome(async () => after.actions.save(await eventFor(db, orgId, { form: { shift: LIBRARY_THU } })));
		expect(r.thrown).toMatchObject({ status: 303, location: '/schedule' });
	});
});

describe('receipts on /after (8.5, C1)', () => {
	const load = async (key: string) => after.load(await eventFor(db, orgId, { path: `/after?shift=${encodeURIComponent(key)}` }));
	const page = async (key: string) => render(afterPage as never, { props: { data: await load(key), form: null } as never }).body;
	const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
	const BY = `volunteer:${AVERY}`;
	const REPORT = "Avery's signature collection report: went, 34 signatures, pick up from 12 Sample St NE after 5 pm";

	/** Avery's report: went, 34 signatures, a pickup from 12 Sample St NE after 5 pm. */
	async function averyReports() {
		const b = await bookingOf(AVERY, MARKET_THU);
		// The made-up Sheet log brought Avery's sheets back on Friday, which would lock Thursday's report (R6).
		await db.delete(schema.handoff).where(and(eq(schema.handoff.org_id, orgId), eq(schema.handoff.person_key, AVERY)));
		const plan = await saveSheetPlan(db, orgId, 'o', [b.source_key], { has: 'have', sheets: 6, deliverTo: null, wantBy: null, pickupAt: null });
		if (!plan.ok) throw new Error(plan.why);
		await saveReport(db, orgId, BY, b.source_key, 'went', { went: 'yes' });
		await saveReport(db, orgId, BY, b.source_key, 'count', { signatures: 34 });
		const way = await saveWayBack(db, orgId, BY, b.source_key, { how: 'pickup', where: '12 Sample St NE', when: 'after 5 pm', whoKey: null, laterBooking: null });
		if (!way.ok) throw new Error(way.why);
		return b.source_key;
	}

	test("/after is prefilled from the volunteer's report, and Handed to you is a receipt", async () => {
		const key = await averyReports();
		// The booking's own cells blank: the report fills the card.
		await db.update(schema.booking).set({ signatures: null, attendance: null }).where(eq(schema.booking.source_key, key));
		const data = (await load(MARKET_THU)) as { people: { key: string; attendance: string | null; signatures: number | null; report: string | null }[] };
		expect(data.people.find((p) => p.key === key)).toMatchObject({ attendance: 'showed', signatures: 34, report: REPORT });
		expect(text(await page(MARKET_THU))).toContain(REPORT);
		expect(data.people.find((p) => p.key !== key)?.report).toBeNull();

		const before = await homeNumbers(db, await group());
		await db.insert(schema.member).values({ org_id: orgId, email: 'dana@example.org', role: 'organizer', name: 'Dana Organizer' });
		const entry = { bookingKey: key, attendance: 'showed' as const, plusOne: false, signatures: 34, sheets: 'handed' as const, dropWhere: null };
		await saveAfter(db, orgId, 'dana@example.org', MARKET_THU, [entry], null);
		expect(await bookingOf(AVERY, MARKET_THU)).toMatchObject({ retriever: 'Dana Organizer', with_circulator: null, in_field_hands: 34 });
		expect((await homeNumbers(db, await group())).total).toBe(before.total);
		const [plan] = await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, key));
		const stackNow = async () => (await db.select().from(schema.sheet_stack).where(eq(schema.sheet_stack.id, plan.stack_id!)))[0];
		expect((await stackNow()).closed_at).not.toBeNull();
		// Saving again moves nothing twice.
		await saveAfter(db, orgId, 'dana@example.org', MARKET_THU, [{ ...entry, sheets: 'dropped', dropWhere: 'Front desk' }], null);
		expect(await bookingOf(AVERY, MARKET_THU)).toMatchObject({ retriever: 'Dana Organizer', with_circulator: null, in_field_hands: 34 });
		// Still with them after all: the receipt comes off with the handoff.
		await saveAfter(db, orgId, 'dana@example.org', MARKET_THU, [{ ...entry, sheets: 'kept' }], null);
		expect(await bookingOf(AVERY, MARKET_THU)).toMatchObject({ retriever: null, with_circulator: 34, in_field_hands: null });
		expect((await stackNow()).closed_at).toBeNull();
		expect((await homeNumbers(db, await group())).total).toBe(before.total);
	});

	test('a receipt made elsewhere: no second handoff, the card says who has them, and Still with them keeps it', async () => {
		const key = await averyReports();
		await db.insert(schema.member).values({ org_id: orgId, email: 'dana@example.org', role: 'organizer', name: 'Dana Organizer' });
		const got = await receiveSigned(db, orgId, 'dana@example.org', [key], null);
		expect(got?.ok).toBe(true);
		const before = await homeNumbers(db, await group());
		const backs = async () => (await appHandoffs()).filter((h) => h.what_happened !== 'Blank sheets delivered');
		expect(await backs()).toHaveLength(1);
		const entry = { bookingKey: key, attendance: 'showed' as const, plusOne: false, signatures: 34, sheets: 'handed' as const, dropWhere: null };
		await saveAfter(db, orgId, 'o', MARKET_THU, [entry], null);
		expect(await backs()).toHaveLength(1);
		expect((await homeNumbers(db, await group())).total).toBe(before.total);
		expect(text(await page(MARKET_THU))).toContain('Received by Dana Organizer.');
		await saveAfter(db, orgId, 'o', MARKET_THU, [{ ...entry, sheets: 'kept' }], null);
		expect(await bookingOf(AVERY, MARKET_THU)).toMatchObject({ retriever: 'Dana Organizer', with_circulator: null, in_field_hands: 34 });
		expect(await backs()).toHaveLength(1);
	});

	test('a Retriever typed before the move is never taken back', async () => {
		const key = await averyReports();
		await db.update(schema.booking).set({ retriever: 'Casey Placeholder', in_field_hands: 34, with_circulator: null }).where(eq(schema.booking.source_key, key));
		// An after handoff from before, then Still with them: the handoff comes off, the Retriever stays.
		await db.insert(schema.handoff).values({ org_id: orgId, source_key: `app:after:${key}`, source_row: 0, person_key: AVERY, date: '2025-12-04', what_happened: 'Filled sheets picked up', sheets: 6, signatures: 34 });
		await saveAfter(db, orgId, 'o', MARKET_THU, [{ bookingKey: key, attendance: 'showed', plusOne: false, signatures: 34, sheets: 'kept', dropWhere: null }], null);
		expect(await appHandoffs()).toEqual([]);
		expect(await bookingOf(AVERY, MARKET_THU)).toMatchObject({ retriever: 'Casey Placeholder', in_field_hands: 34 });
	});

	test('Handed to you calls off a pickup nobody has taken', async () => {
		const key = await averyReports();
		await saveAfter(db, orgId, 'o', MARKET_THU, [{ bookingKey: key, attendance: 'showed', plusOne: false, signatures: 34, sheets: 'handed', dropWhere: null }], null);
		const runs = (await db.select().from(schema.sheet_run)).filter((r) => r.person_key === AVERY);
		expect(runs.map((r) => r.flag)).toEqual(['cancelled']);
	});

	test('Left at a drop spot is a receipt too', async () => {
		const key = await averyReports();
		await saveAfter(db, orgId, 'o', MARKET_THU, [{ bookingKey: key, attendance: 'showed', plusOne: false, signatures: 34, sheets: 'dropped', dropWhere: 'Front desk' }], null);
		expect(await bookingOf(AVERY, MARKET_THU)).toMatchObject({ retriever: 'o', with_circulator: null, in_field_hands: 34 });
	});

	test('a report that says they did not go prefills No-show', async () => {
		const b = await bookingOf(AVERY, MARKET_THU);
		await db.delete(schema.handoff).where(and(eq(schema.handoff.org_id, orgId), eq(schema.handoff.person_key, AVERY)));
		await saveReport(db, orgId, BY, b.source_key, 'went', { went: 'no' });
		await db.update(schema.booking).set({ attendance: null }).where(eq(schema.booking.source_key, b.source_key));
		const data = (await load(MARKET_THU)) as { people: { key: string; attendance: string | null; report: string | null }[] };
		expect(data.people.find((p) => p.key === b.source_key)).toMatchObject({ attendance: 'no-show', report: "Avery's signature collection report: did not go" });
	});
});
