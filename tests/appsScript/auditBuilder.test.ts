import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { beforeAll, describe, expect, test } from 'vitest';
import { readWorkbook } from '../../src/lib/workbook/read';
import { TABS, type Cell, type Grid } from '../../src/lib/workbook/shape';
import {
	makeWorkbook,
	PEOPLE_HEADERS,
	PLACES_HEADERS,
	SHEET_LOG_HEADERS,
	SHIFTS_HEADERS,
	withPlaces
} from '../fixtures/workbook';

/* The audit builder's pure rules, run in Node. Every row here is made up. */

type ClearTarget = { row: number; col: number; note: boolean };
type SafetyTab = { values: unknown[][]; notes: string[][]; formulas: string[][] };
type SafetyInput = {
	tabs: Record<string, SafetyTab>;
	emailColumns: Record<string, number[]>;
	recipient: string;
	sendAs: string;
	liveHashes: Set<string>;
	hash: (s: string) => string;
	sharing: { access: string; people: string[] };
	allowedSharers: string[];
	formSharings?: { access: string; people: string[] }[];
	liveMarkers?: string[];
	afterBuild: boolean;
};
type SafetyResult = {
	ok: boolean;
	counts: {
		cells: number;
		notes: number;
		emails: number;
		allowed: number;
		refused: number;
		phones: number;
		nameMatches: number;
	};
	failures: { tab: string; row: number; kind: string }[];
};
type Core = {
	AUDIT_CLEAN_TABS: string[];
	AUDIT_KEEP_TABS: string[];
	AUDIT_FILL_TABS: string[];
	tabPlan(names: string[]): { clean: string[]; keep: string[]; unknown: string[] };
	spillingColumns(formulaRows: string[][]): number[];
	cellsToClear(values: unknown[][], formulas: string[][], notes: string[][], spilling: number[]): ClearTarget[];
	findEmails(cell: unknown): string[];
	findPhones(cell: unknown): string[];
	phoneAllowed(digits: string): boolean;
	nameKey(text: unknown): string;
	safetyVerdict(input: SafetyInput): SafetyResult;
	homeInputScrub(values: unknown[][]): { row: number; col: number; value: string }[];
	homeLiveNameKeys(values: unknown[][]): string[];
	AUDIT_TEAM_NAMES: string[];
	keptCleanColumns(tabName: string, headerRow: unknown[]): number[];
	conformToRule(
		value: unknown,
		rule: { type: string; values: unknown[]; strict: boolean } | null
	): { value: unknown; changed: boolean };
	scrubKeptText(
		cell: unknown,
		ctx: { liveHosts?: string[]; allowedEmails?: string[]; liveHashes?: Set<string>; hash?: (s: string) => string; formula?: boolean }
	): { text: unknown; kinds: string[] };
};
type RowsApi = Core & {
	AUDIT_BLANK_HEADERS: Record<string, string[]>;
	madeUpRows(headers: Record<string, string[]>, opts: { today: number; recipient: string }): Record<string, Cell[][]>;
};

function load(withRows = false): RowsApi & vm.Context {
	const coreCode = readFileSync('apps-script/audit-builder/Core.js', 'utf8');
	const ctx = vm.createContext({ console: { log: () => {} } });
	vm.runInContext(coreCode, ctx, { filename: 'Core.js' });
	if (withRows) {
		const rowsCode = readFileSync('apps-script/audit-builder/Rows.js', 'utf8');
		vm.runInContext(rowsCode, ctx, { filename: 'Rows.js' });
	}
	return ctx as RowsApi & vm.Context;
}

const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

describe('audit builder Core.js', () => {
	let core: Core;

	beforeAll(() => {
		core = load();
	});

	describe('tabPlan', () => {
		test('classifies clean, keep, and unknown tabs', () => {
			const plan = core.tabPlan(['People', 'Home', 'Settings 2', 'Priority data', 'Audit settings']);
			expect({
				clean: [...plan.clean],
				keep: [...plan.keep],
				unknown: [...plan.unknown]
			}).toEqual({
				clean: ['People', 'Priority data'],
				keep: ['Home', 'Audit settings'],
				unknown: ['Settings 2']
			});
		});
		test('puts the live tabs added since 2026-12-11 in a list, and any backup tab in clean', () => {
			const plan = core.tabPlan([
				'Onboarding Form responses',
				'Signups',
				'Phone & text signups',
				'Form responses (raw)',
				'Calendar data',
				'Home backup 12-11',
				'Highlights backup 12-11',
				'Calendar',
				'Priorities',
				'Needs Attention',
				'Priority choices',
				'Developer Decoded',
				'Backups list later'
			]);
			expect([...plan.unknown]).toEqual(['Backups list later']);
			expect([...plan.keep]).toEqual(['Calendar', 'Priorities', 'Needs Attention', 'Priority choices', 'Developer Decoded']);
			expect(plan.clean).toContain('Home backup 12-11');
		});
	});

	describe('keptCleanColumns', () => {
		test('keeps Home data Setting and Setting key, and nothing on other tabs', () => {
			const hdr = ['When', 'Source', 'Setting', 'Value', 'Setting key'];
			expect(core.keptCleanColumns('Home data', hdr)).toEqual([2, 4]);
			expect(core.keptCleanColumns('People', hdr)).toEqual([]);
		});
	});

	describe('conformToRule', () => {
		const list = (values: string[], strict = true) => ({ type: 'list', values, strict });
		const times = ['7am', '9:30am', '10am', '12pm', '1:30pm', '4pm', '4:30pm'];

		test('leaves values alone when the rule is missing, not strict, or the value is blank', () => {
			expect(core.conformToRule('Active', null)).toEqual({ value: 'Active', changed: false });
			expect(core.conformToRule('Active', list(['Yes'], false))).toEqual({ value: 'Active', changed: false });
			expect(core.conformToRule('', list(['Yes']))).toEqual({ value: '', changed: false });
			expect(core.conformToRule(null, list(['Yes']))).toEqual({ value: null, changed: false });
		});

		test('matches exactly, then by case, then by one part of a comma list', () => {
			expect(core.conformToRule('Yes', list(['Yes', 'No']))).toEqual({ value: 'Yes', changed: false });
			expect(core.conformToRule('yes', list(['Yes', 'No']))).toEqual({ value: 'Yes', changed: true });
			expect(core.conformToRule('Tue, Thu', list(['Mon', 'Thu']))).toEqual({ value: 'Thu', changed: true });
		});

		test('fits times to the same or nearest allowed slot', () => {
			expect(core.conformToRule('10:00 AM', list(times)).value).toBe('10am');
			expect(core.conformToRule('1:30 PM', list(times)).value).toBe('1:30pm');
			expect(core.conformToRule('5:00 PM', list(times)).value).toBe('4:30pm');
			expect(core.conformToRule('9:00 AM', list(times)).value).toBe('9:30am');
		});

		test('maps true and false to yes and no options, and falls back to the first option', () => {
			expect(core.conformToRule(true, list(['Y', 'N'])).value).toBe('Y');
			expect(core.conformToRule(false, list(['Y', 'N'])).value).toBe('N');
			expect(core.conformToRule(2025, list(['2024', '2026'])).value).toBe('2024');
			expect(core.conformToRule('Paused', list([])).value).toBe('');
		});

		test('fits checkboxes, minimums and date ranges', () => {
			expect(core.conformToRule('yes', { type: 'checkbox', values: [], strict: true }).value).toBe(true);
			expect(core.conformToRule(0, { type: 'number-gte', values: [1], strict: true }).value).toBe(1);
			expect(core.conformToRule(5, { type: 'number-gte', values: [1], strict: true }).changed).toBe(false);
			const dates = { type: 'date-between', values: [100, 200], strict: true };
			expect(core.conformToRule(50, dates).value).toBe(100);
			expect(core.conformToRule(250, dates).value).toBe(200);
			expect(core.conformToRule(150, dates).changed).toBe(false);
		});
	});

	describe('scrubKeptText', () => {
		const ctx = {
			liveHosts: ['volunteer.ankitdc.org'],
			allowedEmails: ['me@gmail.example', 'me@hey.example'],
			liveHashes: new Set([sha256('jo realname')]),
			hash: sha256
		};

		test('swaps a live host for the test site, any case', () => {
			expect(core.scrubKeptText('See https://Volunteer.AnkitDC.org/v/x', ctx)).toEqual({
				text: 'See https://plateworks-volunteer-hq-audit.netlify.app/v/x',
				kinds: ['live-url']
			});
		});

		test('swaps real emails, keeps allowed and example.com ones', () => {
			const out = core.scrubKeptText('lea@campaign.org, me@gmail.example, a@example.com', ctx);
			expect(out.text).toBe('organizer@example.com, me@gmail.example, a@example.com');
			expect(out.kinds).toEqual(['email-domain']);
		});

		test('swaps real phones in text and numbers, keeps 555-01xx', () => {
			expect(core.scrubKeptText('call 202-867-5309', ctx).text).toBe('call 202-555-0100');
			expect(core.scrubKeptText(2028675309, ctx)).toEqual({ text: '202-555-0100', kinds: ['phone'] });
			expect(core.scrubKeptText('202-555-0123', ctx)).toEqual({ text: '202-555-0123', kinds: [] });
		});

		test('replaces only the line that matches a live name', () => {
			expect(core.scrubKeptText('Jo  Realname\nCall back Friday', ctx)).toEqual({
				text: 'Made-up name\nCall back Friday',
				kinds: ['name-match']
			});
		});

		test('in a formula, changes hosts and emails but not numbers', () => {
			const out = core.scrubKeptText('=HYPERLINK("https://volunteer.ankitdc.org","x@real.org")&2028675309', {
				...ctx,
				formula: true
			});
			expect(out.text).toBe('=HYPERLINK("https://plateworks-volunteer-hq-audit.netlify.app","organizer@example.com")&2028675309');
			expect(out.kinds).toEqual(['live-url', 'email-domain']);
		});

		test('every stand-in passes the safety check', () => {
			const out = core.scrubKeptText('Jo Realname', ctx);
			const verdict = core.safetyVerdict({
				tabs: { Home: { values: [[out.text], ['organizer@example.com'], ['202-555-0100']], notes: [], formulas: [] } },
				emailColumns: {},
				recipient: 'me@hey.example',
				sendAs: 'me@gmail.example',
				liveHashes: ctx.liveHashes,
				hash: sha256,
				sharing: { access: 'PRIVATE', people: ['me@gmail.example'] },
				allowedSharers: ['me@gmail.example'],
				liveMarkers: ['volunteer.ankitdc.org'],
				afterBuild: false
			});
			expect(verdict.failures).toEqual([]);
		});
	});

	describe('spillingColumns', () => {
		test('marks ARRAYFORMULA in row 1 col C and ignores plain row 2 formula', () => {
			const cols = core.spillingColumns([
				['', '', '=ARRAYFORMULA(IF(A2:A="","",A2:A))'],
				['', '=B2*2', '']
			]);
			expect([...cols]).toEqual([2]);
		});

		test('detects all spilling markers case-insensitively in rows 1 and 2', () => {
			const cols = core.spillingColumns([
				['=filter(A2:A,B2:B)', '=query(A:B,"select A")', '=map(A2:A,lambda(x,x))', '=byrow(A2:B,lambda(r,1))'],
				['', '', '', '', '=sort(A2:A)', '=unique(A2:A)', '={A2:A}']
			]);
			expect([...cols]).toEqual([0, 1, 2, 3, 4, 5, 6]);
		});
	});

	describe('cellsToClear', () => {
		test('skips spilling columns and formula cells, clears typed values in formula columns, and includes blank cells with notes', () => {
			const values = [
				['Name', 'Computed', 'Spill', 'NotesCol'],
				['Avery', 'typed-over', 'spilled-val', ''],
				['', 42, 'spilled-val-2', 'keep-note']
			];
			const formulas = [
				['', '', '=ARRAYFORMULA(A2:A)', ''],
				['', '', '', ''],
				['', '=A3&"x"', '', '']
			];
			const notes = [
				['', '', '', ''],
				['', '', 'spill-note', 'note-only'],
				['', 'note-on-formula', '', '']
			];
			const targets = core.cellsToClear(values, formulas, notes, [2]).map((t) => ({ ...t }));
			expect(targets).toEqual([
				{ row: 2, col: 1, note: false },
				{ row: 2, col: 2, note: false },
				{ row: 2, col: 4, note: true },
				{ row: 3, col: 4, note: false }
			]);
		});
	});

	describe('findEmails', () => {
		test('extracts and lowercases emails inside text', () => {
			expect([...core.findEmails('call x@Example.com today')]).toEqual(['x@example.com']);
			expect([...core.findEmails('Dom <Dom@HEY.example>, second.user+1@sub.example.com.')]).toEqual([
				'dom@hey.example',
				'second.user+1@sub.example.com'
			]);
			expect([...core.findEmails(null)]).toEqual([]);
		});
	});

	describe('findPhones and phoneAllowed', () => {
		test('extracts 10-digit phones from numbers and formatted strings, ignoring UUIDs and URLs', () => {
			expect([...core.findPhones(2025550123)]).toEqual(['2025550123']);
			expect([...core.findPhones(12025550123)]).toEqual(['2025550123']);
			expect([...core.findPhones('(202) 555-0199')]).toEqual(['2025550199']);
			expect([...core.findPhones('12-11 202-555-0123')]).toEqual(['2025550123']);
			expect([...core.findPhones('550e8400-e29b-41d4-a716-446655440000')]).toEqual([]);
			expect([...core.findPhones('https://example.com/v/ab12-cd34-ef56')]).toEqual([]);
		});

		test('allows only 555-01xx numbers', () => {
			expect(core.phoneAllowed('2025550123')).toBe(true);
			expect(core.phoneAllowed('2025551234')).toBe(false);
		});
	});

	describe('homeInputScrub', () => {
		/* A made-up Home with the typed Signature counts block and the Settings team row. */
		const home = (): unknown[][] => [
			['Home · Example campaign'],
			['Signature counts · Type in the white rows'],
			['Source', 'With circulator', 'In field hands', 'Validated', 'Total', 'As of', 'Notes'],
			['Shifts (fills itself from the Shifts tab)', 0, 0, 10, 10, '', 'Each shift count goes in Signatures reported.'],
			['Online', '', '', 5, 5, 'Wed, Dec 2', 'From the organizer sheet.'],
			['Pat Realperson, random spots', '', '', 2, 2, 'Fri, Nov 20', 'Not tied to a place.'],
			['', '', '', '', '', '', 'A stray note'],
			['', '', '', '', '', '', ''],
			['Total', 0, 0, 17, 17],
			['Settings · Type in the white cells.'],
			['Setting', 'Value', '', 'Used by'],
			['Team (one name per cell)', 'Pat', 'Quinn', '', 'Robin'],
			['The team list feeds the name dropdowns on the Sheet log.']
		];

		test('replaces every typed source label and clears every note in the counts block', () => {
			const changes = core.homeInputScrub(home());
			const at = (r: number, c: number) => changes.find((x) => x.row === r && x.col === c)?.value;
			expect(at(4, 0)).toBe('Made-up source 1');
			expect(at(5, 0)).toBe('Made-up source 2');
			expect(at(4, 6)).toBe('');
			expect(at(5, 6)).toBe('');
			expect(at(6, 6)).toBe('');
		});

		test('keeps the Shifts template row, the numbers, the dates and the Total row', () => {
			const changes = core.homeInputScrub(home());
			expect(changes.some((x) => x.row === 3)).toBe(false);
			expect(changes.some((x) => x.row === 8)).toBe(false);
			expect(changes.some((x) => x.row < 9 && x.col >= 1 && x.col <= 5)).toBe(false);
		});

		test('replaces each team name with a made-up one, in order, leaving blanks', () => {
			const changes = core.homeInputScrub(home()).filter((x) => x.row === 11);
			expect(changes).toEqual([
				{ row: 11, col: 1, value: core.AUDIT_TEAM_NAMES[0] },
				{ row: 11, col: 2, value: core.AUDIT_TEAM_NAMES[1] },
				{ row: 11, col: 4, value: core.AUDIT_TEAM_NAMES[2] }
			]);
		});

		test('a scrubbed Home has nothing left to change', () => {
			const values = home();
			for (const ch of core.homeInputScrub(values)) values[ch.row][ch.col] = ch.value;
			expect(core.homeInputScrub(values)).toEqual([]);
		});

		test('homeLiveNameKeys gives each live label, its part before a comma, and each team name', () => {
			const keys = core.homeLiveNameKeys(home());
			expect(keys).toEqual(
				expect.arrayContaining(['pat realperson, random spots', 'pat realperson', 'online', 'pat', 'quinn', 'robin'])
			);
			expect(keys).not.toContain('shifts (fills itself from the shifts tab)');
			expect(keys).not.toContain('random spots');
		});

		test('a Home without the block or the team row changes nothing', () => {
			expect(core.homeInputScrub([['Home'], ['Just a heading']])).toEqual([]);
		});
	});

	describe('safetyVerdict', () => {
		const RECIPIENT = 'dom@hey.example';
		const SEND_AS = 'sender@gmail.example';
		const SERVICE_ACCT = 'vhq-audit@project.iam.gserviceaccount.com';

		function baseInput(over: Partial<SafetyInput> = {}): SafetyInput {
			return {
				tabs: {
					People: {
						values: [
							['Name', 'Email', 'Phone', 'Home address'],
							['Avery Example', RECIPIENT, '202-555-0101', '100 Example St NW'],
							['Blake Sample', 'blake@example.com', '202-555-0102', '200 Example St SE']
						],
						notes: [
							['', '', '', ''],
							['', '', '', ''],
							['', '', '', '']
						],
						formulas: [
							['', '', '', ''],
							['', '', '', ''],
							['', '', '', '']
						]
					},
					Shifts: {
						values: [
							['Date', 'Volunteer'],
							[45995, 'Avery Example']
						],
						notes: [
							['', ''],
							['', '']
						],
						formulas: [
							['', ''],
							['', '']
						]
					},
					Places: {
						values: [
							['Name', 'Notes'],
							['Example Market', 'Made up note']
						],
						notes: [
							['', ''],
							['', '']
						],
						formulas: [
							['', ''],
							['', '']
						]
					},
					'Email templates': {
						values: [
							['Key', '', 'Words'],
							['send as', '', SEND_AS]
						],
						notes: [
							['', '', ''],
							['', '', '']
						],
						formulas: [
							['', '', ''],
							['', '', '']
						]
					},
					'Audit settings': {
						values: [['Allowed recipient'], [RECIPIENT], [SEND_AS]],
						notes: [[''], [''], ['']],
						formulas: [[''], [''], ['']]
					}
				},
				emailColumns: { People: [1] },
				recipient: RECIPIENT,
				sendAs: SEND_AS,
				liveHashes: new Set([sha256('live person'), sha256('999 live st nw')]),
				hash: sha256,
				sharing: { access: 'PRIVATE', people: [SEND_AS, SERVICE_ACCT] },
				allowedSharers: [SEND_AS, SERVICE_ACCT],
				afterBuild: true,
				...over
			};
		}

		test('clean made-up workbook passes', () => {
			const res = core.safetyVerdict(baseInput());
			expect(res.ok).toBe(true);
			expect([...res.failures]).toEqual([]);
			expect(res.counts.emails).toBe(5);
			expect(res.counts.allowed).toBe(5);
			expect(res.counts.refused).toBe(0);
			expect(res.counts.phones).toBe(2);
			expect(res.counts.nameMatches).toBe(0);
		});

		test('real-looking domain in Places value or Shifts note fails with email-domain', () => {
			const input1 = baseInput();
			input1.tabs.Places.values[1][1] = 'contact real@person.org';
			const res1 = core.safetyVerdict(input1);
			expect(res1.ok).toBe(false);
			expect(res1.failures.map((f) => ({ ...f }))).toEqual([{ tab: 'Places', row: 2, kind: 'email-domain' }]);

			const input2 = baseInput();
			input2.tabs.Shifts.notes[1][1] = 'emailed real@person.org';
			const res2 = core.safetyVerdict(input2);
			expect(res2.ok).toBe(false);
			expect(res2.failures.map((f) => ({ ...f }))).toEqual([{ tab: 'Shifts', row: 2, kind: 'email-domain' }]);
		});

		test('recipient on Shifts fails with recipient-place', () => {
			const input = baseInput();
			input.tabs.Shifts.values[1][1] = RECIPIENT;
			const res = core.safetyVerdict(input);
			expect(res.ok).toBe(false);
			expect(res.failures.map((f) => ({ ...f }))).toEqual([{ tab: 'Shifts', row: 2, kind: 'recipient-place' }]);
		});

		test('recipient on a formula view of People or a backup tab is allowed', () => {
			for (const tab of ['Home', 'Problems', 'Needs Attention', 'Home backup 12-11']) {
				const input = baseInput();
				input.tabs[tab] = { values: [['Header'], [RECIPIENT]], formulas: [[''], ['']], notes: [[''], ['']] };
				const res = core.safetyVerdict(input);
				expect(res.failures.filter((f) => f.kind === 'recipient-place')).toEqual([]);
			}
		});

		test('recipient twice on People fails with afterBuild true, passes with afterBuild false', () => {
			const input = baseInput({ afterBuild: true });
			input.tabs.People.values[2][1] = RECIPIENT;
			const resFail = core.safetyVerdict(input);
			expect(resFail.ok).toBe(false);
			expect(resFail.failures.map((f) => ({ ...f }))).toEqual([{ tab: 'People', row: 0, kind: 'recipient-count' }]);

			const resOk = core.safetyVerdict({ ...input, afterBuild: false });
			expect(resOk.ok).toBe(true);
		});

		test('sendAs allowed on Priority data and fails on People', () => {
			const inputOk = baseInput();
			inputOk.tabs['Priority data'] = {
				values: [
					['Place', 'Date', 'Ticked by'],
					['Example Market', 45995, SEND_AS]
				],
				notes: [['', '', ''], ['', '', '']],
				formulas: [['', '', ''], ['', '', '']]
			};
			expect(core.safetyVerdict(inputOk).ok).toBe(true);

			const inputFail = baseInput();
			inputFail.tabs.People.values[2][1] = SEND_AS;
			const res = core.safetyVerdict(inputFail);
			expect(res.ok).toBe(false);
			expect(res.failures.map((f) => ({ ...f }))).toEqual([{ tab: 'People', row: 3, kind: 'send-as-place' }]);
		});

		test('hashed live name or address in value or note gives name-match', () => {
			const input1 = baseInput();
			input1.tabs.Places.values[1][0] = '  Live   Person ';
			const res1 = core.safetyVerdict(input1);
			expect(res1.ok).toBe(false);
			expect(res1.failures.map((f) => ({ ...f }))).toEqual([{ tab: 'Places', row: 2, kind: 'name-match' }]);

			const input2 = baseInput();
			input2.tabs.Shifts.notes[1][0] = '999 Live St NW';
			const res2 = core.safetyVerdict(input2);
			expect(res2.ok).toBe(false);
			expect(res2.failures.map((f) => ({ ...f }))).toEqual([{ tab: 'Shifts', row: 2, kind: 'name-match' }]);
		});

		test('a live name inside longer text gives name-match', () => {
			const input = baseInput();
			input.tabs.Places.values[1][0] = 'Live Person, Dec 6 afternoon';
			const res = core.safetyVerdict(input);
			expect(res.failures.map((f) => ({ ...f }))).toEqual([{ tab: 'Places', row: 2, kind: 'name-match' }]);
		});

		test('a Home with an unscrubbed counts label or team name gives home-input', () => {
			const input = baseInput();
			const blank = (n: number) => Array.from({ length: n }, () => Array(7).fill(''));
			input.tabs.Home = {
				values: [
					['Source', 'With circulator', 'In field hands', 'Validated', 'Total', 'As of', 'Notes'],
					['Someone typed', '', '', 2, 2, '', ''],
					['Total', 0, 0, 2, 2, '', ''],
					['Team (one name per cell)', 'Pat', '', '', '', '', '']
				],
				notes: blank(4),
				formulas: blank(4)
			};
			const res = core.safetyVerdict(input);
			expect(res.failures.map((f) => ({ ...f }))).toEqual([
				{ tab: 'Home', row: 2, kind: 'home-input' },
				{ tab: 'Home', row: 4, kind: 'home-input' }
			]);
		});

		test('non-555-01xx phone in value or note gives phone', () => {
			const input = baseInput();
			input.tabs.Shifts.notes[1][1] = '202-555-1234';
			const res = core.safetyVerdict(input);
			expect(res.ok).toBe(false);
			expect(res.failures.map((f) => ({ ...f }))).toEqual([{ tab: 'Shifts', row: 2, kind: 'phone' }]);
		});

		test('IMPORTRANGE formula gives import-formula', () => {
			const input = baseInput();
			input.tabs.Places.formulas[1][0] = '=IMPORTRANGE("abc","People!A:A")';
			const res = core.safetyVerdict(input);
			expect(res.ok).toBe(false);
			expect(res.failures.map((f) => ({ ...f }))).toEqual([{ tab: 'Places', row: 2, kind: 'import-formula' }]);
		});

		test('sharing access other than PRIVATE or unlisted person gives shared', () => {
			const input1 = baseInput({ sharing: { access: 'ANYONE_WITH_LINK', people: [SEND_AS] } });
			const res1 = core.safetyVerdict(input1);
			expect(res1.ok).toBe(false);
			expect(res1.failures.map((f) => ({ ...f }))).toEqual([{ tab: '', row: 0, kind: 'shared' }]);

			const input2 = baseInput({ sharing: { access: 'PRIVATE', people: [SEND_AS, 'stranger@example.org'] } });
			const res2 = core.safetyVerdict(input2);
			expect(res2.ok).toBe(false);
			expect(res2.failures.map((f) => ({ ...f }))).toEqual([{ tab: '', row: 0, kind: 'shared' }]);
		});

		test('form sharing not PRIVATE or with person other than sendAs gives form-shared', () => {
			const inputOk = baseInput({ formSharings: [{ access: 'PRIVATE', people: [SEND_AS] }] });
			expect(core.safetyVerdict(inputOk).ok).toBe(true);

			const input1 = baseInput({ formSharings: [{ access: 'ANYONE_WITH_LINK', people: [SEND_AS] }] });
			const res1 = core.safetyVerdict(input1);
			expect(res1.ok).toBe(false);
			expect(res1.failures.map((f) => ({ ...f }))).toEqual([{ tab: '', row: 0, kind: 'form-shared' }]);

			const input2 = baseInput({ formSharings: [{ access: 'PRIVATE', people: [SEND_AS, SERVICE_ACCT] }] });
			const res2 = core.safetyVerdict(input2);
			expect(res2.ok).toBe(false);
			expect(res2.failures.map((f) => ({ ...f }))).toEqual([{ tab: '', row: 0, kind: 'form-shared' }]);
		});

		test('value, note, or formula containing a liveMarker fails with live-url while example.com link passes', () => {
			const markers = ['live-app.example.org', 'live-wb-id-123'];

			const inputOk = baseInput({ liveMarkers: markers });
			inputOk.tabs.Places.values[1][1] = 'https://audit-app.example.com/v/abc';
			expect(core.safetyVerdict(inputOk).ok).toBe(true);

			const inputVal = baseInput({ liveMarkers: markers });
			inputVal.tabs.Places.values[1][1] = 'https://live-app.example.org/v/abc';
			const resVal = core.safetyVerdict(inputVal);
			expect(resVal.ok).toBe(false);
			expect(resVal.failures.map((f) => ({ ...f }))).toEqual([{ tab: 'Places', row: 2, kind: 'live-url' }]);

			const inputNote = baseInput({ liveMarkers: markers });
			inputNote.tabs.Shifts.notes[1][1] = 'copied from LIVE-WB-ID-123';
			const resNote = core.safetyVerdict(inputNote);
			expect(resNote.ok).toBe(false);
			expect(resNote.failures.map((f) => ({ ...f }))).toEqual([{ tab: 'Shifts', row: 2, kind: 'live-url' }]);

			const inputFormula = baseInput({ liveMarkers: markers });
			inputFormula.tabs.Places.formulas[1][0] = '=HYPERLINK("https://LIVE-APP.EXAMPLE.ORG/v/1", "link")';
			const resFormula = core.safetyVerdict(inputFormula);
			expect(resFormula.ok).toBe(false);
			expect(resFormula.failures.map((f) => ({ ...f }))).toEqual([{ tab: 'Places', row: 2, kind: 'live-url' }]);
		});

		test('JSON.stringify(verdict) never contains any cell value or note from input', () => {
			const input = baseInput({ liveMarkers: ['secret-live-host.org'] });
			input.tabs.Places.values[1][1] = 'secret-value-xyz real@person.org 202-555-9999 https://secret-live-host.org/v/1';
			input.tabs.Shifts.notes[1][1] = 'secret-note-abc Live Person';
			const verdict = core.safetyVerdict(input);
			const serialized = JSON.stringify(verdict);
			for (const secret of [
				'secret-value-xyz',
				'real@person.org',
				'202-555-9999',
				'secret-note-abc',
				'secret-live-host.org',
				'Live Person',
				'Avery Example',
				'blake@example.com',
				RECIPIENT,
				SEND_AS
			]) {
				expect(serialized).not.toContain(secret);
			}
		});
	});
});

describe('madeUpRows (Rows.js)', () => {
	const TODAY = 45995; // Thursday 2025-12-04
	const RECIPIENT = 'dom@hey.example';

	const headers: Record<string, string[]> = {
		People: [
			...PEOPLE_HEADERS,
			'Interaction notes',
			'Follow up on',
			'Away until',
			'Online promotion',
			'Onboarding form on file',
			'ID',
			'Web app link',
			'Email Status',
			'Buddy'
		],
		Shifts: [...SHIFTS_HEADERS, 'Start', 'End', 'ID', 'Stack ID', 'Buddy', 'Going with a friend', 'Worth going back', 'Report note'],
		Places: [...PLACES_HEADERS, 'Start time', 'End time'],
		Availability: [...TABS.availability.headers, 'ID'],
		'Sheet log': SHEET_LOG_HEADERS.map((h) =>
			h === 'Sheets' ? 'Blank sheets needed' : h === 'Drop-off/pickup scheduled' ? 'Blank sheets handoff date' : h
		)
	};

	let api: RowsApi;

	beforeAll(() => {
		api = load(true);
	});

	function colIndex(tab: string, header: string): number {
		return headers[tab].indexOf(header);
	}

	/**
	 * Simulates the live workbook's computed formula cells that Rows.js leaves
	 * blank so readWorkbook() can read madeUpRows the way it reads live:
	 * - Shifts.Time is built from Start and End (e.g. "10am–12pm").
	 * - Shifts.Spots uses 2 spots per shift ("1 of 2") so full (2) and over-full (3) shifts match live.
	 * - Sheet log.ID uses a synthetic hidden ID (S0001..S0010).
	 */
	function withComputed(rows: Record<string, Cell[][]>): Record<string, Cell[][]> {
		const toShort = (s: Cell) => String(s ?? '').replace(/:00\s*/i, '').replace(/\s+/g, '').toLowerCase();
		const dateCol = colIndex('Shifts', 'Date');
		const startCol = colIndex('Shifts', 'Start');
		const endCol = colIndex('Shifts', 'End');
		const timeCol = colIndex('Shifts', 'Time');
		const locCol = colIndex('Shifts', 'Location');
		const spotsCol = colIndex('Shifts', 'Spots');
		const volCol = colIndex('Shifts', 'Volunteer');
		const statusCol = colIndex('Shifts', 'Status');
		const idCol = colIndex('Sheet log', 'ID');
		const shiftKeyOf = (r: Cell[]) => `${r[dateCol]}|${r[startCol]}|${r[endCol]}|${r[locCol]}`;
		const rowCounts = new Map<string, { total: number; active: number }>();
		for (const r of rows.Shifts) {
			const st = String(r[statusCol] ?? '');
			if (st === 'Cancelled' || st === 'Rescheduled' || st === 'Moved') continue;
			const k = shiftKeyOf(r);
			const entry = rowCounts.get(k) ?? { total: 0, active: 0 };
			entry.total += 1;
			if (r[volCol]) entry.active += 1;
			rowCounts.set(k, entry);
		}
		return {
			...rows,
			Shifts: rows.Shifts.map((r) => {
				const copy = r.slice();
				copy[timeCol] = `${toShort(r[startCol])}–${toShort(r[endCol])}`;
				const counts = rowCounts.get(shiftKeyOf(r)) ?? { total: 0, active: 0 };
				// Keep 2 spots on the deliberate 3-row over-full shift so over-spots fires; otherwise match the shift's rows.
				const cap = counts.total === 3 && counts.active === 3 ? 2 : counts.total;
				copy[spotsCol] = `${counts.active} of ${cap}`;
				return copy;
			}),
			'Sheet log': rows['Sheet log'].map((r, i) => {
				const copy = r.slice();
				copy[idCol] = `S${String(i + 1).padStart(4, '0')}`;
				return copy;
			})
		};
	}

	test('DC Home addresses are real public addresses the geocoder can find, in their quadrant', () => {
		const out = api.madeUpRows(headers, { today: TODAY, recipient: RECIPIENT });
		const addr = colIndex('People', 'Home address');
		const quadCol = colIndex('People', 'Home quadrant');
		const zipCol = colIndex('People', 'ZIP');
		const invented = /\b(Example|Sample|Fixture|Specimen|Mockingbird|Rehearsal)\b/;
		out.People.forEach((row, i) => {
			const a = String(row[addr] ?? '');
			if (i === 36) {
				expect(a).toContain('Silver Spring, MD');
				return;
			}
			if (i === 37) {
				expect(a).toBe('99999 Nowhere Pl NW');
				return;
			}
			expect(a).not.toMatch(invented);
			expect(a.endsWith(' ' + String(row[quadCol]))).toBe(true);
			expect(String(row[zipCol])).toMatch(/^20\d{3}$/);
		});
	});

	test('row counts and Shifts date window match spec', () => {
		const out = api.madeUpRows(headers, { today: TODAY, recipient: RECIPIENT });
		expect(out.People).toHaveLength(40);
		expect(out.Shifts).toHaveLength(60);
		expect(out.Places).toHaveLength(12);
		expect(out.Availability).toHaveLength(20);
		expect(out['Sheet log']).toHaveLength(10);

		const dateCol = colIndex('Shifts', 'Date');
		for (const row of out.Shifts) {
			const d = row[dateCol] as number;
			expect(d).toBeGreaterThanOrEqual(TODAY - 7);
			expect(d).toBeLessThanOrEqual(TODAY + 21);
		}
	});

	test('is deterministic across calls', () => {
		const a = api.madeUpRows(headers, { today: TODAY, recipient: RECIPIENT });
		const b = api.madeUpRows(headers, { today: TODAY, recipient: RECIPIENT });
		expect(JSON.stringify(a)).toBe(JSON.stringify(b));
	});

	test('addresses and phones follow safety rules and recipient has >= 3 shifts', () => {
		const out = api.madeUpRows(headers, { today: TODAY, recipient: RECIPIENT });
		const emailCol = colIndex('People', 'Email');
		const phoneCol = colIndex('People', 'Phone');
		const nameCol = colIndex('People', 'Name');
		const volCol = colIndex('Shifts', 'Volunteer');

		let recipientName = '';
		let recipientCount = 0;
		for (const row of out.People) {
			const em = row[emailCol];
			if (em !== null && em !== undefined && String(em).trim() !== '') {
				const s = String(em).trim().toLowerCase();
				if (s === RECIPIENT) {
					recipientCount++;
					recipientName = String(row[nameCol]);
				} else {
					expect(s).toMatch(/@example\.com$/);
				}
			}
			const ph = row[phoneCol];
			if (ph !== null && ph !== undefined && String(ph).trim() !== '') {
				const found = api.findPhones(ph);
				expect(found).toHaveLength(1);
				expect(api.phoneAllowed(found[0])).toBe(true);
			}
		}
		expect(recipientCount).toBe(1);
		const recipientShifts = out.Shifts.filter((r) => r[volCol] === recipientName);
		expect(recipientShifts.length).toBeGreaterThanOrEqual(3);
	});

	test('recipient starts blank while keeping another Onboard Call Done, Send Welcome row and uses only the new People statuses', () => {
		const out = api.madeUpRows(headers, { today: TODAY, recipient: RECIPIENT });
		const emailCol = colIndex('People', 'Email');
		const statusCol = colIndex('People', 'Status');
		const formCol = colIndex('People', 'Onboarding form on file');
		const dcCol = colIndex('People', 'DC resident');
		const nameCol = colIndex('People', 'Name');
		const phoneCol = colIndex('People', 'Phone');

		const nameCounts = new Map<string, number>();
		for (const row of out.People) {
			const n = String(row[nameCol]);
			nameCounts.set(n, (nameCounts.get(n) ?? 0) + 1);
		}

		const recipientRow = out.People.find((r) => r[emailCol] === RECIPIENT);
		expect(recipientRow).toBeDefined();
		expect(recipientRow![statusCol]).toBe('');

		const allowedStatuses = new Set([
			'',
			'Filled Out Onboard Form',
			'Onboard Call Done, Send Welcome',
			"Onboard Call Done, Don't Welcome",
			'Currently Uninterested'
		]);
		const seenStatuses = new Set(out.People.map((r) => String(r[statusCol] ?? '')));
		expect([...seenStatuses].every((s) => allowedStatuses.has(s))).toBe(true);
		expect(seenStatuses.size).toBe(allowedStatuses.size);

		const otherOnboarding = out.People.filter(
			(r) => r[emailCol] !== RECIPIENT && r[statusCol] === 'Onboard Call Done, Send Welcome'
		);
		expect(otherOnboarding.length).toBeGreaterThanOrEqual(1);

		const plainActive = out.People.filter(
			(r) =>
				r[emailCol] !== RECIPIENT &&
				typeof r[emailCol] === 'string' &&
				/@example\.com$/i.test(String(r[emailCol])) &&
				r[statusCol] === 'Onboard Call Done, Send Welcome' &&
				String(r[formCol] ?? '').toLowerCase() === 'yes' &&
				r[dcCol] === 'Y' &&
				Boolean(r[phoneCol]) &&
				nameCounts.get(String(r[nameCol])) === 1
		);
		expect(plainActive.length).toBeGreaterThanOrEqual(1);
	});

	test('covers deliberate edge cases, onboarding flag, places, cross-refs, and blank headers', () => {
		const out = api.madeUpRows(headers, { today: TODAY, recipient: RECIPIENT });

		// Two People rows share a name; one has no email and no phone; all but two have Onboarding form on file = yes
		const nameCol = colIndex('People', 'Name');
		const emailCol = colIndex('People', 'Email');
		const phoneCol = colIndex('People', 'Phone');
		const formCol = colIndex('People', 'Onboarding form on file');
		const names = out.People.map((r) => String(r[nameCol]));
		const uniqueNames = new Set(names);
		expect(uniqueNames.size).toBe(39);
		expect(out.People.filter((r) => !r[emailCol] && !r[phoneCol])).toHaveLength(1);
		expect(out.People.filter((r) => String(r[formCol] ?? '').toLowerCase() === 'yes')).toHaveLength(38);
		expect(out.People.filter((r) => r[formCol] === null || r[formCol] === '')).toHaveLength(2);

		// Cross-references: Shifts Volunteer -> People Name; Shifts Stack ID is left blank
		const volCol = colIndex('Shifts', 'Volunteer');
		const stackCol = colIndex('Shifts', 'Stack ID');
		expect((api as Record<string, unknown>).stackIdFor).toBeUndefined();
		expect(api.AUDIT_BLANK_HEADERS.Shifts).toContain('Stack ID');
		for (const row of out.Shifts) {
			if (row[volCol]) expect(uniqueNames.has(String(row[volCol]))).toBe(true);
			expect(row[stackCol] === null || row[stackCol] === undefined || row[stackCol] === '').toBe(true);
		}

		// Places coverage: both types, ticked/unticked Send volunteers, Suggested & Done, Priority, Name last saved
		const pName = colIndex('Places', 'Name');
		const pType = colIndex('Places', 'Type');
		const pStatus = colIndex('Places', 'Status');
		const pSend = colIndex('Places', 'Send volunteers');
		const pPriority = colIndex('Places', 'Priority');
		const pSaved = colIndex('Places', 'Name last saved (automatic)');
		expect(out.Places.some((r) => r[pType] === 'Location')).toBe(true);
		expect(out.Places.some((r) => r[pType] === 'Event')).toBe(true);
		expect(out.Places.some((r) => r[pSend] === true)).toBe(true);
		expect(out.Places.some((r) => r[pSend] === false)).toBe(true);
		expect(out.Places.some((r) => r[pStatus] === 'Suggested')).toBe(true);
		expect(out.Places.some((r) => r[pStatus] === 'Done')).toBe(true);
		expect(out.Places.some((r) => r[pPriority] === true)).toBe(true);
		for (const row of out.Places) {
			expect(row[pSaved]).toBe(row[pName]);
		}

		// Every header in AUDIT_BLANK_HEADERS[tab] is blank in every row
		for (const tab of Object.keys(headers)) {
			const blanks = api.AUDIT_BLANK_HEADERS[tab] ?? [];
			for (const h of blanks) {
				const c = colIndex(tab, h);
				if (c < 0) continue;
				for (const row of out[tab]) {
					expect(row[c] === null || row[c] === undefined || row[c] === '').toBe(true);
				}
			}
		}
	});

	test('readWorkbook reads the made-up rows with only the deliberate problem kinds', () => {
		const raw = api.madeUpRows(headers, { today: TODAY, recipient: RECIPIENT });
		const sim = withComputed(raw);
		const wb = withPlaces(makeWorkbook(), headers.Places);
		for (const tab of Object.keys(headers)) {
			wb[tab] = [headers[tab], ...(sim[tab] as Grid)];
		}
		const res = readWorkbook(wb);
		expect(res.ok).toBe(true);
		if (!res.ok) return;
		const kinds = res.problems.map((p) => p.kind).sort();
		expect(kinds).toEqual(['double-booked', 'double-booked', 'over-spots', 'same-name-twice']);
	});

	test('People rows include the four new columns and Sheet log uses the new blank-sheet headers', () => {
		const out = api.madeUpRows(headers, { today: TODAY, recipient: RECIPIENT });
		for (const h of ['Interaction notes', 'Follow up on', 'Away until', 'Online promotion']) {
			const c = colIndex('People', h);
			expect(out.People.some((r) => r[c] !== null && r[c] !== '')).toBe(true);
			expect(out.People.some((r) => r[c] === null)).toBe(true);
		}
		const neededCol = colIndex('Sheet log', 'Blank sheets needed');
		const handoffCol = colIndex('Sheet log', 'Blank sheets handoff date');
		expect(out['Sheet log'].every((r) => typeof r[neededCol] === 'number' && (r[neededCol] as number) > 0)).toBe(true);
		expect(out['Sheet log'].some((r) => typeof r[handoffCol] === 'number')).toBe(true);
	});
});
