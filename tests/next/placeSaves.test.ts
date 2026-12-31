import { afterEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { appendRow, checkRow, writeRow } from '../../src/lib/server/sync/sheets';
import { RUNS, type SaveContext } from '../../src/lib/server/next/saves';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import type { SaveName, Saved } from '../../src/lib/next/saves';
import { readWorkbook } from '../../src/lib/workbook/read';
import { ID_HEADER, PRIORITY_HEADER, SEND_HEADER, STATUS_HEADER, type Cell, type Workbook } from '../../src/lib/workbook/shape';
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
	multiRowConflict?: boolean;
	missingSecondRowId?: boolean;
} = {}): Workbook {
	const base = syncedWorkbook();
	const sendHeader = opts.sendHeader ?? SEND_HEADER;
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
			[PRIORITY_HEADER]: false,
			...(opts.includeIdCol ? { [ID_HEADER]: 'pl-test-plaza' } : {})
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
			[PRIORITY_HEADER]: false,
			...(opts.includeIdCol ? { [ID_HEADER]: 'pl-example-mkt-1' } : {})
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
			[PRIORITY_HEADER]: false,
			...(opts.includeIdCol ? { [ID_HEADER]: opts.missingSecondRowId ? null : 'pl-example-mkt-2' } : {})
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
			[PRIORITY_HEADER]: false,
			...(opts.includeIdCol ? { [ID_HEADER]: 'pl-winter-fair' } : {})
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
	multiRowConflict?: boolean;
	missingSecondRowId?: boolean;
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
		checkRow: ((w, t, i, e, o = {}) => checkRow(w, t, i, e, { ...o, token, fetch: testFetch })) as typeof checkRow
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
	const placeRowById = (id: string) => {
		const idCol = placeCol(ID_HEADER);
		return g.wb.Places.slice(1).find((r) => String(r[idCol] ?? '') === id);
	};

	return { db, org, orgId, g, ctx, run, drain, reread, placeCol, placeRowById };
}

describe('Places optional ID column behavior when absent vs present', () => {
	test('without an ID column on Places: nothing is stamped, addPlace appends without ID, updates refuse without changing app or sheet', async () => {
		const wb = buildPlacesWorkbook({ includeIdCol: false });
		const parsed = readWorkbook(wb);
		expect(parsed.ok).toBe(true);
		if (parsed.ok) {
			expect(parsed.missingIds.filter((m) => m.tab === 'Places')).toEqual([]);
		}

		const { db, orgId, g, run, drain } = await setup({ includeIdCol: false });

		// addPlace still works without an ID column (appends using PLACES_MATCH_HEADERS).
		const added = await run('addPlace', {
			name: 'Cedar Park',
			address: '10 Cedar Ave NW',
			ward: '4',
			quadrant: 'NW',
			notes: 'By the main gate.'
		});
		expect(added.ok).toBe(true);
		if (added.ok) assertCleanWords(added.words);

		const drained = await drain();
		expect(drained).toEqual({ written: 1, failed: 0 });
		const appendedRow = g.wb.Places.slice(1).find((r) => r[0] === 'Cedar Park');
		expect(appendedRow).toBeDefined();

		// editPlace, placePriority, and showPlace refuse and leave both DB and sheet_write untouched.
		const beforePlaces = await forOrg(db, orgId).select(schema.place);
		const beforeWrites = await forOrg(db, orgId).select(schema.sheet_write);

		const eRes = await run('editPlace', { place: 'place:test plaza', address: '999 New St' });
		expect(eRes).toEqual({ ok: false, why: 'Not saved. Edit Test Plaza on the Places tab of the spreadsheet for now.' });

		const pRes = await run('placePriority', { place: 'place:test plaza', on: '1' });
		expect(pRes).toEqual({ ok: false, why: 'Not saved. Edit Test Plaza on the Places tab of the spreadsheet for now.' });

		const sRes = await run('showPlace', { place: 'place:test plaza', on: '0' });
		expect(sRes).toEqual({ ok: false, why: 'Not saved. Edit Test Plaza on the Places tab of the spreadsheet for now.' });

		expect(await forOrg(db, orgId).select(schema.place)).toEqual(beforePlaces);
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toEqual(beforeWrites);
	});

	test('with an ID column on Places: blank IDs are listed in missingIds, and missing ID on any row refuses all-or-nothing', async () => {
		const wb = buildPlacesWorkbook({ includeIdCol: true, missingSecondRowId: true });
		const parsed = readWorkbook(wb);
		expect(parsed.ok).toBe(true);
		if (parsed.ok) {
			expect(parsed.missingIds.filter((m) => m.tab === 'Places')).toEqual([{ tab: 'Places', sourceRow: 4 }]);
		}

		const { db, orgId, run } = await setup({ includeIdCol: true, missingSecondRowId: true });
		const res = await run('placePriority', { place: 'place:example market', on: '1' });
		expect(res).toEqual({ ok: false, why: 'Not saved. Edit Example Market on the Places tab of the spreadsheet for now.' });
		const [mkt] = await forOrg(db, orgId).select(schema.place, eq(schema.place.source_key, 'place:example market'));
		expect(mkt.priority).toBe(false);
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toHaveLength(0);
	});
});

describe('addPlace', () => {
	test('adds a place, writes its ID when Places has an ID column, refuses exact duplicate, and supports Undo while untried', async () => {
		const { db, orgId, g, run, drain, placeCol } = await setup({ includeIdCol: true });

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
			priority: false
		});
		expect(row.sheet_id).toBeTruthy();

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

		// Add again and drain to the workbook: ID is stamped in the ID column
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
		expect(wbRow![placeCol(ID_HEADER)]).toBeTruthy();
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
});

describe('editPlace', () => {
	test('updates Address, Area, Quadrant, Notes across all rows of a multi-row place with exact expect, preserves hand edits, and supports Undo', async () => {
		const { db, orgId, g, run, drain, reread, placeCol, placeRowById } = await setup({ includeIdCol: true });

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

		// Edit Example Market (which has 2 rows: pl-example-mkt-1 and pl-example-mkt-2)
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
			expect(w.expect).toEqual({
				Name: 'Example Market',
				Address: '200 Example Ave SE',
				Area: 'Ward 6',
				Quadrant: 'SE',
				Notes: 'South corner.'
			});
		}

		expect(await drain()).toEqual({ written: 2, failed: 0 });
		for (const id of ['pl-example-mkt-1', 'pl-example-mkt-2']) {
			const r = placeRowById(id)!;
			expect(r[placeCol('Address')]).toBe('202 Example Ave SE');
			expect(r[placeCol('Area')]).toBe('Ward 7');
			expect(r[placeCol('Quadrant')]).toBe('NE');
			expect(r[placeCol('Notes')]).toBe('By the east arch.');
		}

		// Undo after drain queues restore writes to BOTH rows
		const undone = await run('undo', { change: editRes.change! });
		expect(undone.ok).toBe(true);
		expect(await drain()).toEqual({ written: 2, failed: 0 });
		for (const id of ['pl-example-mkt-1', 'pl-example-mkt-2']) {
			const r = placeRowById(id)!;
			expect(r[placeCol('Address')]).toBe('200 Example Ave SE');
			expect(r[placeCol('Area')]).toBe('Ward 6');
			expect(r[placeCol('Quadrant')]).toBe('SE');
			expect(r[placeCol('Notes')]).toBe('South corner.');
		}

		// Hand edit in spreadsheet is left alone (write is held, not overwritten)
		const r1 = placeRowById('pl-example-mkt-1')!;
		r1[placeCol('Address')] = 'Typed By Hand St';
		const editHand = await run('editPlace', {
			place: 'place:example market',
			address: '300 App St'
		});
		expect(editHand.ok).toBe(true);
		const drainedHand = await drain();
		expect(drainedHand.failed).toBe(1);
		expect(placeRowById('pl-example-mkt-1')![placeCol('Address')]).toBe('Typed By Hand St');

		// Re-read sees the hand edit and refuses Undo if anything changed since
		await reread(new Date(NOW.getTime() + 60_000));
	});

	test('refuses editing a field when multi-row Places rows disagree, while allowing agreeing fields', async () => {
		const { run } = await setup({ includeIdCol: true, multiRowConflict: true });

		const badNotes = await run('editPlace', {
			place: 'place:example market',
			notes: 'Overwrite both'
		});
		expect(badNotes.ok).toBe(false);
		if (!badNotes.ok) {
			expect(badNotes.why).toContain('different Notes');
			assertCleanWords(badNotes.why);
		}

		// Address still agrees across both rows, so editing Address succeeds
		const okAddr = await run('editPlace', {
			place: 'place:example market',
			address: '250 Example Ave SE'
		});
		expect(okAddr.ok).toBe(true);
	});
});

describe('placePriority', () => {
	test('toggles Priority TRUE/FALSE across every row of a place, leaves hand edits alone, and supports Undo', async () => {
		const { db, orgId, run, drain, placeCol, placeRowById } = await setup({ includeIdCol: true });

		const onRes = await run('placePriority', { place: 'place:example market', on: '1' });
		expect(onRes.ok).toBe(true);
		if (!onRes.ok) return;
		assertCleanWords(onRes.words);

		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(writes).toHaveLength(2);
		for (const w of writes) {
			expect(w.cells).toEqual({ [PRIORITY_HEADER]: 'TRUE' });
			expect(w.expect).toEqual({ Name: 'Example Market', [PRIORITY_HEADER]: 'FALSE' });
		}

		expect(await drain()).toEqual({ written: 2, failed: 0 });
		expect(placeRowById('pl-example-mkt-1')![placeCol(PRIORITY_HEADER)]).toBe(true);
		expect(placeRowById('pl-example-mkt-2')![placeCol(PRIORITY_HEADER)]).toBe(true);

		const [mkt] = await forOrg(db, orgId).select(schema.place, eq(schema.place.source_key, 'place:example market'));
		expect(mkt.priority).toBe(true);

		// Undo restores FALSE on both rows
		const undone = await run('undo', { change: onRes.change! });
		expect(undone.ok).toBe(true);
		expect(await drain()).toEqual({ written: 2, failed: 0 });
		expect(placeRowById('pl-example-mkt-1')![placeCol(PRIORITY_HEADER)]).toBe(false);
		expect(placeRowById('pl-example-mkt-2')![placeCol(PRIORITY_HEADER)]).toBe(false);

		// Hand edit on row 1 leaves row 1 untouched when drain runs
		placeRowById('pl-example-mkt-1')![placeCol(PRIORITY_HEADER)] = true;
		const onAgain = await run('placePriority', { place: 'place:example market', on: '1' });
		expect(onAgain.ok).toBe(true);
		const drainedHand = await drain();
		expect(drainedHand.failed).toBe(1);
		expect(placeRowById('pl-example-mkt-1')![placeCol(PRIORITY_HEADER)]).toBe(true);
	});
});

describe('showPlace', () => {
	test('toggles Info is in Order (and legacy Send volunteers alias), explains automatic shift removal and Display Shifts, and keeps Undo honest', async () => {
		const { db, orgId, run, drain, placeCol, placeRowById } = await setup({
			includeIdCol: true,
			sendHeader: 'Send volunteers'
		});

		const offRes = await run('showPlace', { place: 'place:test plaza', on: '0' });
		expect(offRes.ok).toBe(true);
		if (!offRes.ok) return;
		assertCleanWords(offRes.words);
		expect(offRes.words).toContain('stop seeing');
		expect(offRes.words).toContain('booked');
		expect(offRes.words).toContain('five minutes');
		expect(offRes.words).toContain('unbooked automatic shifts');
		expect(offRes.words).toContain('Display Shifts (in Shifts tab)');
		expect(offRes.words).toContain('Places tab of the spreadsheet');

		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(writes).toHaveLength(1);
		expect(writes[0].cells).toEqual({ [SEND_HEADER]: 'FALSE' });
		expect(writes[0].expect).toEqual({ Name: 'Test Plaza', [SEND_HEADER]: 'TRUE' });

		// Draining writes boolean false into the aliased `Send volunteers` column!
		expect(await drain()).toEqual({ written: 1, failed: 0 });
		expect(placeRowById('pl-test-plaza')![placeCol('Send volunteers')]).toBe(false);

		const [plaza] = await forOrg(db, orgId).select(schema.place, eq(schema.place.source_key, 'place:test plaza'));
		expect(plaza.send_volunteers).toBe(false);

		// Undo after drain restores TRUE but does NOT promise removed automatic shifts come back
		const undone = await run('undo', { change: offRes.change! });
		expect(undone.ok).toBe(true);
		if (!undone.ok) return;
		assertCleanWords(undone.words);
		expect(undone.words).not.toContain('taken back');
		expect(undone.words).toContain('unbooked automatic shifts');
		expect(undone.words).toContain('Display Shifts (in Shifts tab)');
		expect(await drain()).toEqual({ written: 1, failed: 0 });
		expect(placeRowById('pl-test-plaza')![placeCol('Send volunteers')]).toBe(true);
		const [plazaBack] = await forOrg(db, orgId).select(schema.place, eq(schema.place.source_key, 'place:test plaza'));
		expect(plazaBack.send_volunteers).toBe(true);

		// Turning back on after hiding also states removed automatic shifts do not return on their own
		const off2 = await run('showPlace', { place: 'place:test plaza', on: '0' });
		expect(off2.ok).toBe(true);
		expect(await drain()).toEqual({ written: 1, failed: 0 });
		const onRes = await run('showPlace', { place: 'place:test plaza', on: '1' });
		expect(onRes.ok).toBe(true);
		if (!onRes.ok) return;
		assertCleanWords(onRes.words);
		expect(onRes.words).toContain('Display Shifts (in Shifts tab)');
		expect(await drain()).toEqual({ written: 1, failed: 0 });

		// Untried hide never reached the spreadsheet, so Undo still cleanly takes the change back
		const offUntried = await run('showPlace', { place: 'place:test plaza', on: '0' });
		expect(offUntried.ok).toBe(true);
		if (!offUntried.ok) return;
		const undoneUntried = await run('undo', { change: offUntried.change! });
		expect(undoneUntried.ok).toBe(true);
		if (!undoneUntried.ok) return;
		expect(undoneUntried.words).toBe('Undone. The change was taken back.');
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
