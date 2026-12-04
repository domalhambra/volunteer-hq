import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { saveAfter } from '../../src/lib/server/app/after';
import { moveOver } from '../../src/lib/server/app/settings';
import { applyRead } from '../../src/lib/server/mirror/store';
import { readWorkbook } from '../../src/lib/workbook/read';
import { makeWorkbook } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, outcome } from '../helpers/event';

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

	test('the page: the place in the queue, the one primary, the running total and the sheets question', async () => {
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
		const body = await page(MARKET_THU);
		expect(body).toMatch(new RegExp(`name="sheets:${a.source_key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" value="dropped" checked`));
		expect(body).toMatch(new RegExp(`name="sheets:${b.source_key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" value="handed" checked`));
		expect(body).toMatch(/name="where:[^"]*" value="Front desk"/);
	});

	test('the last shift in the queue saves with plain Save', async () => {
		await saveAfter(db, orgId, 'o', MARKET_THU, [], null);
		const body = await page(LIBRARY_THU);
		expect(primaries(body)).toEqual(['Save']);
	});

	test('a shift on another day names that day in the running total', async () => {
		vi.setSystemTime(new Date('2025-12-06T15:00:00Z'));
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
