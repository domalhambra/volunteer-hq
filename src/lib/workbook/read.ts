import { weekday } from '../schedule/dates';
import { USUAL_DAY_TOKENS, type UsualDay } from '../schedule/usualDays';
import { isBlankRow } from './cells';
import { eventKey, keyring, norm, personKey, placeKey } from './keys';
import { tickByRow, type PlaceWindow } from './placeWindows';
import { placeShifts, type BookingRecord, type ShiftRecord } from './match';
import { canonicalTabs, ID_HEADER, locate, STACK_ID_HEADER, TABS, tabsToRead, type Cell, type TabKey, type Workbook } from './shape';
import { countedColumns, type Problem, type ProblemKind, type RowBase } from './tabs/common';
import { parseAvailability, type AvailabilityRow } from './tabs/availability';
import { parseEvents, type EventRow } from './tabs/events';
import { parseLocations, type LocationRow } from './tabs/locations';
import { parsePeople, type PersonRow } from './tabs/people';
import { parsePlaces, type PlaceRow } from './tabs/places';
import { dueBack, parseSheetLog } from './tabs/sheetLog';
import { HOME_DATA, readHomeData, type HomeData } from './tabs/homeData';
import { EMAIL_TEMPLATES, readEmailTemplates, type EmailTemplateRow } from './tabs/emailTemplates';
import { EMAILS, checkTemplate, usable, type TemplateKey } from '../schedule/templates';
import { parseShifts } from './tabs/shifts';

export type { BookingRecord, ShiftRecord } from './match';

/** A parsed row without its sheet position and raw cells; those live in `originals`. */
type Fields<Row extends RowBase> = Omit<Row, 'sourceRow' | 'original' | 'sheetId'>;
/**
 * Every placed record carries its key and the sheet row it came from, and its
 * ID when the row has one. A row without one has no `sheetId` at all.
 */
export type Keyed = { key: string; sourceRow: number; sheetId?: string };

export type PersonRecord = Keyed &
	Omit<Fields<PersonRow>, 'name'> & {
		/** Null only for historical rows added without a name. */
		name: string | null;
		/** `People`, or a historical source tab name. */
		sourceTab: string;
		/** True when the person came from a sign-up source outside People. */
		isNew: boolean;
	};
export type PlaceRecord = Keyed & Fields<LocationRow>;
export type EventRecord = Keyed &
	Fields<EventRow> & {
		/** Places' Send volunteers is ticked; on the old Events tab, its Status reads Going. */
		bookable: boolean;
		/** The old Events tab's Confidential is ticked. An event from Places is never private. */
		private: boolean;
	};
export type AvailabilityRecord = Keyed & Fields<AvailabilityRow> & { personKey: string };
/**
 * One Sheet log row, as the sheet request the petition screens read: what the
 * stack is, where it goes, and, while it is still out, when it is due back and
 * what the circulator reports. Keyed `sheetlog:<ID>`.
 */
export type SheetRequestRecord = Keyed & {
	personKey: string;
	/** Always null since People's Onboarded left (2026-12-08). */
	dateAsked: string | null;
	volunteer: string | null;
	/** Handoff location; blank means the home address on People. */
	homeAddress: string | null;
	homeQuadrant: null;
	zip: null;
	whoDelivers: string | null;
	sheetsNeeded: number | null;
	/** Delivered on is filled in. */
	delivered: boolean;
	notes: string | null;
	whoPicksUp: string | null;
	/** Collection scheduled (else the overdue day), until the stack is picked up; then null. */
	nextPickup: string | null;
	/** Signatures reported, until the stack is picked up; then null. */
	signaturesOnHand: number | null;
	estimateAsOf: string | null;
};
/**
 * A dated step in a stack's life, from its Sheet log row: the delivery, the
 * pickup, and the turn-in once verified. Keyed by the row's key plus
 * `:out`, `:back` or `:keeper`.
 */
export type HandoffRecord = Keyed & {
	personKey: string;
	date: string;
	whatHappened: string;
	volunteer: string | null;
	handedByOrTo: string | null;
	sheets: number | null;
	signatures: number | null;
	where: string | null;
	notes: string | null;
};

export type TargetTable =
	| 'people'
	| 'places'
	| 'events'
	| 'shifts'
	| 'bookings'
	| 'availability'
	| 'sheetRequests';

/** One non-blank source row of a read tab, and where it went. Target is null when the row was not placed. */
export type OriginalRow = {
	tab: string;
	row: number;
	cells: Cell[];
	targetTable: TargetTable | null;
	targetKey: string | null;
};

/** `placed` counts rows in the result, listed or not; `problems` counts rows listed and not placed. */
export type TabCount = { rowsIn: number; placed: number; problems: number };

export type ReadResult =
	| {
			ok: true;
			people: PersonRecord[];
			places: PlaceRecord[];
			events: EventRecord[];
			shifts: ShiftRecord[];
			bookings: BookingRecord[];
			availability: AvailabilityRecord[];
			sheetRequests: SheetRequestRecord[];
			handoffs: HandoffRecord[];
			originals: OriginalRow[];
			problems: Problem[];
			/** Keyed by the real tab name, one entry for every read tab. */
			counts: Record<string, TabCount>;
			/** Rows on a tab that has an ID column whose ID cell is blank. A tab with no ID column lists none. */
			missingIds: { tab: string; sourceRow: number }[];
			/**
			 * Open Shifts rows (no Volunteer, no Status) whose ID is on another row too:
			 * a copied row. Each gets a new ID in a synced group. The row that keeps the
			 * ID is the one that names someone, else the first. Rows that name someone
			 * are never listed here; they stay as same-id-twice.
			 */
			restampIds: { tab: string; sourceRow: number; id: string }[];
			/**
			 * Sheet log rows with an ID and every other read column blank (Status aside):
			 * pre-stamped rows waiting for a stack. They stay blank rows, not counted and
			 * not listed. An ID on two rows is a same-id-twice and never restamped.
			 */
			openSheetLogIds: { sheetId: string; row: number }[];
			/** Each tab's located headers and their 0-based columns, keyed by the real tab name. */
			columns: Record<string, Record<string, number>>;
			/** The optional Home data tab: typed signature counts, their history, and Home's Settings. Absent when the workbook has none. */
			homeData?: HomeData;
			/** The optional Email templates tab, as typed. Absent when the workbook has none. */
			emailTemplates?: EmailTemplateRow[];
	  }
	| { ok: false; missingTab?: string; missingHeader?: { tab: string; header: string } };

const fields = <Row extends RowBase>({
	sourceRow: _s,
	original: _o,
	sheetId,
	...rest
}: Row): Fields<Row> & { sheetId?: string } => ({ ...rest, ...(sheetId ? { sheetId } : {}) });

const TAB_ORDER: string[] = Object.values(TABS).map((t) => t.name);

/**
 * Reads a whole workbook into keyed records ready to store, every source row
 * with where it went, every problem, and a count per tab. Pure: no database,
 * no network. A missing tab or header stops the read before any parsing.
 */
export function readWorkbook(given: Workbook): ReadResult {
	// Tabs are found by trimmed, case-insensitive title, then read by their app names.
	const wb = canonicalTabs(given);
	const located = locate(wb);
	if (!located.ok) return located;
	const columns = located.columns;
	const reading = tabsToRead(wb);

	const problems: Problem[] = [];
	const list = (tab: string, row: number, kind: ProblemKind, column: string) =>
		problems.push({ tab, row, kind, column });
	for (const err of located.spillErrors) list(err.tab, err.row, 'formula-spill', err.column);

	const originals: OriginalRow[] = [];
	const originalAt = new Map<string, OriginalRow>();
	for (const key of reading) {
		const tab = TABS[key];
		const counted = countedColumns(tab.name, wb[tab.name], tab.headerRow, columns[key]!);
		wb[tab.name].slice(tab.headerRow).forEach((cells, i) => {
			if (isBlankRow(cells, counted)) return;
			const original: OriginalRow = {
				tab: tab.name,
				row: tab.headerRow + i + 1,
				cells,
				targetTable: null,
				targetKey: null
			};
			originals.push(original);
			originalAt.set(`${tab.name}\n${original.row}`, original);
		});
	}
	const place = (tab: string, row: number, targetTable: TargetTable, targetKey: string) => {
		const original = originalAt.get(`${tab}\n${row}`)!;
		original.targetTable = targetTable;
		original.targetKey = targetKey;
	};

	const rowsIn: Record<string, number> = {};
	const parse = <Row>(
		key: TabKey,
		run: () => { rows: Row[]; problems: Problem[]; rowsIn: number }
	) => {
		const result = run();
		problems.push(...result.problems);
		rowsIn[TABS[key].name] = result.rowsIn;
		return result.rows;
	};

	// People, and the indexes every other tab matches against.
	const people: PersonRecord[] = [];
	const personKeys = keyring();
	const byName = new Map<string, PersonRecord[]>();
	for (const row of parse('people', () => parsePeople(wb[TABS.people.name], columns.people))) {
		const person: PersonRecord = {
			key: personKeys(personKey(row)),
			sourceRow: row.sourceRow,
			...fields(row),
			sourceTab: TABS.people.name,
			isNew: false
		};
		people.push(person);
		byName.set(norm(row.name), [...(byName.get(norm(row.name)) ?? []), person]);
		place(TABS.people.name, row.sourceRow, 'people', person.key);
	}

	// Requested buddy is the volunteer's own words: a name that matches no one on
	// People is not a workbook problem (Dom, 2026-12-07). The person page says so.

	/** A name matches exactly one person on People, or it is listed and the row is not placed. */
	const matchPerson = (tab: string, row: number, column: string, name: string | null) => {
		const found = name ? (byName.get(norm(name)) ?? []) : [];
		if (found.length === 1) return found[0].key;
		list(tab, row, found.length > 1 ? 'same-name-twice' : 'unknown-person', column);
		return null;
	};

	// Places and events: from Places when the workbook has it, else from Locations and Events.
	// Either way a row gets the same record and the same key, so bookings and history carry over.
	let locationRows: { tab: string; row: LocationRow }[];
	let eventRows: { tab: string; row: EventRow }[];
	let placeWindows: PlaceWindow[] = [];
	let repeats: PlaceRow[] = [];
	let eventDays = new Map<string, Set<UsualDay>>();
	if (columns.places) {
		const tab = TABS.places.name;
		const read = parsePlaces(wb[tab], columns.places!);
		placeWindows = read.windows;
		repeats = read.repeats;
		eventDays = read.eventDays;
		const rows = parse('places', () => read);
		locationRows = rows.flatMap((r) => (r.type === 'location' ? [{ tab, row: r.row }] : []));
		eventRows = rows.flatMap((r) => (r.type === 'event' ? [{ tab, row: r.row }] : []));
	} else {
		const locationsTab = TABS.locations.name;
		const eventsTab = TABS.events.name;
		locationRows = parse('locations', () => parseLocations(wb[locationsTab], columns.locations!)).map(
			(row) => ({ tab: locationsTab, row })
		);
		eventRows = parse('events', () => parseEvents(wb[eventsTab], columns.events!)).map((row) => ({
			tab: eventsTab,
			row
		}));
	}

	const places: PlaceRecord[] = [];
	const placeKeys = keyring();
	const placeByName = new Map<string, PlaceRecord>();
	for (const { tab, row } of locationRows) {
		const record: PlaceRecord = {
			key: placeKeys(placeKey(row.name)),
			sourceRow: row.sourceRow,
			...fields(row)
		};
		places.push(record);
		const name = norm(row.name);
		if (!placeByName.has(name)) placeByName.set(name, record);
		place(tab, row.sourceRow, 'places', record.key);
	}

	const events: EventRecord[] = [];
	const eventKeys = keyring();
	for (const { tab, row } of eventRows) {
		const record: EventRecord = {
			key: eventKeys(eventKey(row.date, row.event ?? '')),
			sourceRow: row.sourceRow,
			...fields(row),
			bookable: row.sendVolunteers ?? norm(row.status ?? '') === 'going',
			private: row.confidential === true
		};
		events.push(record);
		place(tab, row.sourceRow, 'events', record.key);
	}
	// A place's or an event's later rows belong to its one record.
	const eventOn = (name: string, date: string) => events.find((e) => e.date === date && norm(e.event ?? '') === norm(name));
	for (const { type, row } of repeats) {
		const name = type === 'location' ? row.name : row.event!;
		const found = placeByName.get(norm(name));
		if (found) place(TABS.places.name, row.sourceRow, 'places', found.key);
		else if (type === 'event') place(TABS.places.name, row.sourceRow, 'events', eventOn(name, row.date)!.key);
	}

	// Shifts and bookings.
	const shiftRows = parse('shifts', () => parseShifts(wb[TABS.shifts.name], columns.shifts));
	const { shifts, bookings } = placeShifts(shiftRows, {
		placeFor: (name, date) => {
			const found = placeByName.get(norm(name));
			if (found) return { key: found.key, isPlace: true, peopleWanted: found.peopleWanted };
			// On its date, else on one of its Days, as Needs Attention has it.
			const onDays = eventDays.get(norm(name))?.has(USUAL_DAY_TOKENS[weekday(date) - 1]);
			const event = eventOn(name, date) ?? (onDays ? events.find((e) => norm(e.event ?? '') === norm(name)) : undefined);
			return event ? { key: event.key, isPlace: false, peopleWanted: null } : null;
		},
		missKind: (name) => (events.some((e) => norm(e.event ?? '') === norm(name)) ? 'event-other-day' : 'unknown-place'),
		matchPerson: (row, name) => matchPerson(TABS.shifts.name, row, 'Volunteer', name),
		list: (row, kind, column) => list(TABS.shifts.name, row, kind, column),
		place: (row, table, key) => place(TABS.shifts.name, row, table, key)
	});
	// A place with several Places rows: each shift follows the row it belongs to (2026-12-30).
	const nameByKey = new Map([...places.map((p) => [p.key, p.name] as const), ...events.map((e) => [e.key, e.event ?? ''] as const)]);
	for (const shift of shifts) {
		const name = nameByKey.get((shift.placeKey ?? shift.eventKey)!) ?? '';
		const offered = tickByRow(placeWindows, 'offered', name, shift);
		if (offered !== null) shift.offered = offered;
		const priority = tickByRow(placeWindows, 'priority', name, shift);
		if (priority !== null) shift.placePriority = priority;
	}

	// Availability.
	const availability: AvailabilityRecord[] = [];
	const availabilityKeys = keyring();
	const availabilityTab = TABS.availability.name;
	// Read only when the workbook still has the tab (2026-12-08).
	for (const row of columns.availability
		? parse('availability', () => parseAvailability(wb[availabilityTab], columns.availability!))
		: []) {
		const pk = matchPerson(availabilityTab, row.sourceRow, 'Name', row.name);
		if (!pk) continue;
		const key = availabilityKeys(`availability:${pk}:${row.weekOf}`);
		availability.push({ key, sourceRow: row.sourceRow, personKey: pk, ...fields(row) });
		place(availabilityTab, row.sourceRow, 'availability', key);
	}

	// Sheet log: one row per stack, keyed by its ID. Each row is one sheet request,
	// plus a handoff for each step it has reached. Who delivers and Who collects stay as text.
	const sheetRequests: SheetRequestRecord[] = [];
	const handoffs: HandoffRecord[] = [];
	const stackKeys = keyring();
	const sheetLogTab = TABS.sheetLog.name;
	const sheetLogIds = new Set<string>();
	for (const row of parse('sheetLog', () => parseSheetLog(wb[sheetLogTab], columns.sheetLog))) {
		if (row.id) sheetLogIds.add(row.id);
		// A blank ID is listed: the row is keyed by its position, which moves when rows do.
		if (!row.id) list(sheetLogTab, row.sourceRow, 'no-id', 'ID');
		const pk = matchPerson(sheetLogTab, row.sourceRow, 'Circulator', row.circulator);
		if (!pk) continue;
		const key = stackKeys(row.id ? `sheetlog:${row.id}` : `sheetlog:row:${row.sourceRow}`);
		const back = !!row.pickedUpOn;
		sheetRequests.push({
			key,
			sourceRow: row.sourceRow,
			// The row's hidden ID, so the Sheet log writer can link a stack to it (W3).
			...(row.id ? { sheetId: row.id } : {}),
			personKey: pk,
			// People's Onboarded left in phase 4 of the pipeline restructure (2026-12-08): no date asked.
			dateAsked: null,
			volunteer: row.circulator,
			homeAddress: row.deliverTo,
			homeQuadrant: null,
			zip: null,
			whoDelivers: row.whoDelivers,
			sheetsNeeded: row.sheets,
			delivered: !!row.deliveredOn,
			notes: row.notes,
			whoPicksUp: row.whoPicksUp,
			nextPickup: back ? null : dueBack(row),
			// Reported on shifts: the workbook's sum over Shifts (2026-12-08).
			signaturesOnHand: back ? null : row.reportedOnShifts,
			estimateAsOf: null
		});
		const step = (suffix: string, date: string, whatHappened: string, handedByOrTo: string | null, signatures: number | null, where: string | null) =>
			handoffs.push({
				key: `${key}:${suffix}`,
				sourceRow: row.sourceRow,
				personKey: pk,
				date,
				whatHappened,
				volunteer: row.circulator,
				handedByOrTo,
				sheets: row.sheets,
				signatures,
				where,
				notes: null
			});
		// The workbook's own handoff words, as HANDOFF_KINDS in the app holds them.
		if (row.deliveredOn) step('out', row.deliveredOn, 'Blank sheets delivered', row.whoDelivers, null, row.deliverTo);
		if (row.pickedUpOn) {
			const droppedOff = norm(row.whoPicksUp ?? '') === 'volunteer drops off';
			step('back', row.pickedUpOn, droppedOff ? 'Filled sheets dropped off' : 'Filled sheets picked up', row.whoPicksUp, row.signaturesCounted, row.pickUpAt);
		}
		// A record only: the counts never change on it. Made once Signatures
		// verified is filled, dated Collected on (2026-12-08).
		const keeperDate = row.signaturesVerified !== null ? row.pickedUpOn : null;
		if (keeperDate) step('keeper', keeperDate, 'Turned in to campaign', null, row.signaturesVerified, null);
		place(sheetLogTab, row.sourceRow, 'sheetRequests', key);
	}

	// A non-blank Shifts Stack ID must match a Sheet log row's ID. Listed without
	// dropping the shift so deleted or mistyped stack links surface on Problems (audit row 35).
	if (columns.sheetLog?.[ID_HEADER] !== undefined) {
		for (const row of shiftRows) {
			if (!row.stackId) continue;
			if (!originalAt.get(`${TABS.shifts.name}\n${row.sourceRow}`)?.targetTable) continue;
			if (!sheetLogIds.has(row.stackId)) {
				list(TABS.shifts.name, row.sourceRow, 'unknown-stack', STACK_ID_HEADER);
			}
		}
	}

	// Two rows with one ID: a whole row copied, or a sort of part of the columns.
	// The app writes to neither of them (`writeRow` answers duplicate); each is listed.
	for (const key of ['shifts', 'people', 'sheetLog'] as TabKey[]) {
		const column = columns[key]?.[ID_HEADER];
		if (column === undefined) continue;
		const rows = new Map<string, number[]>();
		for (const o of originals) {
			const id = o.tab === TABS[key].name ? String(o.cells[column] ?? '').trim() : '';
			if (id) rows.set(id, [...(rows.get(id) ?? []), o.row]);
		}
		for (const same of rows.values()) {
			if (same.length > 1) for (const row of same) list(TABS[key].name, row, 'same-id-twice', ID_HEADER);
		}
	}

	const restampIds: { tab: string; sourceRow: number; id: string }[] = [];
	{
		const c = columns.shifts ?? {};
		const [idCol, volCol, stCol] = [c[ID_HEADER], c['Volunteer'], c['Status']];
		if (idCol !== undefined && volCol !== undefined && stCol !== undefined) {
			const blank = (v: unknown) => String(v ?? '').trim() === '';
			const byId = new Map<string, { row: number; open: boolean }[]>();
			for (const o of originals) {
				if (o.tab !== TABS.shifts.name) continue;
				const id = String(o.cells[idCol] ?? '').trim();
				if (!id) continue;
				byId.set(id, [...(byId.get(id) ?? []), { row: o.row, open: blank(o.cells[volCol]) && blank(o.cells[stCol]) }]);
			}
			for (const [id, rows] of byId) {
				if (rows.length < 2) continue;
				const open = rows.filter((r) => r.open);
				const keeps = open.length === rows.length ? open.slice(1) : open;
				for (const r of keeps) restampIds.push({ tab: TABS.shifts.name, sourceRow: r.row, id });
			}
			restampIds.sort((a, b) => a.sourceRow - b.sourceRow);
		}
	}

	// Pre-stamped Sheet log rows: an ID and nothing else read. They are not in `originals`,
	// so they come from the raw grid with the located ID column.
	const openSheetLogIds: { sheetId: string; row: number }[] = [];
	{
		const idCol = columns.sheetLog?.[ID_HEADER];
		if (idCol !== undefined) {
			const tab = TABS.sheetLog;
			const counted = countedColumns(tab.name, wb[sheetLogTab], tab.headerRow, columns.sheetLog!);
			wb[sheetLogTab].slice(tab.headerRow).forEach((cells, i) => {
				const sheetId = String(cells[idCol] ?? '').trim();
				if (sheetId && isBlankRow(cells, counted)) openSheetLogIds.push({ sheetId, row: tab.headerRow + i + 1 });
			});
		}
	}

	const templates = emailTemplatesOf(wb);
	if (templates) {
		// Each email the app cannot use as typed: listed on its subject line, row 1 when it is not there. No text is carried.
		for (const key of Object.keys(EMAILS) as TemplateKey[]) {
			const found = templates.find((t) => t.key === key);
			if (!found && EMAILS[key].optional) continue;
			const check = checkTemplate(key, found ? { subject: found.subject, body: found.body } : null);
			if (usable(check)) continue;
			problems.push({ tab: EMAIL_TEMPLATES.name, row: found?.row ?? 1, kind: `template-${check.kind}` as ProblemKind, column: EMAILS[key].name });
		}
	}

	const order = (tab: string) => {
		const at = TAB_ORDER.indexOf(tab);
		return at < 0 ? TAB_ORDER.length : at;
	};
	problems.sort((a, b) => order(a.tab) - order(b.tab) || a.row - b.row);

	// Only the tabs the app writes by its own IDs. A tab with no ID column lists none.
	const missingIds: { tab: string; sourceRow: number }[] = [];
	for (const key of ['shifts', 'people', 'sheetLog'] as TabKey[]) {
		const column = columns[key]?.[ID_HEADER];
		if (column === undefined) continue;
		for (const o of originals) {
			if (o.tab === TABS[key].name && !String(o.cells[column] ?? '').trim()) {
				missingIds.push({ tab: o.tab, sourceRow: o.row });
			}
		}
	}

	const counts: Record<string, TabCount> = {};
	for (const key of reading) {
		const tab = TABS[key].name;
		const placedRows = new Set(
			originals.filter((o) => o.tab === tab && o.targetTable).map((o) => o.row)
		);
		const listedRows = new Set(
			problems.filter((p) => p.tab === tab && p.row > TABS[key].headerRow && !placedRows.has(p.row)).map((p) => p.row)
		);
		counts[tab] = { rowsIn: rowsIn[tab], placed: placedRows.size, problems: listedRows.size };
	}

	return {
		ok: true,
		people,
		places,
		events,
		shifts,
		bookings,
		availability,
		sheetRequests,
		handoffs,
		originals,
		problems,
		counts,
		missingIds,
		restampIds,
		openSheetLogIds,
		columns: Object.fromEntries(
			(Object.keys(TABS) as TabKey[]).map((key) => [TABS[key].name, { ...columns[key] }])
		),
		...homeDataOf(wb),
		...(templates ? { emailTemplates: templates } : {})
	};
}

/** The Email templates tab when the workbook has it (found by title), else null. */
function emailTemplatesOf(wb: Workbook): EmailTemplateRow[] | null {
	const title = Object.keys(wb).find((t) => norm(t) === norm(EMAIL_TEMPLATES.name));
	return title ? readEmailTemplates(wb[title]) : null;
}

/** The Home data tab when the workbook has it, found by title as the other tabs are. */
function homeDataOf(wb: Workbook): { homeData?: HomeData } {
	const title = Object.keys(wb).find((t) => norm(t) === norm(HOME_DATA.name));
	const homeData = title ? readHomeData(wb[title]) : null;
	return homeData ? { homeData } : {};
}
