import { afterEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { addDays, todayIn, weekday } from '../../src/lib/schedule/dates';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { appendRow, checkRow, writePlaceRow, writeRow } from '../../src/lib/server/sync/sheets';
import { RUNS, type SaveContext } from '../../src/lib/server/next/saves';
import { readPlaceTimeState, runPlaceTimes } from '../../src/lib/server/next/saves/placeTimes';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import { SAVES, type SaveName, type Saved } from '../../src/lib/next/saves';
import {
	DISPLAY_SHIFTS_HEADER,
	DISPLAYED_THROUGH_HEADER,
	END_TIME_HEADER,
	PRIORITY_HEADER,
	SEND_HEADER,
	SPOTS_PER_SHIFT_HEADER,
	START_TIME_HEADER,
	STATUS_HEADER,
	type Cell,
	type Workbook
} from '../../src/lib/workbook/shape';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

afterEach(() => {
	vi.restoreAllMocks();
	delete process.env.VHQ_DEV;
});

const BY = 'organizer@example.org';
const NOW = new Date('2025-12-04T08:00:00-05:00');
const BANNED = /\b(it|them|they|this|here)\b/i;

function fd(entries: Record<string, string | string[]>): FormData {
	const form = new FormData();
	for (const [k, v] of Object.entries(entries)) {
		if (Array.isArray(v)) for (const each of v) form.append(k, each);
		else form.set(k, v);
	}
	return form;
}

function assertCleanWords(words: string) {
	expect(words, `em dash in: ${words}`).not.toContain('—');
	expect(words, `banned word in: ${words}`).not.toMatch(BANNED);
}

type BatchCall = {
	valueInputOption: string;
	data: { range: string; values: unknown[][] }[];
};
/** The first half of a row's write: its text cells, RAW or typed with an apostrophe when a clock time is among them. */
const isTextBatch = (c: BatchCall) => c.valueInputOption === 'RAW' || c.data.some((d) => String(d.values?.[0]?.[0] ?? '').startsWith("'"));

function buildTimesWorkbook(opts: {
	displayedThrough?: string;
	sendHeader?: string;
	displayShiftsHeader?: string;
} = {}): Workbook {
	const base = syncedWorkbook();
	const sendHeader = opts.sendHeader ?? SEND_HEADER;
	const displayShiftsHeader = opts.displayShiftsHeader ?? DISPLAY_SHIFTS_HEADER;
	const headers = [
		'Name',
		'Type',
		STATUS_HEADER,
		'Area',
		'Quadrant',
		'Address',
		'Days (locations)',
		'Date (events)',
		START_TIME_HEADER,
		END_TIME_HEADER,
		'Hours',
		SPOTS_PER_SHIFT_HEADER,
		displayShiftsHeader,
		DISPLAYED_THROUGH_HEADER,
		'Notes',
		sendHeader,
		PRIORITY_HEADER
	];
	const row = (r: Record<string, Cell>) => headers.map((h) => r[h] ?? null);

	const placesRows: Cell[][] = [
		headers,
		row({
			Name: 'Test Plaza',
			Type: 'Location',
			[STATUS_HEADER]: 'Active',
			Area: 'Ward 2',
			Quadrant: 'NW',
			Address: '100 Test Plaza NW',
			'Days (locations)': 'Fri',
			[START_TIME_HEADER]: '4pm',
			[END_TIME_HEADER]: '6pm',
			Hours: '4–6pm',
			[SPOTS_PER_SHIFT_HEADER]: 2,
			[displayShiftsHeader]: false,
			[DISPLAYED_THROUGH_HEADER]: opts.displayedThrough ?? 'Thu, Dec 18',
			Notes: 'Meet by the north steps.',
			[sendHeader]: true,
			[PRIORITY_HEADER]: false
		}),
		row({
			Name: 'Example Market',
			Type: 'Location',
			[STATUS_HEADER]: 'Active',
			Area: 'Ward 6',
			Quadrant: 'SE',
			Address: '200 Example Ave SE',
			'Days (locations)': 'Mon, Wed',
			[START_TIME_HEADER]: '10am',
			[END_TIME_HEADER]: '12pm',
			Hours: '10am–12pm',
			[SPOTS_PER_SHIFT_HEADER]: 2,
			[displayShiftsHeader]: false,
			[DISPLAYED_THROUGH_HEADER]: 'Thu, Dec 18',
			Notes: 'South corner.',
			[sendHeader]: true,
			[PRIORITY_HEADER]: false
		}),
		row({
			Name: 'Example Market',
			Type: 'Location',
			[STATUS_HEADER]: 'Active',
			Area: 'Ward 6',
			Quadrant: 'SE',
			Address: '200 Example Ave SE',
			'Days (locations)': 'Sat',
			[START_TIME_HEADER]: '1pm',
			[END_TIME_HEADER]: '3pm',
			Hours: '1–3pm',
			[SPOTS_PER_SHIFT_HEADER]: 3,
			[displayShiftsHeader]: false,
			[DISPLAYED_THROUGH_HEADER]: 'Thu, Dec 18',
			Notes: 'South corner.',
			[sendHeader]: true,
			[PRIORITY_HEADER]: false
		}),
		row({
			Name: 'Winter Street Fair',
			Type: 'Event',
			[STATUS_HEADER]: 'Active',
			Area: 'Ward 1',
			Quadrant: 'NW',
			Address: '400 Union Ave NW',
			'Date (events)': 45998, // 2025-12-07
			[START_TIME_HEADER]: '10am',
			[END_TIME_HEADER]: '2pm',
			Hours: '10am–2pm',
			[SPOTS_PER_SHIFT_HEADER]: 3,
			[displayShiftsHeader]: false,
			[DISPLAYED_THROUGH_HEADER]: 'Sun, Dec 7',
			Notes: 'South tent.',
			[sendHeader]: true,
			[PRIORITY_HEADER]: false
		})
	];

	const wb: Workbook = { ...base, Places: placesRows };
	delete wb.Locations;
	delete wb.Events;
	return wb;
}

async function setup(opts: {
	displayedThrough?: string;
	sendHeader?: string;
	displayShiftsHeader?: string;
	failNextRaw?: boolean;
} = {}) {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const db = await testDb();
	const wb = buildTimesWorkbook(opts);
	const g = sheetsHolding(wb, syncedCompute);
	const batchCalls: BatchCall[] = [];
	let failRaw = Boolean(opts.failNextRaw);

	const colIndex = (l: string) => [...l].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
	const testFetch = (async (input: string | URL | Request, init?: RequestInit) => {
		const url = String(input);
		if (url.includes('values:batchUpdate') && init?.body) {
			const body = JSON.parse(String(init.body)) as BatchCall;
			batchCalls.push(body);
			if (failRaw && isTextBatch(body)) {
				failRaw = false;
				return new Response('err', { status: 500 });
			}
			const hasBool = body.data.some((d) => typeof d.values?.[0]?.[0] === 'boolean');
			if (hasBool) {
				const nonBool: typeof body.data = [];
				for (const d of body.data) {
					if (typeof d.values?.[0]?.[0] === 'boolean') {
						const m = /^'((?:[^']|'')*)'!([A-Z]+)(\d+)$/.exec(d.range)!;
						const tab = m[1].replaceAll("''", "'");
						const row = ((g.wb[tab] ??= [])[Number(m[3]) - 1] ??= []);
						row[colIndex(m[2])] = d.values[0][0] as boolean;
					} else {
						nonBool.push(d);
					}
				}
				if (nonBool.length === 0) return Response.json({});
				return g.fetch(input, { ...init, body: JSON.stringify({ ...body, data: nonBool }) });
			}
		}
		return g.fetch(input, init);
	}) as typeof fetch;

	const testWriter = {
		writeRow: ((w, t, i, c, o = {}) => writeRow(w, t, i, c, { ...o, token, fetch: testFetch })) as typeof writeRow,
		appendRow: ((w, t, i, c, o = {}) => appendRow(w, t, i, c, { ...o, token, fetch: testFetch })) as typeof appendRow,
		checkRow: ((w, t, i, e, o = {}) => checkRow(w, t, i, e, { ...o, token, fetch: testFetch })) as typeof checkRow,
		writePlaceRow: ((w, t, c, o = {}) => writePlaceRow(w, t, c, { ...o, token, fetch: testFetch })) as typeof writePlaceRow
	};

	const orgId = await seededGroup(db, shown(g.wb, syncedCompute));
	await db.update(schema.org).set({ mode: 'synced', workbook_id: 'wb-times-1' }).where(eq(schema.org.id, orgId));
	const [org] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	const ctx = (now = NOW): SaveContext => ({ db, org, by: BY, now });
	const run = (name: SaveName, entries: Record<string, string | string[]>, now = NOW): Promise<Saved> =>
		RUNS[name]!(ctx(now), fd(entries));
	const drain = (now = NOW) => drainWrites(db, orgId, now, testWriter, () => now);
	const reread = (now = NOW) => runRead(db, orgId, now, testFetch, { token });
	const placeCol = (header: string) => (g.wb.Places[0] as string[]).indexOf(header);
	const placeRows = (name: string) => g.wb.Places.slice(1).filter((r) => String(r[placeCol('Name')] ?? '') === name);

	return {
		db,
		org,
		orgId,
		g,
		ctx,
		testWriter,
		batchCalls,
		setFailRaw: (v: boolean) => {
			failRaw = v;
		},
		run,
		drain,
		reread,
		placeCol,
		placeRows
	};
}

describe('SAVES contract and email safety', () => {
	test('placeTimes and addPlace are marked emails: never', () => {
		expect(SAVES.placeTimes.emails).toBe('never');
		expect(SAVES.addPlace.emails).toBe('never');
	});
});

describe('tick ordering guarantee (the tick comes last)', () => {
	test('on update and append, RAW days and times always land before USER_ENTERED spots, Info is in Order, and Display Shifts', async () => {
		const { batchCalls, g, run, drain, placeCol } = await setup();

		// Update row 1 AND add row 2 on Test Plaza.
		const res = await run('placeTimes', {
			place: 'place:test plaza',
			days: ['Mon, Wed', 'Sat'],
			start: ['09:00', '10:00'],
			end: ['15:00', '14:00'],
			spots: ['2', '3']
		});
		expect(res.ok).toBe(true);
		if (!res.ok) return;
		assertCleanWords(res.words);
		expect(res.words).toContain('within about five minutes');

		batchCalls.length = 0;
		expect(await drain()).toEqual({ written: 2, failed: 0 });

		const headers = g.wb.Places[0] as string[];
		const colLetter = (h: string) => {
			let n = headers.indexOf(h) + 1;
			let s = '';
			while (n > 0) {
				const rem = (n - 1) % 26;
				s = String.fromCharCode(65 + rem) + s;
				n = Math.floor((n - 1) / 26);
			}
			return s;
		};
		const daysL = colLetter('Days (locations)');
		const startL = colLetter(START_TIME_HEADER);
		const endL = colLetter(END_TIME_HEADER);
		const spotsL = colLetter(SPOTS_PER_SHIFT_HEADER);
		const tickL = colLetter(DISPLAY_SHIFTS_HEADER);

		// For each row written (row 2 update, row 6 append), RAW call precedes USER_ENTERED call.
		expect(batchCalls.length).toBeGreaterThanOrEqual(4);
		const seenRawByRow = new Map<string, Set<string>>();
		let tickCount = 0;
		for (const call of batchCalls) {
			const colsByRow = new Map<string, Set<string>>();
			for (const d of call.data) {
				const m = /!([A-Z]+)(\d+)$/.exec(d.range)!;
				const s = colsByRow.get(m[2]) ?? new Set();
				s.add(m[1]);
				colsByRow.set(m[2], s);
			}
			for (const [rowNum, cols] of colsByRow.entries()) {
				if (isTextBatch(call)) {
					expect(cols.has(tickL)).toBe(false);
					const prev = seenRawByRow.get(rowNum) ?? new Set();
					for (const c of cols) prev.add(c);
					seenRawByRow.set(rowNum, prev);
				} else {
					if (cols.has(tickL)) {
						tickCount += 1;
						const priorRaw = seenRawByRow.get(rowNum) ?? new Set();
						expect(priorRaw.has(daysL)).toBe(true);
						expect(priorRaw.has(startL)).toBe(true);
						expect(priorRaw.has(endL)).toBe(true);
						// On append (row 6), Spots per shift lands in the exact same USER_ENTERED call.
						if (rowNum !== '2') expect(cols.has(spotsL)).toBe(true);
					}
				}
			}
		}
		expect(tickCount).toBe(2);

		// Verify exact dropdown cell values on both rows.
		const row1 = g.wb.Places[1];
		expect(row1[placeCol('Days (locations)')]).toBe('Mon, Wed');
		expect(row1[placeCol(START_TIME_HEADER)]).toBe('9am');
		expect(row1[placeCol(END_TIME_HEADER)]).toBe('3pm');
		expect(row1[placeCol(DISPLAY_SHIFTS_HEADER)]).toBe(true);

		const row2 = g.wb.Places[g.wb.Places.length - 1];
		expect(row2[placeCol('Name')]).toBe('Test Plaza');
		expect(row2[placeCol('Days (locations)')]).toBe('Sat');
		expect(row2[placeCol(START_TIME_HEADER)]).toBe('10am');
		expect(row2[placeCol(END_TIME_HEADER)]).toBe('2pm');
		expect(row2[placeCol(SPOTS_PER_SHIFT_HEADER)]).toBe(3);
		expect(row2[placeCol(SEND_HEADER)]).toBe(true);
		expect(row2[placeCol(DISPLAY_SHIFTS_HEADER)]).toBe(true);
	});

	test('when the RAW batch fails, Display Shifts is never sent and stays unticked', async () => {
		const { g, run, drain, setFailRaw, placeCol, placeRows } = await setup();

		const res = await run('placeTimes', {
			place: 'place:test plaza',
			days: ['Tue, Thu'],
			start: ['10:00'],
			end: ['14:00'],
			spots: ['3']
		});
		expect(res.ok).toBe(true);

		setFailRaw(true);
		const drained = await drain();
		expect(drained).toEqual({ written: 0, failed: 1 });
		// Tick NEVER landed in the sheet because the RAW half failed first.
		expect(placeRows('Test Plaza')[0][placeCol(DISPLAY_SHIFTS_HEADER)]).toBe(false);
		expect(g.wb.Places[1][placeCol(START_TIME_HEADER)]).toBe('4pm');
	});
});

describe('no ID column on Places: content matching, multi-set add, chained writes, and old Sandbox column names', () => {
	test('addPlace with two sets of times works without an ID column and retries find each row by its own times', async () => {
		const { g, run, drain, placeCol, placeRows } = await setup({
			sendHeader: 'Ready for Shifts',
			displayShiftsHeader: 'Create Shifts'
		});

		const addTwo = await run('addPlace', {
			name: 'Birch Park',
			address: '12 Birch St NW',
			ward: '3',
			quadrant: 'NW',
			days: ['Mon, Wed', 'Sat'],
			start: ['09:00', '10:00'],
			end: ['12:00', '14:00'],
			spots: ['2', '3']
		});
		expect(addTwo.ok).toBe(true);
		if (!addTwo.ok) return;
		assertCleanWords(addTwo.words);
		expect(addTwo.words).toContain('within about five minutes');

		expect(await drain()).toEqual({ written: 2, failed: 0 });
		const birchRows = placeRows('Birch Park');
		expect(birchRows).toHaveLength(2);
		expect(birchRows[0][placeCol('Days (locations)')]).toBe('Mon, Wed');
		expect(birchRows[0][placeCol(START_TIME_HEADER)]).toBe('9am');
		expect(birchRows[0][placeCol('Ready for Shifts')]).toBe(true);
		expect(birchRows[0][placeCol('Create Shifts')]).toBe(true);
		expect(birchRows[1][placeCol('Days (locations)')]).toBe('Sat');
		expect(birchRows[1][placeCol(START_TIME_HEADER)]).toBe('10am');
		expect(birchRows[1][placeCol('Ready for Shifts')]).toBe(true);
		expect(birchRows[1][placeCol('Create Shifts')]).toBe(true);

		// Retrying either append finds its own row by times and does not add a duplicate row
		const retryRow1 = await appendRow(
			'wb-times-1',
			'Places',
			'ignored',
			{
				Name: 'Birch Park',
				Type: 'Location',
				'Days (locations)': 'Mon, Wed',
				[START_TIME_HEADER]: '9am',
				[END_TIME_HEADER]: '12pm',
				[SPOTS_PER_SHIFT_HEADER]: '2',
				[SEND_HEADER]: 'TRUE',
				[DISPLAY_SHIFTS_HEADER]: 'TRUE'
			},
			{ token, fetch: g.fetch }
		);
		expect(retryRow1).toEqual({ ok: true });
		expect(placeRows('Birch Park')).toHaveLength(2);
	});

	test('two queued writes to one row where the first changes match cells: second looks for what the first left, and works with old Sandbox column names', async () => {
		const { run, drain, placeCol, placeRows } = await setup({
			sendHeader: 'Ready for Shifts',
			displayShiftsHeader: 'Create Shifts'
		});

		// Write 1 changes Days, Start time, End time (match cells!) without draining yet
		const w1 = await run(
			'placeTimes',
			{
				place: 'place:test plaza',
				days: ['Tue, Thu'],
				start: ['10:00'],
				end: ['14:00'],
				spots: ['3']
			},
			NOW
		);
		expect(w1.ok).toBe(true);

		// Write 2 (queued BEFORE Write 1 drains!) sets Priority TRUE on the same row: must look for Tue, Thu 10am-2pm!
		const w2 = await run(
			'placePriority',
			{ place: 'place:test plaza', on: '1' },
			new Date(NOW.getTime() + 1000)
		);
		expect(w2.ok).toBe(true);

		expect(await drain(new Date(NOW.getTime() + 2000))).toEqual({ written: 2, failed: 0 });
		const plaza = placeRows('Test Plaza')[0];
		expect(plaza[placeCol('Days (locations)')]).toBe('Tue, Thu');
		expect(plaza[placeCol(START_TIME_HEADER)]).toBe('10am');
		expect(plaza[placeCol(END_TIME_HEADER)]).toBe('2pm');
		expect(plaza[placeCol('Create Shifts')]).toBe(true);
		expect(plaza[placeCol(PRIORITY_HEADER)]).toBe(true);
	});

	test('placeTimes refuses immediately in plain words when the Places row changed before the next check', async () => {
		const { ctx, testWriter, placeCol, placeRows } = await setup();
		placeRows('Test Plaza')[0][placeCol('Days (locations)')] = 'Sun';

		const refused = await runPlaceTimes(
			ctx(),
			fd({
				place: 'place:test plaza',
				days: ['Mon'],
				start: ['09:00'],
				end: ['12:00'],
				spots: ['2']
			}),
			testWriter
		);
		expect(refused).toEqual({
			ok: false,
			why: 'Not saved. Test Plaza changed on the Places tab since the last check. Try again in a minute.'
		});
		if (!refused.ok) assertCleanWords(refused.why);
	});
});

describe('removing a time, hide/show interaction, and never making shifts on synced groups', () => {
	test('removing a time sets Info is in Order FALSE and Spots per shift 0, keeps row, and showPlace skips it after hide and show (while ticking Display Shifts on active row)', async () => {
		const { db, orgId, g, run, drain, reread, placeCol, placeRows } = await setup();
		const initialRowCount = g.wb.Places.length;
		const shiftsBefore = await forOrg(db, orgId).select(schema.shift);

		// Remove the Sat row on Example Market, keeping Mon, Wed (updated to 3 spots).
		const res = await run('placeTimes', {
			place: 'place:example market',
			days: ['Mon, Wed'],
			start: ['10:00'],
			end: ['12:00'],
			spots: ['3']
		});
		expect(res.ok).toBe(true);
		if (!res.ok) return;
		assertCleanWords(res.words);

		// App NEVER makes shifts itself on a real synced group.
		expect(await forOrg(db, orgId).select(schema.shift)).toEqual(shiftsBefore);

		expect(await drain()).toEqual({ written: 2, failed: 0 });
		// Row was NEVER deleted.
		expect(g.wb.Places.length).toBe(initialRowCount);

		const [row1, row2] = placeRows('Example Market');
		expect(row1[placeCol(SPOTS_PER_SHIFT_HEADER)]).toBe(3);
		expect(row1[placeCol(SEND_HEADER)]).toBe(true);
		expect(row1[placeCol(DISPLAY_SHIFTS_HEADER)]).toBe(true);

		expect(row2[placeCol(SEND_HEADER)]).toBe(false);
		expect(row2[placeCol(SPOTS_PER_SHIFT_HEADER)]).toBe(0);
		expect(row2[placeCol(DISPLAY_SHIFTS_HEADER)]).toBe(false);

		// Simulate the script finishing and clearing row1's tick, then reread.
		row1[placeCol(DISPLAY_SHIFTS_HEADER)] = false;
		await reread(new Date(NOW.getTime() + 60_000));

		// Hide the location, then show it again: row1 turns back on AND ticks Display Shifts; removed row2 STAYS off with 0 spots!
		const hideRes = await run('showPlace', { place: 'place:example market', on: '0' }, new Date(NOW.getTime() + 120_000));
		expect(hideRes.ok).toBe(true);
		expect(await drain(new Date(NOW.getTime() + 120_000))).toEqual({ written: 1, failed: 0 });
		expect(row1[placeCol(SEND_HEADER)]).toBe(false);
		expect(row2[placeCol(SEND_HEADER)]).toBe(false);

		const showRes = await run('showPlace', { place: 'place:example market', on: '1' }, new Date(NOW.getTime() + 180_000));
		expect(showRes.ok).toBe(true);
		expect(await drain(new Date(NOW.getTime() + 180_000))).toEqual({ written: 1, failed: 0 });
		expect(row1[placeCol(SEND_HEADER)]).toBe(true);
		expect(row1[placeCol(DISPLAY_SHIFTS_HEADER)]).toBe(true);
		expect(row2[placeCol(SEND_HEADER)]).toBe(false);
		expect(row2[placeCol(SPOTS_PER_SHIFT_HEADER)]).toBe(0);
		expect(row2[placeCol(DISPLAY_SHIFTS_HEADER)]).toBe(false);
	});

	test('removing the first row of a multi-row place keeps the first sheet row active with the remaining time and avoids duplicate match cells', async () => {
		const { run, drain, placeCol, placeRows } = await setup();

		// Remove Mon/Wed (row 1) and keep only Sat 1-3pm (row 2).
		const res = await run('placeTimes', {
			place: 'place:example market',
			days: ['Sat'],
			start: ['13:00'],
			end: ['15:00'],
			spots: ['3']
		});
		expect(res.ok).toBe(true);
		expect(await drain()).toEqual({ written: 2, failed: 0 });

		const [row1, row2] = placeRows('Example Market');
		expect(row1[placeCol('Days (locations)')]).toBe('Sat');
		expect(row1[placeCol(START_TIME_HEADER)]).toBe('1pm');
		expect(row1[placeCol(END_TIME_HEADER)]).toBe('3pm');
		expect(row1[placeCol(SPOTS_PER_SHIFT_HEADER)]).toBe(3);
		expect(row1[placeCol(SEND_HEADER)]).toBe(true);
		expect(row2[placeCol(SEND_HEADER)]).toBe(false);
		expect(row2[placeCol(SPOTS_PER_SHIFT_HEADER)]).toBe(0);
		expect(row2[placeCol('Days (locations)')]).toBe('');
	});
});

describe('booked shifts warning, pending status, script reason, and Undo', () => {
	test('names displaced booked volunteers with full names and dates, tracks pending tick, reads script refusal reason, and handles Undo before and after a script run', async () => {
		const { db, org, orgId, g, run, drain, reread, placeCol, placeRows } = await setup({
			displayedThrough: 'Not displayed: Start time is missing.'
		});

		const [plaza] = await forOrg(db, orgId).select(schema.place, eq(schema.place.source_key, 'place:test plaza'));
		const initialSnap = await readPlaceTimeState(db, org, { kind: 'place', row: plaza });
		expect(initialSnap.tickPending).toBe(false);
		expect(initialSnap.scriptIssues).toHaveLength(1);
		expect(initialSnap.scriptIssues[0].reason).toBe('Not displayed: Start time is missing.');

		// Change Test Plaza from Fri 4-6pm to Mon 9am-1pm (changing match cells!).
		const res = await run('placeTimes', {
			place: 'place:test plaza',
			days: ['Mon'],
			start: ['09:00'],
			end: ['13:00'],
			spots: ['2']
		});
		expect(res.ok).toBe(true);
		if (!res.ok) return;
		assertCleanWords(res.words);

		// While write/tick is pending, readPlaceTimeState reports tickPending = true and hides stale script issue.
		const pendingSnap = await readPlaceTimeState(db, org, { kind: 'place', row: plaza });
		expect(pendingSnap.tickPending).toBe(true);
		expect(pendingSnap.scriptIssues).toEqual([]);

		// Drain to the sheet: still pending until a read shows Display Shifts cleared!
		expect(await drain()).toEqual({ written: 1, failed: 0 });
		expect(placeRows('Test Plaza')[0][placeCol(DISPLAY_SHIFTS_HEADER)]).toBe(true);

		// Simulate the script running: clears Display Shifts and sets a plain date in Shifts displayed through.
		placeRows('Test Plaza')[0][placeCol(DISPLAY_SHIFTS_HEADER)] = false;
		placeRows('Test Plaza')[0][placeCol(DISPLAYED_THROUGH_HEADER)] = 'Thu, Dec 18';
		await reread(new Date(NOW.getTime() + 60_000));

		const settledSnap = await readPlaceTimeState(db, org, { kind: 'place', row: plaza });
		expect(settledSnap.tickPending).toBe(false);
		expect(settledSnap.scriptIssues).toEqual([]);

		// Undo AFTER the script ran: looks for Mon 9am-1pm, puts Fri 4pm-6pm back, ticks Display Shifts again.
		const undone = await run('undo', { change: res.change! }, new Date(NOW.getTime() + 120_000));
		expect(undone.ok).toBe(true);
		if (!undone.ok) return;
		assertCleanWords(undone.words);
		expect(undone.words).toContain('Pinned Priority');
		expect(undone.words).toContain('stays booked');

		expect(await drain(new Date(NOW.getTime() + 120_000))).toEqual({ written: 1, failed: 0 });
		expect(placeRows('Test Plaza')[0][placeCol('Days (locations)')]).toBe('Fri');
		expect(placeRows('Test Plaza')[0][placeCol(START_TIME_HEADER)]).toBe('4pm');
		expect(placeRows('Test Plaza')[0][placeCol(END_TIME_HEADER)]).toBe('6pm');
		expect(placeRows('Test Plaza')[0][placeCol(DISPLAY_SHIFTS_HEADER)]).toBe(true);

		// Check one-off event update too.
		const evRes = await run(
			'placeTimes',
			{
				place: 'event:2025-12-07:winter street fair',
				date: ['2025-12-08'],
				start: ['11:00'],
				end: ['15:00'],
				spots: ['4']
			},
			new Date(NOW.getTime() + 180_000)
		);
		expect(evRes.ok).toBe(true);
		expect(await drain(new Date(NOW.getTime() + 180_000))).toEqual({ written: 1, failed: 0 });
		const fairRow = placeRows('Winter Street Fair')[0];
		expect(fairRow[placeCol(START_TIME_HEADER)]).toBe('11am');
		expect(fairRow[placeCol(END_TIME_HEADER)]).toBe('3pm');
		expect(fairRow[placeCol(SPOTS_PER_SHIFT_HEADER)]).toBe(4);
		expect(fairRow[placeCol(DISPLAY_SHIFTS_HEADER)]).toBe(true);
		expect(g.wb.Places.length).toBe(5);
	});

	test('undoing a landed append deactivates the extra row with 0 spots and Info is in Order off without deleting it, and displaced booked volunteers are named', async () => {
		const { db, orgId, g, run, drain, placeCol } = await setup();
		const initialRows = g.wb.Places.length;

		// Add a second set of times on Test Plaza and drain to Places.
		const addSecond = await run('placeTimes', {
			place: 'place:test plaza',
			days: ['Fri', 'Mon'],
			start: ['16:00', '09:00'],
			end: ['18:00', '12:00'],
			spots: ['2', '2']
		});
		expect(addSecond.ok).toBe(true);
		if (!addSecond.ok) return;
		expect(await drain()).toEqual({ written: 1, failed: 0 });
		expect(g.wb.Places.length).toBe(initialRows + 1);
		const addedRow = g.wb.Places[g.wb.Places.length - 1];
		expect(addedRow[placeCol('Days (locations)')]).toBe('Mon');

		// Undo after drain: never deletes the row; turns Info is in Order off and Spots per shift to 0.
		const undone = await run('undo', { change: addSecond.change! });
		expect(undone.ok).toBe(true);
		if (!undone.ok) return;
		assertCleanWords(undone.words);
		expect(undone.words).toContain('0 spots');
		expect(await drain()).toEqual({ written: 1, failed: 0 });
		expect(g.wb.Places.length).toBe(initialRows + 1);
		expect(addedRow[placeCol(SEND_HEADER)]).toBe(false);
		expect(addedRow[placeCol(SPOTS_PER_SHIFT_HEADER)]).toBe(0);

		// Confirm a displaced upcoming booked shift is named with full name and weekday date.
		await forOrg(db, orgId).insert(schema.person, {
			source_key: 'email:rowan.patel@example.org',
			source_row: 99,
			name: 'Rowan Patel',
			email: 'rowan.patel@example.org',
			source_tab: 'People',
			is_new: false
		});
		await forOrg(db, orgId).insert(schema.shift, {
			source_key: 'shift:place:test plaza:2025-12-12:16:00-18:00',
			source_row: 99,
			place_key: 'place:test plaza',
			date: '2025-12-12',
			start_time: '16:00',
			end_time: '18:00',
			spots: 2
		});
		await forOrg(db, orgId).insert(schema.booking, {
			source_key: 'row:sh-booked-test',
			source_row: 99,
			person_key: 'email:rowan.patel@example.org',
			shift_key: 'shift:place:test plaza:2025-12-12:16:00-18:00',
			state: 'confirmed',
			source: 'workbook'
		});
		const moved = await run('placeTimes', {
			place: 'place:test plaza',
			rowId: ['pl-test-plaza'],
			days: ['Tue'],
			start: ['09:00'],
			end: ['11:00'],
			spots: ['2']
		});
		expect(moved.ok).toBe(true);
		if (moved.ok) {
			expect(moved.words).toContain('Rowan Patel');
			expect(moved.words).toContain('Friday, Dec 12');
			expect(moved.words).toContain('stays booked');
			assertCleanWords(moved.words);
		}
	});
});

describe('local preview shift generation (VHQ_DEV === newlook ONLY)', () => {
	test('in VHQ_DEV=newlook, placeTimes splits and materializes shifts at once, keeps booked shifts, and Undo reverses cleanly', async () => {
		process.env.VHQ_DEV = 'newlook';
		const db = await testDb();
		const { org, orgId } = await seedNewLook(db);
		const previewNow = new Date('2027-01-14T12:00:00-05:00');
		const ctx: SaveContext = { db, org, by: BY, now: previewNow };

		const beforeShifts = await forOrg(db, orgId).select(
			schema.shift,
			eq(schema.shift.place_key, 'place:elm_street_library')
		);

		// Set Elm Street Library to Tuesday 9am-3pm (6 hours -> 3 split shifts: 9-11, 11-1, 1-3)
		const saved = await RUNS.placeTimes!(
			ctx,
			fd({
				place: 'place:elm_street_library',
				days: ['Tue'],
				start: ['09:00'],
				end: ['15:00'],
				spots: ['2']
			})
		);
		expect(saved.ok).toBe(true);
		if (!saved.ok) return;
		assertCleanWords(saved.words);
		expect(saved.change).toBeTruthy();

		const afterShifts = await forOrg(db, orgId).select(
			schema.shift,
			eq(schema.shift.place_key, 'place:elm_street_library')
		);
		const tueShifts = afterShifts.filter((s) => s.date === '2027-01-19');
		expect(tueShifts.map((s) => [s.start_time, s.end_time, s.spots]).sort()).toEqual([
			['09:00', '11:00', 2],
			['11:00', '13:00', 2],
			['13:00', '15:00', 2]
		]);

		// Undo restores the exact previous shifts and rules.
		const undone = await RUNS.undo!(ctx, fd({ change: saved.change! }));
		expect(undone.ok).toBe(true);

		const restoredShifts = await forOrg(db, orgId).select(
			schema.shift,
			eq(schema.shift.place_key, 'place:elm_street_library')
		);
		expect(restoredShifts.map((s) => s.source_key).sort()).toEqual(beforeShifts.map((s) => s.source_key).sort());
	});
});

describe('times after the campaign’s last day', () => {
	test('says no shifts are added instead of promising five minutes, and still promises when a day is left', async () => {
		const { db, orgId, run } = await setup();
		const scoped = forOrg(db, orgId);
		await scoped.delete(schema.home_setting);
		const tomorrow = addDays(todayIn('America/New_York', NOW), 1);
		await scoped.insert(schema.home_setting, { source_key: 'home:settings', source_row: 2, deadline: tomorrow });
		const day = (iso: string) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][weekday(iso) - 1];
		const set = (days: string) => run('placeTimes', { place: 'place:test plaza', days: [days], start: ['09:00'], end: ['11:00'], spots: ['2'] });
		const none = await set(day(addDays(tomorrow, 2)));
		expect(none.ok && none.words).toContain('adds no shifts for Test Plaza');
		expect(none.ok && none.words).not.toContain('five minutes');
		const some = await set(day(tomorrow));
		expect(some.ok && some.words).toContain('within about five minutes');
	});
});

describe('a read while weekly times still wait (the Sandbox fault of 2027-01-01)', () => {
	test.each<[SaveName, Record<string, string | string[]>]>([
		['placeTimes', { place: 'place:test plaza', days: ['Mon, Wed'], start: ['09:00'], end: ['11:00'], spots: ['2'] }],
		['addPlace', { name: 'Waiting Plaza', address: '12 Birch St NW', ward: '3', quadrant: 'NW', days: ['Mon'], start: ['09:00'], end: ['11:00'], spots: ['2'] }]
	])('%s: the read still stores, and the save lands after', async (name, entries) => {
		const later = (s: number) => new Date(NOW.getTime() + s * 1000);
		const { db, orgId, run, drain, reread } = await setup();
		expect(await run(name, entries)).toMatchObject({ ok: true });
		const waiting = (await forOrg(db, orgId).select(schema.sheet_write)).filter((w) => w.written_at === null);
		expect(waiting.length).toBeGreaterThan(0);
		expect(await reread(later(10))).toEqual({ ok: true });
		expect(await drain(later(20))).toEqual({ written: waiting.length, failed: 0 });
		expect(await reread(later(30))).toEqual({ ok: true });
	});
});
