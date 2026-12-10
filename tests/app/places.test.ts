import { beforeEach, describe, expect, test } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { render } from 'svelte/server';
import PlacesPage from '../../src/routes/(app)/places/+page.svelte';
import PlacePage from '../../src/routes/(app)/places/[key]/+page.svelte';
import { addPlace, archivePlace, changePlaceRules, extendShifts, placeDetail, placesList, ruleLines, ruleWords, setShiftSpots } from '../../src/lib/server/app/places';
import { placePerson } from '../../src/lib/server/app/book';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { controls, elements } from '../helpers/html';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const TODAY = '2025-12-01';

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
});

const shiftsAt = async (key: string) =>
	(await db.select().from(schema.shift).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.place_key, key)))).sort((a, b) => a.date.localeCompare(b.date));

describe('places', () => {
	test('a new regular place has its shifts for the next 4 weeks', async () => {
		const done = await addPlace(db, orgId, 'o', { name: 'Takoma Example', address: null, quadrant: 'Northwest', ward: null, once: false, days: [1, 3], date: null, times: [{ start: '17:00', end: '19:00' }], spots: 2, private: false }, TODAY);
		if ('error' in done) throw new Error(done.error);
		const shifts = await shiftsAt(done.key);
		expect(shifts.length).toBe(9);
		expect(shifts[0]).toMatchObject({ date: '2025-12-01', start_time: '17:00', end_time: '19:00', spots: 2 });
		expect(await extendShifts(db, orgId, TODAY)).toBe(0);
	});

	test("an event's page opens and lists its shifts", async () => {
		const done = await addPlace(db, orgId, 'o', { name: 'Example Fair', address: null, quadrant: null, ward: null, once: true, days: [], date: '2025-12-10', times: [{ start: '08:00', end: '10:00' }], spots: 3, private: false }, TODAY);
		if ('error' in done) throw new Error(done.error);
		const detail = await placeDetail(db, orgId, done.key, TODAY, 'America/New_York');
		expect(detail?.event?.source_key).toBe(done.key);
		expect(detail?.shifts.length).toBe(1);
	});

	test('a one-time event can be cut into shifts', async () => {
		const done = await addPlace(db, orgId, 'o', { name: 'Example Fair', address: null, quadrant: null, ward: null, once: true, days: [], date: '2025-12-10', times: [{ start: '08:00', end: '10:00' }, { start: '10:00', end: '12:00' }], spots: 3, private: true }, TODAY);
		if ('error' in done) throw new Error(done.error);
		const shifts = await db.select().from(schema.shift).where(eq(schema.shift.event_key, done.key));
		expect(shifts.map((s) => s.start_time).sort()).toEqual(['08:00', '10:00']);
		const [ev] = await db.select().from(schema.event).where(eq(schema.event.source_key, done.key));
		expect(ev).toMatchObject({ private: true, bookable: false });
	});

	test('changing days moves empty shifts and keeps a shift with someone on it', async () => {
		const done = await addPlace(db, orgId, 'o', { name: 'Rule Place', address: null, quadrant: null, ward: null, once: false, days: [2], date: null, times: [{ start: '09:00', end: '10:00' }], spots: 2, private: false }, TODAY);
		if ('error' in done) throw new Error(done.error);
		const [first] = await shiftsAt(done.key);
		const booked = await placePerson(db, orgId, 'America/New_York', { personKey: 'email:devon@example.org', shiftKey: first.source_key, source: 'organizer', by: 'o', now: new Date('2025-12-01T12:00:00Z') });
		expect(booked.ok).toBe(true);
		await changePlaceRules(db, orgId, 'o', done.key, { days: [4], times: [{ start: '09:00', end: '10:00' }], spots: 3 }, TODAY);
		const after = await shiftsAt(done.key);
		expect(after.some((s) => s.source_key === first.source_key)).toBe(true);
		const others = after.filter((s) => s.source_key !== first.source_key);
		expect(others.every((s) => new Date(`${s.date}T00:00:00Z`).getUTCDay() === 4 && s.spots === 3)).toBe(true);
	});

	test('removing a place keeps only the shifts with people on them', async () => {
		const done = await addPlace(db, orgId, 'o', { name: 'Gone Place', address: null, quadrant: null, ward: null, once: false, days: [2], date: null, times: [{ start: '09:00', end: '10:00' }], spots: 2, private: false }, TODAY);
		if ('error' in done) throw new Error(done.error);
		const [first] = await shiftsAt(done.key);
		await placePerson(db, orgId, 'America/New_York', { personKey: 'email:devon@example.org', shiftKey: first.source_key, source: 'organizer', by: 'o', now: new Date('2025-12-01T12:00:00Z') });
		const r = await archivePlace(db, orgId, 'o', done.key, TODAY);
		expect(r?.kept).toBe(1);
		expect((await shiftsAt(done.key)).map((s) => s.source_key)).toEqual([first.source_key]);
		expect(await db.select().from(schema.shift_rule).where(eq(schema.shift_rule.place_key, done.key))).toEqual([]);
	});

	test('the same slot under another key is not made twice', async () => {
		await db.insert(schema.shift_rule).values({ org_id: orgId, place_key: 'place:example market', weekday: 4, start_time: '09:00', end_time: '12:00', spots: 2 });
		await db.update(schema.shift).set({ source_key: 'other-key' }).where(eq(schema.shift.source_key, 'shift:place:example market:2025-12-04:09:00-12:00'));
		await extendShifts(db, orgId, TODAY);
		const thu = (await shiftsAt('place:example market')).filter((s) => s.date === '2025-12-04' && s.start_time === '09:00');
		expect(thu).toHaveLength(1);
	});

	test('rule words', () => {
		expect(ruleWords([{ weekday: 5, start_time: '10:00', end_time: '12:00', spots: 2 }, { weekday: 6, start_time: '10:00', end_time: '12:00', spots: 2 }])).toBe('Fri and Sat, 10 am to noon');
	});

	test('ruleLines gives one line per time, sorted by start', () => {
		const r = (weekday: number, start_time: string, end_time: string) => ({ weekday, start_time, end_time, spots: 2 });
		expect(ruleLines([r(1, '14:00', '16:00'), r(3, '14:00', '16:00'), r(5, '14:00', '16:00'), r(6, '09:00', '11:00')])).toEqual([
			{ time: '9 to 11 am', days: 'Sat' },
			{ time: '2 to 4 pm', days: 'Mon, Wed, Fri' }
		]);
		expect(ruleLines([])).toEqual([]);
	});

	test('spots never go below the booked count', async () => {
		const done = await addPlace(db, orgId, 'o', { name: 'Spot Place', address: null, quadrant: null, ward: null, once: false, days: [2], date: null, times: [{ start: '09:00', end: '10:00' }], spots: 3, private: false }, TODAY);
		if ('error' in done) throw new Error(done.error);
		const [first] = await shiftsAt(done.key);
		for (const who of ['devon', 'casey']) {
			const b = await placePerson(db, orgId, 'America/New_York', { personKey: `email:${who}@example.org`, shiftKey: first.source_key, source: 'organizer', by: 'o', now: new Date('2025-12-01T12:00:00Z') });
			expect(b.ok).toBe(true);
		}
		expect(await setShiftSpots(db, orgId, 'o', first.source_key, 1)).toEqual({ error: '2 people are booked. Move someone first.' });
		const ok = await setShiftSpots(db, orgId, 'o', first.source_key, 2);
		expect(ok).toMatchObject({ words: expect.stringContaining('2 spots') });
		const detail = await placeDetail(db, orgId, done.key, TODAY, 'America/New_York');
		expect(detail?.shifts.find((s) => s.key === first.source_key)).toMatchObject({ booked: 2, spots: 2 });
		expect(detail?.shifts.find((s) => s.key !== first.source_key)?.booked).toBe(0);
	});
});

const text = (b: string) => b.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const card = (over: Record<string, unknown> = {}) => ({
	key: 'place:example market', kind: 'place', name: 'Example Market', address: null, area: 'NW', private: false,
	pattern: 'Thu, 9 am to noon', lines: [{ time: '9 am to noon', days: 'Thu' }], spots: 2, next: null, ...over
});
/** Each hours line as [time, days], read from the term and its description. */
const hours = (b: string) => {
	const dt = elements(b, 'dt').map((e) => e.text);
	const dd = elements(b, 'dd').map((e) => e.text);
	return dt.map((t, i) => [t, dd[i]]);
};
/** Whether each stepper button is disabled, found by its spoken name. */
const stepper = (b: string) => {
	const named = (start: string) => controls(b).find((c) => (c.attrs['aria-label'] ?? '').startsWith(start))!;
	return { fewer: 'disabled' in named('One fewer spot').attrs, more: 'disabled' in named('One more spot').attrs };
};
const listHtml = (places: unknown[], moved: boolean) =>
	render(PlacesPage, { props: { data: { today: '2025-12-03', q: '', kind: 'all', counts: { all: places.length, places: places.length, events: 0 }, places, regular: places.length, events: 0, moved } as never } as never }).body;

describe('the places list', () => {
	test('hours read one line per time, the days after it', () => {
		const b = listHtml([card({ lines: [{ time: '9 to 11 am', days: 'Sat' }, { time: '2 to 4 pm', days: 'Mon, Wed, Fri' }] })], true);
		expect(hours(b)).toEqual([
			['9 to 11 am', 'Sat'],
			['2 to 4 pm', 'Mon, Wed, Fri']
		]);
	});

	test('a place with no shifts coming up links to Add days and times when moved', () => {
		const b = listHtml([card()], true);
		expect(text(b)).toContain('No shifts coming up');
		const add = controls(b).find((c) => c.text === 'Add days and times');
		expect(add?.attrs.href).toBe('/places/place%3Aexample%20market?edit=1&from=%2Fplaces');
		expect(add?.attrs).toHaveProperty('data-job');
	});

	test('a synced or mirror place with no shifts says to add them in the workbook', () => {
		const b = listHtml([card()], false);
		expect(text(b)).toContain('No shifts coming up. Add shifts in the workbook.');
		expect(b).not.toContain('Add days and times');
	});

	test('the tomorrow line links to the schedule at that place', () => {
		const next = { key: 's', date: '2025-12-04', start: '09:00', end: '12:00', spots: 3, where: {}, people: [], gone: [], open: 3 };
		const b = listHtml([card({ next })], true);
		const tomorrow = controls(b).find((c) => c.text.startsWith('Tomorrow: 3 spots open'));
		expect(tomorrow?.attrs.href).toBe('/schedule?day=2025-12-04#place-place-example-market');
	});
});

const shift = (over: Record<string, unknown> = {}) => ({
	key: 'shift:a', date: '2025-12-04', start: '09:00', end: '12:00', spots: 2, open: 2, booked: 0, people: [], gone: [],
	where: { kind: 'place', key: 'place:example market', name: 'Example Market', address: null, private: false }, ...over
});
const detailHtml = (shifts: unknown[], moved = true) =>
	render(PlacePage, {
		props: { data: { place: { name: 'Example Market', address: null, days: null }, event: null, rules: [], said: [], shifts, key: 'place:example market', today: '2025-12-03', pattern: '', lines: [{ time: '9 am to noon', days: 'Thu' }], values: null, editing: false, moved } as never, form: null } as never
	}).body;

describe('the place page', () => {
	test('the stepper is two forms posting spots one lower and one higher', () => {
		const b = detailHtml([shift()]);
		const forms = elements(b, 'form')
			.filter((f) => f.attrs.action === '?/spots')
			.map((f) => Object.fromEntries(elements(f.html, 'input').map((i) => [i.attrs.name, i.attrs.value])));
		expect(forms).toEqual([
			{ shift: 'shift:a', spots: '1' },
			{ shift: 'shift:a', spots: '3' }
		]);
	});

	test('the minus is disabled at the booked count and the hint says why', () => {
		const people = [{ short: 'Devon', state: 'booked' }, { short: 'Casey', state: 'booked' }];
		const b = detailHtml([shift({ spots: 2, booked: 2, open: 0, people })]);
		expect(stepper(b)).toEqual({ fewer: true, more: false });
		expect(text(b)).toContain('2 people are booked. Move someone first.');
	});

	test('with room above the booked count the minus works and there is no hint', () => {
		const b = detailHtml([shift({ spots: 3, booked: 1, open: 2, people: [{ short: 'Devon', state: 'booked' }] })]);
		expect(stepper(b)).toEqual({ fewer: false, more: false });
		expect(text(b)).not.toContain('Move someone first');
	});

	test('a synced group sees no stepper', () => {
		const b = detailHtml([shift()], false);
		expect(elements(b, 'form').filter((f) => f.attrs.action === '?/spots')).toEqual([]);
		expect(controls(b).filter((c) => /^One (fewer|more) spot/.test(c.attrs['aria-label'] ?? ''))).toEqual([]);
	});

});

describe('what volunteers said about a place', () => {
	const said = async (shiftKey: string, n: number, extra: Partial<typeof schema.shift_report.$inferInsert> = {}) =>
		db.insert(schema.shift_report).values({
			org_id: orgId,
			booking_key: `booking:made-up-${shiftKey}-${n}`,
			person_key: 'email:casey@example.org',
			shift_key: shiftKey,
			went: 'yes',
			answered_by: 'volunteer:x',
			finished_at: new Date(`2025-11-${10 + n}T18:00:00Z`),
			...extra
		});

	test('a place page lists the last five reports about it', async () => {
		const done = await addPlace(db, orgId, 'o', { name: 'Said Place', address: null, quadrant: null, ward: null, once: false, days: [1, 2, 3], date: null, times: [{ start: '09:00', end: '10:00' }], spots: 2, private: false }, '2025-11-01');
		if ('error' in done) throw new Error(done.error);
		const shifts = await shiftsAt(done.key);
		for (let i = 0; i < 7; i++) await said(shifts[i].source_key, i, { busy: 'busy', go_back: 'yes', note: `Note ${i}` });
		// Nothing said, and not finished: neither is listed.
		await said(shifts[7].source_key, 7, { busy: null, go_back: null, note: null });
		await said(shifts[8].source_key, 8, { busy: 'some', finished_at: null });
		await said('shift:elsewhere', 9, { note: 'Elsewhere' });
		const detail = await placeDetail(db, orgId, done.key, TODAY, 'America/New_York');
		expect(detail?.said.length).toBe(5);
		expect(detail?.said.map((s) => s.note)).toEqual(['Note 6', 'Note 5', 'Note 4', 'Note 3', 'Note 2']);
		expect(detail?.said[0]).toMatchObject({ name: 'Casey P.', date: shifts[6].date, busy: 'busy', goBack: 'yes' });
		const html = render(PlacePage, { props: { data: { ...detail, lines: [], values: null, editing: false, moved: true } as never, form: null } as never }).body;
		expect(html).toContain('What volunteers said');
		expect(html).toContain('Note 6');
	});

	test('a place with nothing said shows no such section', async () => {
		const done = await addPlace(db, orgId, 'o', { name: 'Quiet Place', address: null, quadrant: null, ward: null, once: false, days: [1], date: null, times: [{ start: '09:00', end: '10:00' }], spots: 2, private: false }, TODAY);
		if ('error' in done) throw new Error(done.error);
		const detail = await placeDetail(db, orgId, done.key, TODAY, 'America/New_York');
		expect(detail?.said).toEqual([]);
		const html = render(PlacePage, { props: { data: { ...detail, lines: [], values: null, editing: false, moved: true } as never, form: null } as never }).body;
		expect(html).not.toContain('What volunteers said');
	});
});

