import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';
import { TABS } from '../../src/lib/workbook/shape';
import { PEOPLE_HEADERS, PLACES_HEADERS, SHEET_LOG_HEADERS, SHIFTS_HEADERS } from '../fixtures/workbook';

/* Main.js against fake DriveApp, SpreadsheetApp, FormApp, PropertiesService, Utilities. */

const CORE = readFileSync('apps-script/audit-builder/Core.js', 'utf8');
const ROWS = readFileSync('apps-script/audit-builder/Rows.js', 'utf8');
const DRIFT = readFileSync('apps-script/audit-builder/Drift.js', 'utf8');

type FakeSheetDef = {
	name: string;
	hidden?: boolean;
	values: unknown[][];
	formulas?: string[][];
	notes?: string[][];
	/** Cells a spilling formula fills: a value, but no user-entered value. */
	spilled?: boolean[][];
	/** Strict dropdown lists by 0-based column, as a data validation rule on the column. */
	lists?: Record<number, string[]>;
	formUrl?: string | null;
};

type FakeFileDef = {
	id: string;
	name: string;
	folderId: string | null;
	owner: string;
	sharingAccess?: string;
	editors?: string[];
	viewers?: string[];
};

type FakeFormDef = {
	id: string;
	title: string;
	destinationId: string;
	accepting?: boolean;
	responses?: number;
	items?: { title: string; type: string }[];
};

function cloneGrid<T>(grid: T[][]): T[][] {
	return grid.map((r) => [...r]);
}

function emptyGrid(rows: number, cols: number): string[][] {
	return Array.from({ length: rows }, () => Array.from({ length: cols }, () => ''));
}

function a1ToCoords(a1: string): { r1: number; c1: number; r2: number; c2: number } {
	const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(a1.trim().toUpperCase());
	if (!m) throw new Error(`Bad A1 in fake: ${a1}`);
	const colNum = (s: string) => {
		let n = 0;
		for (let i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
		return n;
	};
	const c1 = colNum(m[1]);
	const r1 = Number(m[2]);
	const c2 = m[3] ? colNum(m[3]) : c1;
	const r2 = m[4] ? Number(m[4]) : r1;
	return { r1, c1, r2, c2 };
}

function loadMain(extra: Record<string, unknown>) {
	const main = readFileSync('apps-script/audit-builder/Main.js', 'utf8');
	const ctx = vm.createContext({ console: { log: () => {} }, ...extra });
	vm.runInContext(CORE, ctx, { filename: 'Core.js' });
	vm.runInContext(ROWS, ctx, { filename: 'Rows.js' });
	vm.runInContext(DRIFT, ctx, { filename: 'Drift.js' });
	vm.runInContext(main, ctx, { filename: 'Main.js' });
	return ctx as vm.Context & {
		auditTarget_(id: string): unknown;
		auditFile_(id: string): unknown;
		auditForm_(form: unknown, copyId: string, liveFormId: string): unknown;
		previewClean(): unknown;
		build(): { ok: boolean; copyId: string; formId: string };
		checkSafety(afterBuild?: boolean | { afterBuild?: boolean }): boolean;
		checkSafetyAfterCase(): boolean;
		checkDrift(): { liveOnly: string[]; copyOnly: string[] };
	};
}

const LIVE_ID = 'live-wb-id';
const FOLDER_ID = 'audit-folder-id';
const SEND_AS = 'builder@gmail.example';
const RECIPIENT = 'dom@hey.example';
const SERVICE_ACCT = 'vhq-audit@project.iam.gserviceaccount.com';

function defaultLiveSheets(): FakeSheetDef[] {
	const peopleHeaders = [...PEOPLE_HEADERS, 'Onboarding form on file', 'ID', 'Web app link', 'Email Status'];
	const shiftsHeaders = [...SHIFTS_HEADERS, 'Start', 'End', 'ID', 'Stack ID'];
	const placesHeaders = [...PLACES_HEADERS, 'Start time', 'End time'];
	const availHeaders = [...TABS.availability.headers, 'ID'];
	const logHeaders = [...SHEET_LOG_HEADERS];

	const pFormulas = emptyGrid(3, peopleHeaders.length);
	const webCol = peopleHeaders.indexOf('Web app link');
	pFormulas[0][webCol] = 'Web app link';
	pFormulas[0] = peopleHeaders.map(() => '');
	pFormulas[1][peopleHeaders.indexOf('ID')] = '=ARRAYFORMULA(ROW(A2:A))';

	const sFormulas = emptyGrid(3, shiftsHeaders.length);
	sFormulas[0][shiftsHeaders.indexOf('Time')] = '=ARRAYFORMULA(IF(A2:A="","",J2:J&K2:K))';
	sFormulas[1][shiftsHeaders.indexOf('Spots')] = '=IF(A2="","","1 of 2")';

	const lFormulas = emptyGrid(2, logHeaders.length);
	lFormulas[1][logHeaders.indexOf('ID')] = '="SL-"&(ROW()-1)';

	return [
		{
			name: 'People',
			values: [
				peopleHeaders,
				['Real Volunteer', '202-555-9999', 'real.person@gmail.example', 'Active', '', '', '', false, '', 'NW', '123 Real St NW'],
				['Second Real', '202-555-8888', 'second@realdomain.org', 'Active', '', '', '', false, '', 'SE', '456 Real Ave SE']
			],
			formulas: pFormulas,
			notes: [
				peopleHeaders.map(() => ''),
				peopleHeaders.map((_, i) => (i === 0 ? 'Real secret note' : '')),
				peopleHeaders.map(() => '')
			]
		},
		{
			name: 'Shifts',
			values: [
				shiftsHeaders,
				[45995, '10am–12pm', 'Real Place', '1 of 2', 'Real Volunteer', 'Confirmed with sheets', '', 'Private note', 10, '10:00 AM', '12:00 PM', 'SH-1', 'SL-1'],
				[45996, '12–2pm', 'Real Place', '1 of 2', '', '', '', '', '', '12:00 PM', '2:00 PM', 'SH-2', '']
			],
			formulas: sFormulas,
			notes: [
				shiftsHeaders.map(() => ''),
				shiftsHeaders.map((_, i) => (i === 7 ? 'Shift secret note' : '')),
				shiftsHeaders.map((_, i) => (i === 7 ? 'Orphan note on blank cell' : ''))
			]
		},
		{
			name: 'Places',
			values: [
				placesHeaders,
				['Real Place', 'Location', 'Active', 'Ward 2', 'NW', '789 Real Blvd NW', 'Thu', '', '10am–2pm', '', true, false, 10, 'Yes', '', 'Real Place']
			]
		},
		{
			name: 'Availability',
			values: [availHeaders, ['Real Volunteer', 45992, true, false, false, false, false, false, false]]
		},
		{
			name: 'Sheet log',
			values: [logHeaders, ['SL-1', 'Out', 'Real Volunteer', 4]],
			formulas: lFormulas
		},
		{
			name: 'Email templates',
			values: [
				['Key', 'What it is', 'Words'],
				['send as', '', 'live-owner@gmail.example'],
				['welcome mode', '', 'Send'],
				['booked mode', '', 'Send'],
				['booked-scheduled mode', '', 'Draft'],
				['reminder mode', '', 'Send'],
				['report mode', '', 'Draft']
			]
		},
		{
			name: 'Home',
			values: [['Summary'], ['0']],
			formulas: [[''], ['=COUNTA(People!A2:A)']]
		},
		{
			name: 'Highlights',
			values: [['Highlights'], ['']],
			formulas: [[''], ['']]
		},
		{
			name: 'Problems',
			values: [['Problems'], ['']],
			formulas: [[''], ['']]
		},
		{
			name: 'Priority data',
			values: [['Place', 'Date', 'Ticked by'], ['Real Place', 45995, 'live-owner@gmail.example']]
		},
		{
			name: 'Home data',
			values: [['When', 'Source'], [45995, 'Home']],
			formulas: [['', ''], ['', '=Home!A1']]
		},
		{
			name: 'Onboarding form responses',
			values: [['Timestamp', 'Full Name', 'Email'], [45995, 'Real Volunteer', 'real.person@gmail.example']]
		},
		{
			name: 'Onboarding form log',
			values: [['Timestamp', 'Who'], [45995, 'live-owner@gmail.example']]
		},
		{
			name: 'Address check',
			hidden: true,
			values: [['Hash', 'Verdict'], ['abc', 'ok']]
		}
	];
}

function fakes(opts: {
	liveSheets?: FakeSheetDef[];
	extraFiles?: FakeFileDef[];
	liveForm?: FakeFormDef | null;
	extraForms?: FakeFormDef[];
	copyHasLinkedForm?: boolean;
	props?: Record<string, string>;
} = {}) {
	const logs: string[] = [];
	const deletedFiles: string[] = [];
	const liveWrites: string[] = [];
	const copySources: { srcId: string; copyId: string }[] = [];
	const insertSheetCalls: { ssId: string; name: string; index: number | undefined }[] = [];
	let copyCount = 0;

	const props: Record<string, string> = {
		liveSpreadsheetId: LIVE_ID,
		auditFolderId: FOLDER_ID,
		auditSendAs: SEND_AS,
		auditRecipient: RECIPIENT,
		auditServiceAccount: SERVICE_ACCT,
		...opts.props
	};

	const forms = new Map<string, FakeFormDef>();
	const liveForm: FakeFormDef | null =
		opts.liveForm === undefined
			? {
					id: 'live-form-id',
					title: 'Onboarding form',
					destinationId: LIVE_ID,
					accepting: true,
					responses: 5,
					items: [
						{ title: 'Full Name', type: 'TEXT' },
						{ title: 'Email', type: 'TEXT' }
					]
				}
			: opts.liveForm;
	if (liveForm) forms.set(liveForm.id, liveForm);

	const files = new Map<string, FakeFileDef>();
	files.set(LIVE_ID, {
		id: LIVE_ID,
		name: 'Volunteer HQ (live)',
		folderId: 'live-folder',
		owner: 'live-owner@gmail.example',
		sharingAccess: 'PRIVATE',
		editors: ['live-owner@gmail.example'],
		viewers: []
	});
	if (liveForm) {
		files.set(liveForm.id, {
			id: liveForm.id,
			name: liveForm.title,
			folderId: 'live-folder',
			owner: 'live-owner@gmail.example'
		});
	}
	for (const fm of opts.extraForms ?? []) {
		forms.set(fm.id, { ...fm });
		files.set(fm.id, {
			id: fm.id,
			name: fm.title,
			folderId: 'live-folder',
			owner: 'live-owner@gmail.example'
		});
	}
	for (const f of opts.extraFiles ?? []) {
		files.set(f.id, { ...f });
	}

	type StoredSheet = {
		name: string;
		hidden: boolean;
		formUrl: string | null;
		values: unknown[][];
		formulas: string[][];
		notes: string[][];
		spilled: boolean[][];
		lists: Record<number, string[]>;
	};
	type StoredSpreadsheet = {
		id: string;
		formUrl: string | null;
		sheets: StoredSheet[];
	};

	const spreadsheets = new Map<string, StoredSpreadsheet>();
	const toStoredSheet = (s: FakeSheetDef): StoredSheet => {
		const rows = s.values.length;
		const cols = Math.max(1, ...s.values.map((r) => r.length));
		const values = s.values.map((r) => {
			const row = r.slice();
			while (row.length < cols) row.push('');
			return row;
		});
		const formulas = s.formulas ? cloneGrid(s.formulas) : emptyGrid(rows, cols);
		const notes = s.notes ? cloneGrid(s.notes) : emptyGrid(rows, cols);
		const spilled = s.spilled ? cloneGrid(s.spilled) : [];
		const lists = { ...(s.lists ?? {}) };
		return { name: s.name, hidden: Boolean(s.hidden), formUrl: s.formUrl ?? null, values, formulas, notes, spilled, lists };
	};

	spreadsheets.set(LIVE_ID, {
		id: LIVE_ID,
		formUrl: liveForm ? `https://docs.google.com/forms/d/${liveForm.id}/edit` : null,
		sheets: (opts.liveSheets ?? defaultLiveSheets()).map(toStoredSheet)
	});

	const ensureSize = (s: StoredSheet, r: number, c: number) => {
		const cols = Math.max(c, s.values[0]?.length ?? 1);
		while (s.values.length < r) s.values.push(Array.from({ length: cols }, () => ''));
		while (s.formulas.length < r) s.formulas.push(Array.from({ length: cols }, () => ''));
		while (s.notes.length < r) s.notes.push(Array.from({ length: cols }, () => ''));
		for (let i = 0; i < s.values.length; i++) {
			while (s.values[i].length < cols) s.values[i].push('');
			while (s.formulas[i].length < cols) s.formulas[i].push('');
			while (s.notes[i].length < cols) s.notes[i].push('');
		}
	};

	const makeSheetApi = (ssId: string, s: StoredSheet) => {
		const recordWrite = (op: string) => {
			if (ssId === LIVE_ID) liveWrites.push(`${s.name}:${op}`);
		};
		const rangeObj = (r1: number, c1: number, numRows: number, numCols: number) => ({
			getValues: () =>
				Array.from({ length: numRows }, (_, dr) =>
					Array.from({ length: numCols }, (_, dc) => s.values[r1 - 1 + dr]?.[c1 - 1 + dc] ?? '')
				),
			getFormulas: () =>
				Array.from({ length: numRows }, (_, dr) =>
					Array.from({ length: numCols }, (_, dc) => s.formulas[r1 - 1 + dr]?.[c1 - 1 + dc] ?? '')
				),
			getNotes: () =>
				Array.from({ length: numRows }, (_, dr) =>
					Array.from({ length: numCols }, (_, dc) => s.notes[r1 - 1 + dr]?.[c1 - 1 + dc] ?? '')
				),
			setValue: (v: unknown) => {
				recordWrite(`setValue(${r1},${c1})`);
				ensureSize(s, r1, c1);
				s.values[r1 - 1][c1 - 1] = v;
			},
			setValues: (grid: unknown[][]) => {
				recordWrite(`setValues(${r1},${c1},${grid.length}x${grid[0]?.length ?? 0})`);
				ensureSize(s, r1 + grid.length - 1, c1 + (grid[0]?.length ?? 1) - 1);
				for (let dr = 0; dr < grid.length; dr++) {
					for (let dc = 0; dc < grid[dr].length; dc++) {
						s.values[r1 - 1 + dr][c1 - 1 + dc] = grid[dr][dc];
					}
				}
			},
			setFormula: (f: string) => {
				recordWrite(`setFormula(${r1},${c1})`);
				ensureSize(s, r1, c1);
				s.formulas[r1 - 1][c1 - 1] = f;
			},
			setNote: (n: string) => {
				recordWrite(`setNote(${r1},${c1})`);
				ensureSize(s, r1, c1);
				s.notes[r1 - 1][c1 - 1] = n;
			},
			getDataValidations: () =>
				Array.from({ length: numRows }, () =>
					Array.from({ length: numCols }, (_, dc) => {
						const opts = s.lists?.[c1 - 1 + dc];
						if (!opts) return null;
						return {
							getCriteriaType: () => 'VALUE_IN_LIST',
							getCriteriaValues: () => [opts, true],
							getAllowInvalid: () => false
						};
					})
				),
			getA1Notation: () => `R${r1}C${c1}`,
			getSheet: () => makeSheetApi(ssId, s)
		});
		return {
			getName: () => s.name,
			getFormUrl: () => s.formUrl,
			isSheetHidden: () => s.hidden,
			hideSheet: () => {
				recordWrite('hideSheet');
				s.hidden = true;
			},
			clearContents: () => {
				recordWrite('clearContents');
				s.values = s.values.map((r) => r.map(() => ''));
			},
			getLastRow: () => s.values.length,
			getLastColumn: () => Math.max(0, ...s.values.map((r) => r.length)),
			getMaxRows: () => s.values.length,
			getDataRange: () => rangeObj(1, 1, Math.max(1, s.values.length), Math.max(1, ...s.values.map((r) => r.length))),
			getRange: (r1: number, c1: number, numRows = 1, numCols = 1) => rangeObj(r1, c1, numRows, numCols),
			getRangeList: (a1s: string[]) => ({
				clearContent: () => {
					recordWrite(`clearContent(${a1s.length})`);
					for (const a1 of a1s) {
						const { r1, c1, r2, c2 } = a1ToCoords(a1);
						for (let r = r1; r <= r2; r++) {
							for (let c = c1; c <= c2; c++) {
								ensureSize(s, r, c);
								s.values[r - 1][c - 1] = '';
							}
						}
					}
					return makeSheetApi(ssId, s).getRangeList(a1s);
				},
				clearNote: () => {
					recordWrite(`clearNote(${a1s.length})`);
					for (const a1 of a1s) {
						const { r1, c1, r2, c2 } = a1ToCoords(a1);
						for (let r = r1; r <= r2; r++) {
							for (let c = c1; c <= c2; c++) {
								ensureSize(s, r, c);
								s.notes[r - 1][c - 1] = '';
							}
						}
					}
					return makeSheetApi(ssId, s).getRangeList(a1s);
				}
			}),
			getConditionalFormatRules: () => []
		};
	};

	const makeSpreadsheetApi = (ss: StoredSpreadsheet) => ({
		getId: () => ss.id,
		getFormUrl: () => ss.formUrl,
		getNumSheets: () => ss.sheets.length,
		getSheets: () => ss.sheets.map((s) => makeSheetApi(ss.id, s)),
		getSheetByName: (name: string) => {
			const found = ss.sheets.find((s) => s.name === name);
			return found ? makeSheetApi(ss.id, found) : null;
		},
		insertSheet: (name: string, index?: number) => {
			if (ss.id === LIVE_ID) liveWrites.push(`insertSheet:${name}`);
			insertSheetCalls.push({ ssId: ss.id, name, index });
			const s: StoredSheet = { name, hidden: false, formUrl: null, values: [['']], formulas: [['']], notes: [['']], spilled: [], lists: {} };
			const at = index === undefined ? Math.min(1, ss.sheets.length) : index;
			ss.sheets.splice(at, 0, s);
			return makeSheetApi(ss.id, s);
		},
		getProtections: () => [],
		getNamedRanges: () => []
	});

	const makeFileApi = (f: FakeFileDef) => ({
		getId: () => f.id,
		getName: () => f.name,
		setName: (name: string) => {
			if (f.id === LIVE_ID) liveWrites.push(`file.setName:${name}`);
			f.name = name;
		},
		moveTo: (folder: { getId(): string }) => {
			if (f.id === LIVE_ID) liveWrites.push('file.moveTo');
			f.folderId = folder.getId();
		},
		getOwner: () => ({ getEmail: () => f.owner }),
		getSharingAccess: () => f.sharingAccess ?? 'PRIVATE',
		getEditors: () => (f.editors ?? []).map((e) => ({ getEmail: () => e })),
		getViewers: () => (f.viewers ?? []).map((v) => ({ getEmail: () => v })),
		setTrashed: () => {
			deletedFiles.push(f.id);
		},
		makeCopy: (nameOrFolder: string | { getId(): string }, maybeFolder?: { getId(): string }) => {
			copyCount++;
			const newId = `copy-wb-${copyCount}`;
			copySources.push({ srcId: f.id, copyId: newId });
			const folderId = typeof nameOrFolder === 'string' ? maybeFolder?.getId() ?? null : nameOrFolder.getId();
			const name = typeof nameOrFolder === 'string' ? nameOrFolder : f.name;
			const src = spreadsheets.get(f.id)!;
			const copiedFormsBySrcId = new Map<string, string>();
			const copyOneFormUrl = (url: string | null): string | null => {
				if (opts.copyHasLinkedForm === false || !url) return null;
				const m = /\/d\/([^/]+)/.exec(url);
				const srcForm = m ? forms.get(m[1]) : undefined;
				if (!srcForm) return null;
				if (copiedFormsBySrcId.has(srcForm.id)) return copiedFormsBySrcId.get(srcForm.id)!;
				const formCopyId =
					copiedFormsBySrcId.size === 0
						? `copy-form-${copyCount}`
						: `copy-form-${copyCount}-${copiedFormsBySrcId.size + 1}`;
				const copiedForm: FakeFormDef = {
					id: formCopyId,
					title: srcForm.title,
					destinationId: newId,
					accepting: true,
					responses: srcForm.responses,
					items: [...(srcForm.items ?? [])]
				};
				forms.set(formCopyId, copiedForm);
				files.set(formCopyId, {
					id: formCopyId,
					name: srcForm.title,
					folderId,
					owner: SEND_AS
				});
				const copiedUrl = `https://docs.google.com/forms/d/${formCopyId}/edit`;
				copiedFormsBySrcId.set(srcForm.id, copiedUrl);
				return copiedUrl;
			};
			const copyFormUrl = copyOneFormUrl(src.formUrl);
			const newSs: StoredSpreadsheet = {
				id: newId,
				formUrl: copyFormUrl,
				sheets: src.sheets.map((s) => ({
					name: s.name,
					hidden: s.hidden,
					formUrl: copyOneFormUrl(s.formUrl),
					values: cloneGrid(s.values),
					formulas: cloneGrid(s.formulas),
					notes: cloneGrid(s.notes),
					spilled: cloneGrid(s.spilled),
					lists: { ...(s.lists ?? {}) }
				}))
			};
			spreadsheets.set(newId, newSs);
			const newFile: FakeFileDef = {
				id: newId,
				name,
				folderId,
				owner: SEND_AS,
				sharingAccess: 'PRIVATE',
				editors: [SEND_AS],
				viewers: []
			};
			files.set(newId, newFile);
			return makeFileApi(newFile);
		}
	});

	const makeFormApi = (fm: FakeFormDef) => ({
		getId: () => fm.id,
		getTitle: () => fm.title,
		setTitle: (t: string) => {
			if (fm.id === liveForm?.id) liveWrites.push(`form.setTitle:${t}`);
			fm.title = t;
		},
		getDestinationId: () => fm.destinationId,
		setAcceptingResponses: (v: boolean) => {
			if (fm.id === liveForm?.id) liveWrites.push(`form.setAccepting:${v}`);
			fm.accepting = v;
		},
		deleteAllResponses: () => {
			if (fm.id === liveForm?.id) liveWrites.push('form.deleteAllResponses');
			fm.responses = 0;
		},
		getItems: () => (fm.items ?? []).map((it) => ({ getTitle: () => it.title, getType: () => it.type }))
	});

	const globals = {
		console: { log: (s: string) => logs.push(String(s)) },
		PropertiesService: {
			getScriptProperties: () => ({
				getProperty: (k: string) => (k in props ? props[k] : null),
				setProperty: (k: string, v: string) => {
					props[k] = v;
				}
			})
		},
		Utilities: {
			DigestAlgorithm: { SHA_256: 'SHA_256' },
			computeDigest: (_algo: string, text: string) => {
				const buf = createHash('sha256').update(text, 'utf8').digest();
				return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
			},
			formatDate: () => '2026-12-11'
		},
		Sheets: {
			Spreadsheets: {
				get: (id: string, args: { ranges: string[] }) => {
					const ss = spreadsheets.get(id);
					if (!ss) throw new Error(`Missing spreadsheet: ${id}`);
					const name = args.ranges[0].slice(1, -1).replace(/''/g, "'");
					const sh = ss.sheets.find((x) => x.name === name);
					if (!sh) throw new Error(`Missing tab: ${name}`);
					const rowData = sh.values.map((row, r) => ({
						values: row.map((v, c) => {
							const f = sh.formulas[r]?.[c] ?? '';
							if (f) return { userEnteredValue: { formulaValue: f } };
							if (sh.spilled[r]?.[c] || v === '' || v === null || v === undefined) return {};
							return { userEnteredValue: { stringValue: String(v) } };
						})
					}));
					return { sheets: [{ data: [{ startRow: 0, startColumn: 0, rowData }] }] };
				}
			}
		},
		SpreadsheetApp: {
			ProtectionType: { RANGE: 'RANGE', SHEET: 'SHEET' },
			DataValidationCriteria: {
				VALUE_IN_LIST: 'VALUE_IN_LIST',
				VALUE_IN_RANGE: 'VALUE_IN_RANGE',
				CHECKBOX: 'CHECKBOX',
				NUMBER_GREATER_THAN_OR_EQUAL_TO: 'NUMBER_GREATER_THAN_OR_EQUAL_TO',
				DATE_BETWEEN: 'DATE_BETWEEN'
			},
			openById: (id: string) => {
				const ss = spreadsheets.get(id);
				if (!ss) throw new Error(`Missing spreadsheet: ${id}`);
				return makeSpreadsheetApi(ss);
			},
			flush: () => {}
		},
		DriveApp: {
			getFileById: (id: string) => {
				const f = files.get(id);
				if (!f) throw new Error(`Missing file: ${id}`);
				return makeFileApi(f);
			},
			getFolderById: (id: string) => ({
				getId: () => id,
				getFilesByName: (name: string) => {
					const matches = [...files.values()].filter((f) => f.folderId === id && f.name === name);
					let idx = 0;
					return {
						hasNext: () => idx < matches.length,
						next: () => makeFileApi(matches[idx++])
					};
				}
			})
		},
		FormApp: {
			openByUrl: (url: string) => {
				const m = /\/d\/([^/]+)/.exec(url);
				const fm = m ? forms.get(m[1]) : undefined;
				if (!fm) throw new Error(`Missing form: ${url}`);
				return makeFormApi(fm);
			}
		}
	};

	const ctx = loadMain(globals);
	return {
		ctx,
		logs,
		props,
		files,
		forms,
		spreadsheets,
		liveWrites,
		deletedFiles,
		copySources,
		insertSheetCalls,
		copyCount: () => copyCount
	};
}

describe('audit builder Main.js', () => {
	test('gates refuse live ID, live form ID, and form targeting live', () => {
		const f = fakes();
		expect(() => f.ctx.auditTarget_(LIVE_ID)).toThrow('refused: that is the live workbook');
		expect(() => f.ctx.auditFile_(LIVE_ID)).toThrow('refused: that is the live workbook');

		const liveFormFake = {
			getId: () => 'live-form-id',
			getDestinationId: () => 'copy-wb-1'
		};
		expect(() => f.ctx.auditForm_(liveFormFake, 'copy-wb-1', 'live-form-id')).toThrow();

		const wrongDestFake = {
			getId: () => 'copy-form-1',
			getDestinationId: () => LIVE_ID
		};
		expect(() => f.ctx.auditForm_(wrongDestFake, 'copy-wb-1', 'live-form-id')).toThrow();

		const okFormFake = {
			getId: () => 'copy-form-1',
			getDestinationId: () => 'copy-wb-1'
		};
		expect(f.ctx.auditForm_(okFormFake, 'copy-wb-1', 'live-form-id')).toBe(okFormFake);
	});

	test('build makes only read calls on live, renames old copy in folder, ignores outside folder, and deletes nothing', () => {
		const f = fakes({
			extraFiles: [
				{ id: 'old-in-folder', name: 'Volunteer HQ (audit)', folderId: FOLDER_ID, owner: SEND_AS },
				{ id: 'outside-folder', name: 'Volunteer HQ (audit)', folderId: 'other-folder', owner: SEND_AS }
			]
		});

		const res = f.ctx.build();
		expect(res.ok).toBe(true);
		expect(f.liveWrites).toEqual([]);
		expect(f.deletedFiles).toEqual([]);
		expect(f.files.get('old-in-folder')!.name).toBe('Volunteer HQ (audit, old 2026-12-11)');
		expect(f.files.get('outside-folder')!.name).toBe('Volunteer HQ (audit)');
		expect(f.props.auditCopyId).toBe(res.copyId);
	});

	test('build makes a second copy of the cleaned copy, renames the first to unclean without deleting, and closes both copies forms', () => {
		const f = fakes();
		const res = f.ctx.build();

		expect(res.ok).toBe(true);
		expect(f.copyCount()).toBe(2);
		expect(f.copySources).toEqual([
			{ srcId: LIVE_ID, copyId: 'copy-wb-1' },
			{ srcId: 'copy-wb-1', copyId: 'copy-wb-2' }
		]);
		expect(res.copyId).toBe('copy-wb-2');
		expect(f.props.auditCopyId).toBe('copy-wb-2');
		expect(f.deletedFiles).toEqual([]);

		expect(f.files.get('copy-wb-1')!.name).toBe('Volunteer HQ (audit, unclean 2026-12-11)');
		expect(f.files.get('copy-wb-1')!.folderId).toBe(FOLDER_ID);
		expect(f.files.get('copy-wb-2')!.name).toBe('Volunteer HQ (audit)');
		expect(f.files.get('copy-wb-2')!.folderId).toBe(FOLDER_ID);

		const form1 = f.forms.get('copy-form-1')!;
		const form2 = f.forms.get('copy-form-2')!;
		expect(form1.title).toBe('Onboarding form (audit, unclean 2026-12-11)');
		expect(f.files.get('copy-form-1')!.name).toBe('Onboarding form (audit, unclean 2026-12-11)');
		expect(form1.accepting).toBe(false);
		expect(form1.responses).toBe(0);

		expect(form2.title).toBe('Onboarding form (audit)');
		expect(f.files.get('copy-form-2')!.name).toBe('Onboarding form (audit)');
		expect(form2.accepting).toBe(false);
		expect(form2.responses).toBe(0);
		expect(res.formId).toBe('copy-form-2');

		expect(f.logs.join('\n').toLowerCase()).toContain('delete');
		expect(f.logs.join('\n').toLowerCase()).toContain('unclean');
	});

	test('build stops before makeCopy when live has an unknown tab', () => {
		const sheets = defaultLiveSheets();
		sheets.push({ name: 'Mystery tab', values: [['x']] });
		const f = fakes({ liveSheets: sheets });
		expect(() => f.ctx.build()).toThrow();
		expect(f.copyCount()).toBe(0);
	});

	test('a live workbook with extra tabs, live links and typed names builds clean: backups and form tabs cleared, kept tabs scrubbed', () => {
		const sheets = defaultLiveSheets();
		const tmpl = sheets.find((s) => s.name === 'Email templates')!;
		tmpl.values.push(['reply to', 'Ask lea@campaign-real.org', 'organizer@campaign-real.org']);
		tmpl.values.push(['welcome words', '', 'Visit https://volunteer.ankitdc.org/v today', 'link']);
		tmpl.formulas = tmpl.values.map((r) => r.map(() => ''));
		tmpl.formulas[tmpl.values.length - 1][3] = '=HYPERLINK("https://volunteer.ankitdc.org/v","Open")';
		const home = sheets.find((s) => s.name === 'Home')!;
		home.values.push(['Real Volunteer']);
		home.formulas!.push(['']);
		home.notes = [[''], [''], ['call 202-867-5309']];
		sheets.push(
			{ name: 'Home backup 12-11', hidden: true, values: [['Summary'], ['Real Volunteer'], ['second@realdomain.org']] },
			{
				name: 'Onboarding Form responses',
				values: [['Timestamp', 'Full Name', 'Email', 'Phone'], [45995, 'Second Real', 'second@realdomain.org', '202-555-8888']]
			},
			{ name: 'Developer Decoded', values: [['Topic', 'Words'], ['Who to call', 'Dennis at 202-867-5309']] },
			{ name: 'Calendar', values: [['Day'], ['0']], formulas: [[''], ['=COUNTA(Shifts!A2:A)']] },
			{ name: 'Signups', hidden: true, values: [['Who'], ['']] }
		);

		const f = fakes({ liveSheets: sheets, props: { liveMarkers: 'volunteer.ankitdc.org' } });
		f.ctx.previewClean();
		expect(f.logs.join('\n')).toContain('previewClean: no unknown tabs, 0 refused cells after scrub');

		const res = f.ctx.build();
		expect(res.ok).toBe(true);
		expect(f.liveWrites).toEqual([]);

		const copy = f.spreadsheets.get(res.copyId)!;
		const dump = (name: string) => {
			const sh = copy.sheets.find((s) => s.name === name)!;
			return JSON.stringify([sh.values, sh.formulas, sh.notes]);
		};
		const t = dump('Email templates');
		expect(t).not.toContain('campaign-real.org');
		expect(t).not.toContain('volunteer.ankitdc.org');
		expect(t).toContain('https://plateworks-volunteer-hq-audit.netlify.app/v');
		expect(t).toContain('organizer@example.com');
		const h = dump('Home');
		expect(h).toContain('Made-up name');
		expect(h).not.toContain('Real Volunteer');
		expect(h).not.toContain('867-5309');
		expect(dump('Home backup 12-11')).not.toContain('Real Volunteer');
		expect(dump('Onboarding Form responses')).not.toContain('Second Real');
		expect(dump('Developer Decoded')).not.toContain('867-5309');

		const allLogs = f.logs.join('\n');
		expect(allLogs).toContain('build: scrub Email templates -> email-domain 2, live-url 2');
		for (const secret of ['campaign-real', 'volunteer.ankitdc.org', 'Real Volunteer', 'Second Real', '867-5309']) {
			expect(allLogs).not.toContain(secret);
		}
	});

	test('previewClean leaves cells a spilling formula fills alone (no user-entered value), even when live rows put a name there', () => {
		const sheets = defaultLiveSheets();
		const hl = sheets.find((s) => s.name === 'Highlights')!;
		hl.values = [['Highlights', ''], ['Real Volunteer', 'real.person@gmail.example'], ['Second Real', '']];
		hl.formulas = [['', ''], ['=FILTER(People!A2:C, People!D2:D="Active")', ''], ['', '']];
		hl.spilled = [[false, false], [false, true], [true, false]];
		const f = fakes({ liveSheets: sheets });
		f.ctx.previewClean();
		const logs = f.logs.join('\n');
		expect(logs).toContain('previewClean: no unknown tabs, 0 refused cells after scrub');
		expect(logs).not.toContain('scrub Highlights');
	});

	test('build fits made-up rows to the copy dropdown lists and logs only counts by header', () => {
		const sheets = defaultLiveSheets();
		const people = sheets.find((x) => x.name === 'People')!;
		const statusCol = (people.values[0] as string[]).indexOf('Status');
		expect(statusCol).toBeGreaterThanOrEqual(0);
		people.lists = { [statusCol]: ['Onboarding call done', 'Maybe'] };
		const f = fakes({ liveSheets: sheets });
		const res = f.ctx.build();
		expect(res.ok).toBe(true);
		const copy = f.spreadsheets.get(res.copyId)!;
		const sheet = copy.sheets.find((x) => x.name === 'People')!;
		const statuses = sheet.values.slice(1).map((r) => r[statusCol]).filter((v) => v !== '' && v != null);
		expect(statuses.length).toBeGreaterThan(0);
		expect(statuses.every((v) => v === 'Onboarding call done' || v === 'Maybe')).toBe(true);
		const fitLine = f.logs.find((l) => l.startsWith('build: fill People fitted to rules -> '));
		expect(fitLine).toMatch(/Status \d+/);
	});

	test('build keeps every form copy, clean and unclean, in the audit folder', () => {
		const f = fakes();
		const res = f.ctx.build();
		expect(res.ok).toBe(true);
		const formFiles = [...f.files.values()].filter((x) => /^Onboarding form \(audit/.test(x.name));
		expect(formFiles.length).toBeGreaterThanOrEqual(2);
		const folders = new Set(formFiles.map((x) => x.folderId));
		expect(folders.size).toBe(1);
		const copyFile = [...f.files.values()].find((x) => x.name === 'Volunteer HQ (audit)')!;
		expect([...folders][0]).toBe(copyFile.folderId);
	});

	test('build stops with no linked form when copy has none', () => {
		const f = fakes({ copyHasLinkedForm: false });
		expect(() => f.ctx.build()).toThrow('no linked form');
	});

	test('clean keeps formula cells and spilling columns untouched, clears notes, and fill skips formula cells', () => {
		const sheets = defaultLiveSheets();
		const peopleDef = sheets.find((s) => s.name === 'People')!;
		const phoneCol = (peopleDef.values[0] as string[]).indexOf('Phone');
		peopleDef.formulas![1][phoneCol] = '=A2';
		peopleDef.values[1][phoneCol] = 'FORMULA_KEPT';

		const f = fakes({ liveSheets: sheets });
		const res = f.ctx.build();
		const copy = f.spreadsheets.get(res.copyId)!;

		const people = copy.sheets.find((s) => s.name === 'People')!;
		const idCol = (people.values[0] as string[]).indexOf('ID');
		// Spilling column on People kept its formula
		expect(people.formulas[1][idCol]).toBe('=ARRAYFORMULA(ROW(A2:A))');
		// Per-row formula in a filled column was NOT overwritten by fill
		expect(people.formulas[1][phoneCol]).toBe('=A2');
		expect(people.values[1][phoneCol]).toBe('FORMULA_KEPT');
		// Real volunteer note cleared
		expect(people.notes[1][0]).toBe('');
		// 40 People rows filled after header
		expect(people.values.length).toBe(41);

		const shifts = copy.sheets.find((s) => s.name === 'Shifts')!;
		const spotsCol = (shifts.values[0] as string[]).indexOf('Spots');
		const timeCol = (shifts.values[0] as string[]).indexOf('Time');
		// Per-row formula and spilling formula untouched
		expect(shifts.formulas[0][timeCol]).toBe('=ARRAYFORMULA(IF(A2:A="","",J2:J&K2:K))');
		expect(shifts.values[1][timeCol]).toBe('10am–12pm');
		expect(shifts.formulas[1][spotsCol]).toBe('=IF(A2="","","1 of 2")');
		expect(shifts.values[1][spotsCol]).toBe('1 of 2');
		expect(shifts.values[2][spotsCol]).toBe('');
		// Notes on cleaned Shifts cells (including blank cell note) are gone
		expect(shifts.notes[1][7]).toBe('');
		expect(shifts.notes[2][7]).toBe('');

		// Home formula untouched
		const home = copy.sheets.find((s) => s.name === 'Home')!;
		expect(home.formulas[1][0]).toBe('=COUNTA(People!A2:A)');
	});

	test('updates Email templates, Audit settings, and form copy settings', () => {
		const f = fakes();
		const res = f.ctx.build();
		const copy = f.spreadsheets.get(res.copyId)!;

		const tmpl = copy.sheets.find((s) => s.name === 'Email templates')!;
		const byKey = Object.fromEntries(tmpl.values.slice(1).map((r) => [String(r[0]), r[2]]));
		expect(byKey['send as']).toBe(SEND_AS);
		expect(byKey['welcome mode']).toBe('Off');
		expect(byKey['booked mode']).toBe('Off');
		expect(byKey['booked-scheduled mode']).toBe('Off');
		expect(byKey['reminder mode']).toBe('Off');
		expect(byKey['report mode']).toBe('Off');

		const auditSettings = copy.sheets.find((s) => s.name === 'Audit settings')!;
		expect(auditSettings.hidden).toBe(true);
		expect(auditSettings.values.map((r) => r[0])).toEqual(['Allowed recipient', RECIPIENT, SEND_AS]);

		const form = f.forms.get(res.formId)!;
		expect(form.title).toBe('Onboarding form (audit)');
		expect(f.files.get(res.formId)!.name).toBe('Onboarding form (audit)');
		expect(form.accepting).toBe(false);
		expect(form.responses).toBe(0);
	});

	test('failing checkSafety leaves auditCopyId set and logs unsafe', () => {
		const f = fakes();
		const res = f.ctx.build();
		const copy = f.spreadsheets.get(res.copyId)!;
		const places = copy.sheets.find((s) => s.name === 'Places')!;
		places.notes[1][0] = 'leaked@realperson.org';

		const safe = f.ctx.checkSafety();
		expect(safe).toBe(false);
		expect(f.props.auditCopyId).toBe(res.copyId);
		expect(f.logs.join('\n')).toContain('unsafe');
		expect(f.logs.join('\n')).not.toContain('leaked@realperson.org');
	});

	test('previewClean, build, checkSafety, and checkDrift never log any cell value or note', () => {
		const f = fakes();
		f.ctx.previewClean();
		const res = f.ctx.build();
		f.ctx.checkSafety();
		f.ctx.checkDrift();

		const allLogs = f.logs.join('\n');
		expect(allLogs).toContain('Sheet log ID row 2 formula: ="SL-"&(ROW()-1)');
		expect(allLogs).toContain('checkSafety ok');
		expect(res.ok).toBe(true);

		for (const secret of [
			'Real Volunteer',
			'real.person@gmail.example',
			'Real secret note',
			'Shift secret note',
			'Orphan note on blank cell',
			'live-owner@gmail.example',
			SEND_AS,
			RECIPIENT,
			'202-555-9999',
			'202-555-0100',
			'Mockridge',
			'Fieldstone'
		]) {
			expect(allLogs).not.toContain(secret);
		}
	});

	test('checkSafety(false) allows extra recipient on People and checkDrift detects live changes without logging values', () => {
		const f = fakes();
		const res = f.ctx.build();
		const copy = f.spreadsheets.get(res.copyId)!;
		const people = copy.sheets.find((s) => s.name === 'People')!;
		const emailCol = (people.values[0] as string[]).indexOf('Email');
		people.values[2][emailCol] = RECIPIENT;
		expect(f.ctx.checkSafety()).toBe(false);
		expect(f.ctx.checkSafety(false)).toBe(true);
		expect(f.ctx.checkSafetyAfterCase()).toBe(true);

		const places = copy.sheets.find((s) => s.name === 'Places')!;
		places.notes[1][0] = 'leaked@realperson.org';
		expect(f.ctx.checkSafetyAfterCase()).toBe(false);

		const livePeople = f.spreadsheets.get(LIVE_ID)!.sheets.find((s) => s.name === 'People')!;
		livePeople.values[0][0] = 'Volunteer Full Name';
		const drift = f.ctx.checkDrift();
		expect([...drift.liveOnly]).toContain('header People!A1');
		expect([...drift.copyOnly]).toContain('header People!A1');
		expect(f.logs.join('\n')).toContain('header People!A1');
		expect(f.logs.join('\n')).not.toContain('Volunteer Full Name');
	});

	test('build closes and renames every linked form on both copies and deduplicates duplicate URLs', () => {
		const sheets = defaultLiveSheets();
		// Same form URL repeated on a sheet, plus two distinct extra sheet-linked forms
		sheets.find((s) => s.name === 'Onboarding form responses')!.formUrl =
			'https://docs.google.com/forms/d/live-form-id/edit';
		sheets.find((s) => s.name === 'People')!.formUrl =
			'https://docs.google.com/forms/d/live-form-2/edit';
		sheets.find((s) => s.name === 'Shifts')!.formUrl =
			'https://docs.google.com/forms/d/live-form-3/edit';

		const f = fakes({
			liveSheets: sheets,
			extraForms: [
				{ id: 'live-form-2', title: 'Old form 2', destinationId: LIVE_ID, accepting: true, responses: 3 },
				{ id: 'live-form-3', title: 'Old form 3', destinationId: LIVE_ID, accepting: true, responses: 2 }
			]
		});

		const res = f.ctx.build();
		expect(res.ok).toBe(true);

		// First copy forms (1, 1-2, 1-3) and second copy forms (2, 2-2, 2-3) are all closed and renamed
		const expectedNames: [string, string][] = [
			['copy-form-1', 'Onboarding form (audit, unclean 2026-12-11)'],
			['copy-form-1-2', 'Onboarding form (audit, unclean 2026-12-11) 2'],
			['copy-form-1-3', 'Onboarding form (audit, unclean 2026-12-11) 3'],
			['copy-form-2', 'Onboarding form (audit)'],
			['copy-form-2-2', 'Onboarding form (audit) 2'],
			['copy-form-2-3', 'Onboarding form (audit) 3']
		];
		for (const [id, name] of expectedNames) {
			const fm = f.forms.get(id)!;
			expect(fm.title).toBe(name);
			expect(f.files.get(id)!.name).toBe(name);
			expect(fm.accepting).toBe(false);
			expect(fm.responses).toBe(0);
		}
		expect(f.forms.get('live-form-2')!.accepting).toBe(true);
		expect(f.forms.get('live-form-3')!.accepting).toBe(true);
	});

	test('checkSafety reports form-shared (tab "", row 0) when a linked form is not PRIVATE or shared beyond auditSendAs', () => {
		const f1 = fakes();
		const res1 = f1.ctx.build();
		f1.files.get(res1.formId)!.sharingAccess = 'ANYONE_WITH_LINK';
		expect(f1.ctx.checkSafety()).toBe(false);
		expect(f1.logs.join('\n')).toContain('checkSafety failure: tab=, row=0, kind=form-shared');

		const f2 = fakes();
		const res2 = f2.ctx.build();
		f2.files.get(res2.formId)!.editors = [SEND_AS, SERVICE_ACCT];
		expect(f2.ctx.checkSafety()).toBe(false);
		expect(f2.logs.join('\n')).toContain('checkSafety failure: tab=, row=0, kind=form-shared');

		const f3 = fakes();
		const res3 = f3.ctx.build();
		f3.files.get(res3.formId)!.viewers = ['other@example.com'];
		expect(f3.ctx.checkSafety()).toBe(false);
		expect(f3.logs.join('\n')).toContain('checkSafety failure: tab=, row=0, kind=form-shared');
	});

	test('checkSafety catches liveMarkers property, live workbook ID, and live form ID without logging markers', () => {
		const f = fakes({ props: { liveMarkers: 'live-app.example.org, second.live.org' } });
		const res = f.ctx.build();
		expect(res.ok).toBe(true);

		const copy = f.spreadsheets.get(res.copyId)!;
		const places = copy.sheets.find((s) => s.name === 'Places')!;
		// Made-up example.com link passes
		places.values[1][1] = 'https://audit.example.com/v/123';
		expect(f.ctx.checkSafety()).toBe(true);

		// Marker from Script Property fails
		places.values[1][1] = 'https://live-app.example.org/v/123';
		expect(f.ctx.checkSafety()).toBe(false);
		expect(f.logs.join('\n')).toContain('checkSafety failure: tab=Places, row=2, kind=live-url');

		// Live spreadsheet ID in a formula fails
		places.values[1][1] = '';
		places.formulas[1][1] = `=HYPERLINK("https://docs.google.com/spreadsheets/d/${LIVE_ID}/edit","live")`;
		expect(f.ctx.checkSafety()).toBe(false);

		// Live form ID in a note fails (even when liveMarkers property is unset)
		const fNoProp = fakes();
		const res2 = fNoProp.ctx.build();
		const copy2 = fNoProp.spreadsheets.get(res2.copyId)!;
		copy2.sheets.find((s) => s.name === 'Shifts')!.notes[1][0] = 'form live-form-id';
		expect(fNoProp.ctx.checkSafety()).toBe(false);
		expect(fNoProp.logs.join('\n')).toContain('checkSafety failure: tab=Shifts, row=2, kind=live-url');

		const allLogs = [...f.logs, ...fNoProp.logs].join('\n');
		for (const marker of ['live-app.example.org', 'second.live.org', LIVE_ID, 'live-form-id']) {
			expect(allLogs).not.toContain(marker);
		}
	});

	test('build inserts Audit settings at the end using getNumSheets so tab indexes do not drift', () => {
		const f = fakes();
		const liveCount = defaultLiveSheets().length;
		const res = f.ctx.build();
		expect(res.ok).toBe(true);

		expect(f.insertSheetCalls).toContainEqual({
			ssId: 'copy-wb-1',
			name: 'Audit settings',
			index: liveCount
		});

		const copy = f.spreadsheets.get(res.copyId)!;
		expect(copy.sheets[copy.sheets.length - 1].name).toBe('Audit settings');

		const drift = f.ctx.checkDrift();
		expect([...drift.liveOnly]).toEqual([]);
		expect([...drift.copyOnly]).toEqual([]);
	});
});
