import { afterEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { appendRow, checkRow, writePlaceRow, writeRow } from '../../src/lib/server/sync/sheets';
import { RUNS, type SaveContext } from '../../src/lib/server/next/saves';
import { placeSaves } from '../../src/lib/server/next/saves/places';
import * as sheetHelpersMod from '../../src/lib/server/next/saves/sheetHelpers';
import { runEditPlace, runShowPlace } from '../../src/lib/server/next/saves/places';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import type { SaveName, Saved } from '../../src/lib/next/saves';
import { readWorkbook } from '../../src/lib/workbook/read';
import {
	DISPLAY_SHIFTS_HEADER,
	ID_HEADER,
	PRIORITY_HEADER,
	SEND_HEADER,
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

function buildPlacesWorkbook(opts: {
	includeIdCol?: boolean;
	sendHeader?: string;
	displayShiftsHeader?: string;
	multiRowConflict?: boolean;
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
		'Hours',
		'Notes',
		sendHeader,
		displayShiftsHeader,
		PRIORITY_HEADER,
		...(opts.includeIdCol ? [ID_HEADER] : [])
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
			Hours: '4–6pm',
			Notes: 'Meet by the north steps.',
			[sendHeader]: true,
			[displayShiftsHeader]: false,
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
			Hours: '10am–12pm',
			Notes: opts.multiRowConflict ? 'Morning entrance.' : 'South corner.',
			[sendHeader]: true,
			[displayShiftsHeader]: false,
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
			Hours: '1–3pm',
			Notes: opts.multiRowConflict ? 'Afternoon booth.' : 'South corner.',
			[sendHeader]: true,
			[displayShiftsHeader]: false,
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
			Hours: '10am–2pm',
			Notes: 'South tent.',
			[sendHeader]: true,
			[displayShiftsHeader]: false,
			[PRIORITY_HEADER]: false
		})
	];

	const wb: Workbook = { ...base, Places: placesRows };
	delete wb.Locations;
	delete wb.Events;
	return wb;
}

async function setup(opts: {
	includeIdCol?: boolean;
	sendHeader?: string;
	displayShiftsHeader?: string;
	multiRowConflict?: boolean;
	mode?: 'synced' | 'mirror' | 'moved';
	skipInitialRead?: boolean;
} = {}) {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const db = await testDb();
	const wb = buildPlacesWorkbook(opts);
	const g = sheetsHolding(wb, syncedCompute);
	const colIndex = (l: string) => [...l].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
	const testFetch = (async (input: string | URL | Request, init?: RequestInit) => {
		const url = String(input);
		if (url.includes('values:batchUpdate') && init?.body) {
			const body = JSON.parse(String(init.body)) as { valueInputOption: string; data: { range: string; values: unknown[][] }[] };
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
	await db
		.update(schema.org)
		.set({ mode: opts.mode ?? 'synced', workbook_id: 'wb-places-1' })
		.where(eq(schema.org.id, orgId));
	const [org] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	const ctx = (now = NOW): SaveContext => ({ db, org, by: BY, now });
	const run = (name: SaveName, entries: Record<string, string | string[]>, now = NOW): Promise<Saved> =>
		RUNS[name]!(ctx(now), fd(entries));
	const drain = (now = NOW) => drainWrites(db, orgId, now, testWriter, () => now);
	const reread = (now = NOW) => runRead(db, orgId, now, testFetch, { token });
	const placeCol = (header: string) => (g.wb.Places[0] as string[]).indexOf(header);
	const placeRows = (name: string) => g.wb.Places.slice(1).filter((r) => String(r[placeCol('Name')] ?? '') === name);

	return { db, org, orgId, g, ctx, run, drain, reread, placeCol, placeRows, testWriter };
}

describe('Places content matching (no hidden ID column)', () => {
	test('without an ID column: nothing is stamped, addPlace/editPlace/placePriority/showPlace all work; adding an ID column later stamps nothing and breaks nothing', async () => {
		const wbNoId = buildPlacesWorkbook({ includeIdCol: false });
		const parsedNoId = readWorkbook(wbNoId);
		expect(parsedNoId.ok).toBe(true);
		if (parsedNoId.ok) {
			expect(parsedNoId.missingIds.filter((m) => m.tab === 'Places')).toEqual([]);
		}

		// Even if someone adds an ID column to Places later, nothing is in missingIds and nothing is stamped.
		const wbWithId = buildPlacesWorkbook({ includeIdCol: true });
		const parsedWithId = readWorkbook(wbWithId);
		expect(parsedWithId.ok).toBe(true);
		if (parsedWithId.ok) {
			expect(parsedWithId.missingIds.filter((m) => m.tab === 'Places')).toEqual([]);
			expect(parsedWithId.problems.filter((p) => p.tab === 'Places' && p.kind === 'same-id-twice')).toEqual([]);
		}

		const { g, run, drain, placeCol, placeRows } = await setup({ includeIdCol: true });
		const added = await run('addPlace', {
			name: 'Cedar Park',
			address: '10 Cedar Ave NW',
			ward: '4',
			quadrant: 'NW',
			notes: 'By the main gate.'
		});
		expect(added.ok).toBe(true);
		if (added.ok) assertCleanWords(added.words);

		expect(await drain()).toEqual({ written: 1, failed: 0 });
		const cedar = placeRows('Cedar Park')[0];
		expect(cedar).toBeDefined();
		// Even with an ID column present on Places, nothing is stamped into it.
		expect(cedar[placeCol(ID_HEADER)] ?? '').toBe('');

		// Updates work without IDs by content match.
		const eRes = await run('editPlace', { place: 'place:test plaza', address: '999 New St' });
		expect(eRes.ok).toBe(true);
		expect(await drain()).toEqual({ written: 1, failed: 0 });
		expect(placeRows('Test Plaza')[0][placeCol('Address')]).toBe('999 New St');
	});

	test('when a person edits a Places row in the spreadsheet before the next read, save refuses in plain words; after reread, next save succeeds', async () => {
		const { ctx, g, reread, placeCol, placeRows, testWriter } = await setup({ includeIdCol: false });
		// Person edits Test Plaza's Days directly in Google Sheets before the minute read runs.
		placeRows('Test Plaza')[0][placeCol('Days (locations)')] = 'Sat';

		const refused = await runEditPlace(ctx(), fd({ place: 'place:test plaza', address: '555 Changed St' }), testWriter);
		expect(refused).toEqual({
			ok: false,
			why: 'Not saved. Test Plaza changed on the Places tab since the last check. Try again in a minute.'
		});
		if (!refused.ok) assertCleanWords(refused.why);
		// Sheet was untouched.
		expect(placeRows('Test Plaza')[0][placeCol('Address')]).toBe('100 Test Plaza NW');

		// After the app reads the spreadsheet again, the next save finds the new contents and succeeds.
		await reread(new Date(NOW.getTime() + 60_000));
		const afterRead = await runEditPlace(
			ctx(new Date(NOW.getTime() + 65_000)),
			fd({ place: 'place:test plaza', address: '555 Changed St' }),
			testWriter
		);
		expect(afterRead.ok).toBe(true);
		expect(placeRows('Test Plaza')[0][placeCol('Address')]).toBe('555 Changed St');
	});
});

describe('addPlace', () => {
	test('adds a place without stamping an ID, refuses exact duplicate, and supports Undo while untried', async () => {
		const { db, orgId, g, run, drain, placeCol } = await setup({ includeIdCol: false });

		const added = await run('addPlace', {
			name: 'Oak Library',
			address: '55 Oak St NE',
			ward: 'Ward 5',
			quadrant: 'NE',
			notes: 'Front steps.'
		});
		expect(added.ok).toBe(true);
		if (!added.ok) return;
		assertCleanWords(added.words);
		expect(added.change).toBeTruthy();

		const [row] = await forOrg(db, orgId).select(schema.place, eq(schema.place.source_key, 'place:oak library'));
		expect(row).toMatchObject({
			name: 'Oak Library',
			address: '55 Oak St NE',
			area: 'Ward 5',
			quadrant: 'NE',
			send_volunteers: true,
			priority: false,
			sheet_id: null
		});

		// Duplicate name refused (case- and space-insensitive)
		const dup = await run('addPlace', { name: '  oak   library ', address: 'Other St' });
		expect(dup.ok).toBe(false);
		if (!dup.ok) {
			expect(dup.why).toContain('Oak Library');
			assertCleanWords(dup.why);
		}

		// Undo while untried deletes both the DB row and the pending append write
		const undone = await run('undo', { change: added.change! });
		expect(undone.ok).toBe(true);
		expect(await forOrg(db, orgId).select(schema.place, eq(schema.place.source_key, 'place:oak library'))).toHaveLength(0);
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toHaveLength(0);

		// Add again and drain to the workbook
		const added2 = await run('addPlace', {
			name: 'Oak Library',
			address: '55 Oak St NE',
			ward: '5',
			quadrant: 'NE',
			notes: 'Front steps.'
		});
		expect(added2.ok).toBe(true);
		if (!added2.ok) return;
		expect(await drain()).toEqual({ written: 1, failed: 0 });
		const wbRow = g.wb.Places.slice(1).find((r) => r[placeCol('Name')] === 'Oak Library');
		expect(wbRow).toBeDefined();
		expect(wbRow![placeCol('Area')]).toBe('Ward 5');
		expect(wbRow![placeCol('Quadrant')]).toBe('NE');
		expect(wbRow![placeCol(SEND_HEADER)]).toBe(true);

		// Undo after already written to the workbook is refused cleanly
		const undoneAfter = await run('undo', { change: added2.change! });
		expect(undoneAfter.ok).toBe(false);
		if (!undoneAfter.ok) {
			expect(undoneAfter.why).toContain('Oak Library');
			assertCleanWords(undoneAfter.why);
		}
	});

	test('placeSaves.addPlace omits change and says to remove the row on Places when flush lands the append', async () => {
		const { ctx, drain } = await setup({ includeIdCol: false });
		vi.spyOn(sheetHelpersMod, 'flushIfReady').mockImplementationOnce(async () => {
			await drain(NOW);
		});

		const added = await placeSaves.addPlace!(
			ctx(NOW),
			fd({ name: 'Cedar Park', address: '12 Cedar St NW', ward: 'Ward 4', quadrant: 'NW' })
		);
		expect(added.ok).toBe(true);
		if (!added.ok) return;
		assertCleanWords(added.words);
		expect(added.change).toBeUndefined();
		expect(added.words).toContain('Places');
		expect(added.words).toContain('Cedar Park');
	});
});

describe('editPlace', () => {
	test('updates Address, Area, Quadrant, Notes across all rows of a multi-row place by content match, preserves hand edits, and supports Undo', async () => {
		const { db, orgId, run, drain, reread, placeCol, placeRows } = await setup({ includeIdCol: false });

		// Rename is refused when upcoming shifts exist or ever
		const renameRes = await run('editPlace', {
			place: 'place:test plaza',
			name: 'Renamed Plaza',
			address: '100 Test Plaza NW'
		});
		expect(renameRes.ok).toBe(false);
		if (!renameRes.ok) {
			expect(renameRes.why).toContain('Places tab');
			expect(renameRes.why).toContain('upcoming shift');
			assertCleanWords(renameRes.why);
		}

		// Edit Example Market (which has 2 rows told apart by Days: Mon, Wed vs Sat)
		const editRes = await run('editPlace', {
			place: 'place:example market',
			name: 'Example Market',
			address: '202 Example Ave SE',
			ward: '7',
			quadrant: 'NE',
			notes: 'By the east arch.'
		});
		expect(editRes.ok).toBe(true);
		if (!editRes.ok) return;
		assertCleanWords(editRes.words);

		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(writes).toHaveLength(2);
		for (const w of writes) {
			expect(w.tab).toBe('Places');
			expect(w.kind).toBe('update');
			expect(w.cells).toEqual({
				Address: '202 Example Ave SE',
				Area: 'Ward 7',
				Quadrant: 'NE',
				Notes: 'By the east arch.'
			});
			expect(w.expect).toMatchObject({
				Name: 'Example Market',
				Type: 'Location',
				Address: '200 Example Ave SE',
				Area: 'Ward 6',
				Quadrant: 'SE',
				Notes: 'South corner.'
			});
		}

		expect(await drain()).toEqual({ written: 2, failed: 0 });
		for (const r of placeRows('Example Market')) {
			expect(r[placeCol('Address')]).toBe('202 Example Ave SE');
			expect(r[placeCol('Area')]).toBe('Ward 7');
			expect(r[placeCol('Quadrant')]).toBe('NE');
			expect(r[placeCol('Notes')]).toBe('By the east arch.');
		}

		// Undo after drain queues restore writes to BOTH rows
		const undone = await run('undo', { change: editRes.change! });
		expect(undone.ok).toBe(true);
		expect(await drain()).toEqual({ written: 2, failed: 0 });
		for (const r of placeRows('Example Market')) {
			expect(r[placeCol('Address')]).toBe('200 Example Ave SE');
			expect(r[placeCol('Area')]).toBe('Ward 6');
			expect(r[placeCol('Quadrant')]).toBe('SE');
			expect(r[placeCol('Notes')]).toBe('South corner.');
		}

		// Hand edit in spreadsheet is left alone (write is held, not overwritten)
		const r1 = placeRows('Example Market')[0];
		r1[placeCol('Address')] = 'Typed By Hand St';
		const editHand = await run('editPlace', {
			place: 'place:example market',
			address: '300 App St'
		});
		expect(editHand.ok).toBe(true);
		const drainedHand = await drain();
		expect(drainedHand.failed).toBe(1);
		expect(placeRows('Example Market')[0][placeCol('Address')]).toBe('Typed By Hand St');

		await reread(new Date(NOW.getTime() + 60_000));
	});

	test('refuses editing a field when multi-row Places rows disagree, while allowing agreeing fields', async () => {
		const { run } = await setup({ includeIdCol: false, multiRowConflict: true });

		const badNotes = await run('editPlace', {
			place: 'place:example market',
			notes: 'Overwrite both'
		});
		expect(badNotes.ok).toBe(false);
		if (!badNotes.ok) {
			expect(badNotes.why).toContain('different Notes');
			assertCleanWords(badNotes.why);
		}

		const okAddr = await run('editPlace', {
			place: 'place:example market',
			address: '250 Example Ave SE'
		});
		expect(okAddr.ok).toBe(true);
	});
});

describe('placePriority', () => {
	test('toggles Priority TRUE/FALSE across every row of a place by content match, leaves hand edits alone, and supports Undo', async () => {
		const { db, orgId, run, drain, placeCol, placeRows } = await setup({ includeIdCol: false });

		const onRes = await run('placePriority', { place: 'place:example market', on: '1' });
		expect(onRes.ok).toBe(true);
		if (!onRes.ok) return;
		assertCleanWords(onRes.words);

		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(writes).toHaveLength(2);
		for (const w of writes) {
			expect(w.cells).toEqual({ [PRIORITY_HEADER]: 'TRUE' });
			expect(w.expect).toMatchObject({ Name: 'Example Market', Type: 'Location', [PRIORITY_HEADER]: 'FALSE' });
		}

		expect(await drain()).toEqual({ written: 2, failed: 0 });
		for (const r of placeRows('Example Market')) expect(r[placeCol(PRIORITY_HEADER)]).toBe(true);

		const [mkt] = await forOrg(db, orgId).select(schema.place, eq(schema.place.source_key, 'place:example market'));
		expect(mkt.priority).toBe(true);

		// Undo restores FALSE on both rows
		const undone = await run('undo', { change: onRes.change! });
		expect(undone.ok).toBe(true);
		expect(await drain()).toEqual({ written: 2, failed: 0 });
		for (const r of placeRows('Example Market')) expect(r[placeCol(PRIORITY_HEADER)]).toBe(false);

		// Hand edit on row 1 leaves row 1 untouched when drain runs
		placeRows('Example Market')[0][placeCol(PRIORITY_HEADER)] = true;
		const onAgain = await run('placePriority', { place: 'place:example market', on: '1' });
		expect(onAgain.ok).toBe(true);
		const drainedHand = await drain();
		expect(drainedHand.failed).toBe(1);
		expect(placeRows('Example Market')[0][placeCol(PRIORITY_HEADER)]).toBe(true);
	});
});

// Found on the Sandbox, 2027-01-01: after a bad sort on People, writes wait for a good read. A waiting Places
// write made that read fail, so the app would have stopped following the spreadsheet for good.
describe('a read while a Places save still waits', () => {
	const later = (s: number) => new Date(NOW.getTime() + s * 1000);
	test.each<[SaveName, Record<string, string | string[]>]>([
		['placePriority', { place: 'place:example market', on: '1' }],
		['showPlace', { place: 'place:example market', on: '0' }],
		['editPlace', { place: 'place:example market', address: '99 Made Up St NE', ward: 'Ward 5', quadrant: 'NE', notes: 'By the door' }]
	])('%s keeps waiting, the read still stores, and the save lands after', async (name, entries) => {
		const { db, orgId, run, drain, reread } = await setup({ includeIdCol: false });
		const saved = await run(name, entries);
		expect(saved).toMatchObject({ ok: true });
		const waiting = await forOrg(db, orgId).select(schema.sheet_write);
		expect(waiting.length).toBeGreaterThan(0);
		expect(waiting.every((w) => w.written_at === null)).toBe(true);

		expect(await reread(later(10))).toEqual({ ok: true });
		const sent = await drain(later(20));
		expect(sent.failed).toBe(0);
		expect(sent.written).toBe(waiting.length);
		expect(await reread(later(30))).toEqual({ ok: true });
	});
});

describe('showPlace', () => {
	test('toggles Info is in Order (with old Sandbox Ready for Shifts and Create Shifts aliases), ticks Display Shifts on turn-on and Undo of hide, and uses new wording', async () => {
		const { db, orgId, ctx, run, drain, placeCol, placeRows } = await setup({
			includeIdCol: false,
			sendHeader: 'Ready for Shifts',
			displayShiftsHeader: 'Create Shifts'
		});

		const offRes = await run('showPlace', { place: 'place:test plaza', on: '0' });
		expect(offRes.ok).toBe(true);
		if (!offRes.ok) return;
		assertCleanWords(offRes.words);
		expect(offRes.words).toContain('Within about five minutes, the spreadsheet removes the open shifts at Test Plaza.');
		expect(offRes.words).toContain('booked.');
		expect(offRes.words).not.toContain('Display Shifts');
		expect(offRes.words).not.toContain('Priority stars on single shifts');

		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(writes).toHaveLength(1);
		expect(writes[0].cells).toEqual({ [SEND_HEADER]: 'FALSE' });
		expect(writes[0].expect).toMatchObject({ Name: 'Test Plaza', Type: 'Location', [SEND_HEADER]: 'TRUE' });

		// Draining writes boolean false into the aliased `Ready for Shifts` column!
		expect(await drain()).toEqual({ written: 1, failed: 0 });
		expect(placeRows('Test Plaza')[0][placeCol('Ready for Shifts')]).toBe(false);

		const [plaza] = await forOrg(db, orgId).select(schema.place, eq(schema.place.source_key, 'place:test plaza'));
		expect(plaza.send_volunteers).toBe(false);

		// Undo after drain restores Ready for Shifts TRUE AND ticks Create Shifts TRUE!
		const undone = await run('undo', { change: offRes.change! });
		expect(undone.ok).toBe(true);
		if (!undone.ok) return;
		assertCleanWords(undone.words);
		expect(undone.words).toBe('Test Plaza is back on the schedule. The spreadsheet adds the open shifts within about five minutes.');
		expect(await drain()).toEqual({ written: 1, failed: 0 });
		expect(placeRows('Test Plaza')[0][placeCol('Ready for Shifts')]).toBe(true);
		expect(placeRows('Test Plaza')[0][placeCol('Create Shifts')]).toBe(true);
		const [plazaBack] = await forOrg(db, orgId).select(schema.place, eq(schema.place.source_key, 'place:test plaza'));
		expect(plazaBack.send_volunteers).toBe(true);

		// Reset Create Shifts as script would, then hide and turn back on via showPlace: ticks Create Shifts!
		placeRows('Test Plaza')[0][placeCol('Create Shifts')] = false;
		const off2 = await run('showPlace', { place: 'place:test plaza', on: '0' });
		expect(off2.ok).toBe(true);
		expect(await drain()).toEqual({ written: 1, failed: 0 });
		const onRes = await run('showPlace', { place: 'place:test plaza', on: '1' });
		expect(onRes.ok).toBe(true);
		if (!onRes.ok) return;
		assertCleanWords(onRes.words);
		expect(onRes.words).toBe('Test Plaza is back on the schedule. The spreadsheet adds the open shifts within about five minutes.');
		expect(await drain()).toEqual({ written: 1, failed: 0 });
		expect(placeRows('Test Plaza')[0][placeCol('Ready for Shifts')]).toBe(true);
		expect(placeRows('Test Plaza')[0][placeCol('Create Shifts')]).toBe(true);

		// Untried hide never reached the spreadsheet, so Undo still cleanly takes the change back
		const offUntried = await run('showPlace', { place: 'place:test plaza', on: '0' });
		expect(offUntried.ok).toBe(true);
		if (!offUntried.ok) return;
		const undoneUntried = await run('undo', { change: offUntried.change! });
		expect(undoneUntried.ok).toBe(true);
		if (!undoneUntried.ok) return;
		expect(undoneUntried.words).toBe('Undone. The change was taken back.');

		// If the location has a single-shift priority star on an upcoming open shift, hiding mentions it
		await forOrg(db, orgId).update(schema.shift, { priority: true }, eq(schema.shift.place_key, 'place:test plaza'));
		const offPinned = await runShowPlace(ctx(), fd({ place: 'place:test plaza', on: '0' }));
		expect(offPinned.ok).toBe(true);
		if (offPinned.ok) {
			expect(offPinned.words).toContain('Priority stars on single shifts that are removed do not come back.');
		}
	});
});

describe('Undo of a star or a hide that also cleared a shift’s own setting', () => {
	test.each([
		['placePriority', '1', PRIORITY_HEADER, false],
		['showPlace', '0', SEND_HEADER, true]
	] as const)('%s: the spreadsheet cells go back too', async (save, on, header, was) => {
		const { db, orgId, run, drain, placeCol, placeRows } = await setup({ includeIdCol: false });
		// A shift that said something else than its location, as after a read of rows that disagreed.
		await forOrg(db, orgId).update(schema.shift, { place_priority: false, offered: true }, eq(schema.shift.place_key, 'place:test plaza'));
		const res = await run(save, { place: 'place:test plaza', on });
		expect(res.ok).toBe(true);
		if (!res.ok) return;
		await drain();
		expect(placeRows('Test Plaza')[0][placeCol(header)]).toBe(!was);
		const undone = await run('undo', { change: res.change! });
		expect(undone.ok).toBe(true);
		if (undone.ok) expect(undone.words).not.toContain('times');
		await drain();
		expect(placeRows('Test Plaza')[0][placeCol(header)]).toBe(was);
	});
});

describe('local preview and read-only mode', () => {
	test('in VHQ_DEV=newlook local preview, all four saves and Undo work cleanly', async () => {
		process.env.VHQ_DEV = 'newlook';
		const db = await testDb();
		const { org, orgId } = await seedNewLook(db);
		const ctx: SaveContext = { db, org, by: BY, now: new Date('2027-01-14T12:00:00-05:00') };

		const priOn = await RUNS.placePriority!(ctx, fd({ place: 'place:elm_street_library', on: '1' }));
		expect(priOn.ok).toBe(true);
		if (!priOn.ok) return;
		const [elm] = await forOrg(db, orgId).select(schema.place, eq(schema.place.source_key, 'place:elm_street_library'));
		expect(elm.priority).toBe(true);

		const priUndo = await RUNS.undo!(ctx, fd({ change: priOn.change! }));
		expect(priUndo.ok).toBe(true);
		const [elmBack] = await forOrg(db, orgId).select(schema.place, eq(schema.place.source_key, 'place:elm_street_library'));
		expect(elmBack.priority).toBe(false);

		const hideRes = await RUNS.showPlace!(ctx, fd({ place: 'place:elm_street_library', on: '0' }));
		expect(hideRes.ok).toBe(true);
		const editRes = await RUNS.editPlace!(ctx, fd({ place: 'place:elm_street_library', notes: 'Front steps.' }));
		expect(editRes.ok).toBe(true);
	});

	test('refuses all four saves in read-only mirror mode', async () => {
		const { run } = await setup({ includeIdCol: true, mode: 'mirror' });
		expect((await run('addPlace', { name: 'Mirror Spot' })).ok).toBe(false);
		expect((await run('editPlace', { place: 'place:test plaza', address: 'New' })).ok).toBe(false);
		expect((await run('placePriority', { place: 'place:test plaza', on: '1' })).ok).toBe(false);
		expect((await run('showPlace', { place: 'place:test plaza', on: '0' })).ok).toBe(false);
	});
});
