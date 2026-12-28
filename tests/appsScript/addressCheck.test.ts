/* eslint-disable @typescript-eslint/no-explicit-any */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';

/* The email script's address check, run in Node. Every row and address here is made up. */

const WELCOME_CORE = readFileSync('apps-script/welcome/Core.js', 'utf8');
const CORE = readFileSync('apps-script/emails/Core.js', 'utf8');
const MAIN = readFileSync('apps-script/emails/Main.js', 'utf8');

function load(extra: Record<string, unknown> = {}, withMain = false): any {
	const ctx = vm.createContext({ console: { log: () => {} }, ...extra });
	vm.runInContext(WELCOME_CORE, ctx, { filename: 'WelcomeCore.js' });
	vm.runInContext(CORE, ctx, { filename: 'EmailsCore.js' });
	if (withMain) vm.runInContext(MAIN, ctx, { filename: 'EmailsMain.js' });
	return ctx;
}

const core = load();
const TODAY = '2026-12-10';

const inDc = (street: string) => ({
	status: 'OK',
	results: [
		{
			formatted_address: `${street}, Washington, DC 20001, USA`,
			address_components: [
				{ long_name: 'Washington', short_name: 'Washington', types: ['locality', 'political'] },
				{ long_name: 'District of Columbia', short_name: 'DC', types: ['administrative_area_level_1', 'political'] }
			]
		}
	]
});
const inMaryland = {
	status: 'OK',
	results: [
		{
			formatted_address: '1 Made-up Rd, Hyattsville, MD 20782, USA',
			address_components: [{ long_name: 'Maryland', short_name: 'MD', types: ['administrative_area_level_1', 'political'] }]
		}
	]
};
const nothing = { status: 'ZERO_RESULTS', results: [] };

/** A plain object copy, so a result made in the vm compares equal to one made here. */
const plain = (x: unknown) => JSON.parse(JSON.stringify(x));

describe('the address check rules', () => {
	test('the Home address column is found by header, and blank addresses are skipped', () => {
		const grid = [
			['Name', 'Email', ' home ADDRESS ', 'Unit'],
			['Sam Rivera', 'sam@example.com', '100 Example St NW', ''],
			['Alex Kim', 'alex@example.com', '   ', ''],
			['Jo Park', '', '', ''],
			['Max Ortiz', '', '400 Example St SW', '']
		];
		expect(plain(core.emailsAddressRows(grid))).toEqual({ column: 2, rows: [{ row: 2, index: 1 }, { row: 5, index: 4 }] });
		expect(plain(core.emailsAddressRows([['Name', 'Email']]))).toEqual({ column: -1, rows: [] });
	});

	test('an address is normalized before it is hashed', () => {
		expect(core.emailsAddressNorm('  100  Example St\tNW ')).toBe('100 example st nw');
	});

	test('digest bytes become lowercase hex', () => {
		expect(core.emailsHex([0, 15, 16, -1, -128, 127])).toBe('000f10ff807f');
	});

	test('an approximate partial match is not a real street address, even typed as one', () => {
		const guessed = inDc('99999 Nowhere Pl NW');
		Object.assign(guessed.results[0], {
			types: ['street_address'],
			partial_match: true,
			geometry: { location_type: 'APPROXIMATE' }
		});
		expect(core.emailsAddressVerdict(guessed)).toBe('none');
		const close = inDc('100 Example St NW');
		Object.assign(close.results[0], {
			types: ['street_address'],
			partial_match: true,
			geometry: { location_type: 'ROOFTOP' }
		});
		expect(core.emailsAddressVerdict(close)).toBe('ok');
	});

	test('the verdict: DC is ok, outside DC and nothing found are flagged, no answer waits', () => {
		expect(core.emailsAddressVerdict(inDc('100 Example St NW'))).toBe('ok');
		expect(core.emailsAddressVerdict(inMaryland)).toBe('outside');
		expect(core.emailsAddressVerdict(nothing)).toBe('none');
		expect(core.emailsAddressVerdict({ status: 'OK', results: [] })).toBe('none');
		expect(core.emailsAddressVerdict({ status: 'OVER_QUERY_LIMIT', results: [] })).toBeNull();
		expect(core.emailsAddressVerdict(null)).toBeNull();
		// The formatted address alone is enough.
		expect(core.emailsAddressVerdict({ status: 'OK', results: [{ formatted_address: '2 Made-up Pl SE, Washington, DC 20003, USA' }] })).toBe('ok');
		// Only the first result counts.
		expect(core.emailsAddressVerdict({ status: 'OK', results: [...inMaryland.results, ...inDc('x').results] })).toBe('outside');
	});

	const P = 'emailsAddress:';

	test('a match only to the city, a street, or a guessed spot is not found (backlog row 18)', () => {
		const dcResult = (types: string[], extra: Record<string, unknown> = {}) => ({
			status: 'OK',
			results: [{ ...inDc('x').results[0], types, ...extra }]
		});
		// The geocoder falls back to the city when the street does not exist.
		expect(core.emailsAddressVerdict(dcResult(['locality', 'political'], { partial_match: true }))).toBe('none');
		// A real street, a house number that does not exist on it.
		expect(core.emailsAddressVerdict(dcResult(['route'], { partial_match: true }))).toBe('none');
		expect(core.emailsAddressVerdict(dcResult(['postal_code']))).toBe('none');
		expect(core.emailsAddressVerdict(dcResult(['neighborhood', 'political']))).toBe('none');
		// A building or a street address is found, even when the spelling was loose.
		expect(core.emailsAddressVerdict(dcResult(['street_address']))).toBe('ok');
		expect(core.emailsAddressVerdict(dcResult(['premise'], { partial_match: true }))).toBe('ok');
		expect(core.emailsAddressVerdict(dcResult(['establishment', 'point_of_interest']))).toBe('ok');
		// Outside DC stays outside, however rough the match.
		expect(core.emailsAddressVerdict({ status: 'OK', results: [{ ...inMaryland.results[0], types: ['locality', 'political'] }] })).toBe('outside');
	});

	test('an ok cached before the street-level rule is checked again; none and outside stay cached', () => {
		expect(core.emailsAddressCacheValue('ok', '2026-12-12')).toBe('ok|2026-12-12|street');
		const out = core.emailsAddressPlan({
			rows: [{ row: 2, key: 'aa' }, { row: 3, key: 'bb' }, { row: 4, key: 'cc' }, { row: 5, key: 'dd' }],
			cache: {
				[`${P}aa`]: 'ok|2026-12-01',
				[`${P}bb`]: 'ok|2026-12-01|street',
				[`${P}cc`]: 'none|2026-12-01',
				[`${P}dd`]: 'outside|2026-12-01'
			},
			cap: 40,
			today: TODAY
		});
		expect(plain(out.geocode)).toEqual(['aa']);
		expect(plain(out.flags.map((f: any) => f.row))).toEqual([4, 5]);
	});


	test('a cached address is not geocoded again, and its verdict is flagged from the cache', () => {
		const out = core.emailsAddressPlan({
			rows: [{ row: 2, key: 'aa' }, { row: 3, key: 'bb' }, { row: 4, key: 'cc' }],
			cache: { [`${P}aa`]: 'ok|2026-12-01|street', [`${P}bb`]: 'outside|2026-12-01', emailsBaselineDone: '2026-12-01' },
			cap: 40,
			today: TODAY
		});
		expect(plain(out)).toEqual({
			geocode: ['cc'],
			waiting: 0,
			flags: [{ row: 3, problem: 'Home address is outside Washington, DC' }],
			updates: {},
			stale: []
		});
	});

	test('the cap is respected: the rest wait, and one address on two rows is geocoded once', () => {
		const rows = [
			{ row: 2, key: 'a' },
			{ row: 3, key: 'a' },
			{ row: 4, key: 'b' },
			{ row: 5, key: 'c' },
			{ row: 6, key: 'd' }
		];
		const out = core.emailsAddressPlan({ rows, cache: {}, cap: 2, today: TODAY });
		expect(plain(out.geocode)).toEqual(['a', 'b']);
		expect(out.waiting).toBe(2);
		expect(plain(out.flags)).toEqual([]);
	});

	test('step two: new verdicts are flagged and cached with the date; no answer waits; gone addresses are stale', () => {
		const out = core.emailsAddressPlan({
			rows: [{ row: 2, key: 'a' }, { row: 3, key: 'b' }, { row: 4, key: 'c' }, { row: 5, key: 'd' }, { row: 6, key: 'a' }],
			cache: { [`${P}gone`]: 'ok|2026-11-01', welcomeBaselineDone: '2026-12-01', 'emailsDone:2026-12-12': 'b.x' },
			cap: 40,
			today: TODAY,
			found: { a: 'none', b: 'outside', c: 'ok', d: null }
		});
		expect(plain(out)).toEqual({
			geocode: [],
			waiting: 1,
			flags: [
				{ row: 2, problem: 'Home address not found as a house address in Washington, DC. A public building or a street with no house number can show up here; if the address is right, leave it.' },
				{ row: 3, problem: 'Home address is outside Washington, DC' },
				{ row: 6, problem: 'Home address not found as a house address in Washington, DC. A public building or a street with no house number can show up here; if the address is right, leave it.' }
			],
			updates: { [`${P}a`]: `none|${TODAY}`, [`${P}b`]: `outside|${TODAY}`, [`${P}c`]: `ok|${TODAY}|street` },
			stale: [`${P}gone`]
		});
	});

	test('the flagged rows carry only a row number and the sentence', () => {
		const rows = core.emailsAddressSheetRows([
			{ row: 7, problem: 'Home address is outside Washington, DC' },
			{ row: 9, problem: 'Home address not found as a house address in Washington, DC. A public building or a street with no house number can show up here; if the address is right, leave it.' }
		]);
		expect(plain(rows)).toEqual([
			['Row', 'Problem'],
			[7, 'Home address is outside Washington, DC'],
			[9, 'Home address not found as a house address in Washington, DC. A public building or a street with no house number can show up here; if the address is right, leave it.']
		]);
		for (const r of rows.slice(1)) {
			expect(r).toHaveLength(2);
			expect(typeof r[0]).toBe('number');
			expect(Object.values(core.EMAILS_ADDRESS_WORDS)).toContain(r[1]);
		}
	});
});

/* Main.js against fake Google services. */
describe('the address check in Main.js', () => {
	const PEOPLE = () => [
		['Name', 'Status', 'Email', 'Web app link', 'Email Status', 'Home address'],
		['Sam Rivera', 'Onboarding call done', 'sam@example.com', '', '', '100 Example St NW'],
		['Alex Kim', 'Onboarding call done', 'alex@example.com', '', '', '1 Made-up Rd, Hyattsville, MD'],
		['Jo Park', 'Onboarding call done', '', '', '', ''],
		['Max Ortiz', 'Onboarding call done', 'max@example.com', '', '', 'Nowhere Lane 999'],
		['Lee Chen', 'Onboarding call done', 'lee@example.com', '', '', '  100 EXAMPLE st   nw ']
	];
	const ANSWERS: Record<string, unknown> = {
		'100 example st nw': inDc('100 Example St NW'),
		'1 made-up rd, hyattsville, md': inMaryland,
		'nowhere lane 999': nothing
	};
	const SECRETS = ['Example St', 'example st', 'Made-up Rd', 'made-up rd', 'Hyattsville', 'Nowhere', 'nowhere', 'Sam', 'Alex', 'example.com'];

	type Write = { tab: string; what: string; row: number; col: number; value?: unknown };

	function fakes(o: { switchOn?: boolean; people?: unknown[][]; addressTab?: unknown[][]; props?: Record<string, string>; geocodeThrows?: boolean; emailsThrow?: boolean; cap?: number; baselineDone?: boolean }) {
		const tabs: Record<string, { values: unknown[][]; hidden?: boolean }> = {
			'Email templates': { values: [['send as', '', 'organizer@example.com']] },
			Shifts: { values: [['Date', 'Start', 'End', 'Time', 'Location', 'Spots', 'Volunteer', 'Status']] },
			People: { values: o.people ?? PEOPLE() }
		};
		if (o.addressTab) tabs['Address check'] = { values: o.addressTab, hidden: true };
		const writes: Write[] = [];
		const logs: string[] = [];
		const geocoded: string[] = [];
		const geocoderSetup: unknown[] = [];
		const flushes: string[] = [];
		const props: Record<string, string> =
			o.baselineDone === false ? { ...(o.props ?? {}) } : { emailsBaselineDone: '2026-12-09', ...(o.props ?? {}) };
		if (o.switchOn !== false) props.addressCheckOn = 'yes';
		const sheet = (name: string): any => {
			const t = tabs[name];
			return {
				getName: () => name,
				getLastRow: () => t.values.length,
				hideSheet: () => {
					writes.push({ tab: name, what: 'hide', row: 0, col: 0 });
					t.hidden = true;
				},
				getDataRange: () => ({
					getValues: () => {
						if (o.emailsThrow && name === 'Email templates') throw new TypeError('made-up failure');
						return t.values.map((r) => [...r]);
					},
					getDisplayValues: () => t.values.map((r) => r.map((c) => String(c ?? '')))
				}),
				getRange: (row: number, col: number, rows = 1, cols = 1) => ({
					getValue: () => t.values[row - 1]?.[col - 1] ?? '',
					getFormula: () => '',
					getNote: () => '',
					setValue: (value: unknown) => writes.push({ tab: name, what: 'setValue', row, col, value }),
					setNote: (value: unknown) => writes.push({ tab: name, what: 'setNote', row, col, value }),
					setValues: (value: unknown[][]) => {
						writes.push({ tab: name, what: 'setValues', row, col, value });
						value.forEach((r, i) => {
							t.values[row - 1 + i] = [...r];
						});
					},
					clearContent: () => {
						writes.push({ tab: name, what: 'clearContent', row, col });
						for (let i = 0; i < rows; i++) if (t.values[row - 1 + i]) t.values[row - 1 + i] = Array(cols).fill('');
						while (t.values.length && t.values[t.values.length - 1].every((c) => c === '')) t.values.pop();
					}
				})
			};
		};
		const ss = {
			getSheetByName: (n: string) => (tabs[n] ? sheet(n) : null),
			insertSheet: (n: string) => {
				writes.push({ tab: n, what: 'insertSheet', row: 0, col: 0 });
				tabs[n] = { values: [] };
				return sheet(n);
			},
			getSpreadsheetTimeZone: () => 'America/New_York',
			getName: () => 'Made-up workbook'
		};
		const geocoder: any = {
			setBounds: (...a: number[]) => (geocoderSetup.push(['bounds', ...a]), geocoder),
			setRegion: (r: string) => (geocoderSetup.push(['region', r]), geocoder),
			geocode: (address: string) => {
				if (o.geocodeThrows) throw new RangeError(`quota for ${address}`);
				geocoded.push(address);
				return ANSWERS[address] ?? nothing;
			}
		};
		const globals = {
			console: { log: (s: string) => logs.push(s) },
			LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
			SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush: () => flushes.push('flush') },
			Session: { getEffectiveUser: () => ({ getEmail: () => 'organizer@example.com' }), getScriptTimeZone: () => 'America/New_York' },
			Utilities: {
				formatDate: () => `${TODAY} 09:00`,
				DigestAlgorithm: { SHA_256: 'SHA_256' },
				Charset: { UTF_8: 'UTF_8' },
				computeDigest: (_alg: string, text: string) => [...createHash('sha256').update(text, 'utf8').digest()].map((b) => (b > 127 ? b - 256 : b))
			},
			MailApp: { getRemainingDailyQuota: () => 100, sendEmail: () => {} },
			GmailApp: { sendEmail: () => {}, createDraft: () => {} },
			Maps: { newGeocoder: () => geocoder },
			PropertiesService: {
				getScriptProperties: () => ({
					getProperty: (k: string) => props[k] ?? null,
					setProperty: (k: string, v: string) => {
						props[k] = v;
					},
					setProperties: (map: Record<string, string>) => {
						Object.assign(props, map);
					},
					getProperties: () => ({ ...props }),
					getKeys: () => Object.keys(props),
					deleteProperty: (k: string) => delete props[k]
				})
			}
		};
		const ctx = load(globals, true);
		if (o.cap !== undefined) ctx.EMAILS_ADDRESS_CAP = o.cap;
		return { ctx, tabs, writes, logs, geocoded, geocoderSetup, props, flushes };
	}

	const hash = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

	test('switched on, it geocodes each address once, held to DC, flags by row on a new hidden tab, and caches by hash', () => {
		const f = fakes({});
		f.ctx.runEmails();
		expect(f.geocoderSetup).toEqual([
			['bounds', 38.79, -77.12, 39, -76.9],
			['region', 'us']
		]);
		expect(f.geocoded).toEqual(['100 example st nw', '1 made-up rd, hyattsville, md', 'nowhere lane 999']);
		expect(f.tabs['Address check']).toEqual({
			hidden: true,
			values: [
				['Row', 'Problem'],
				[3, 'Home address is outside Washington, DC'],
				[5, 'Home address not found as a house address in Washington, DC. A public building or a street with no house number can show up here; if the address is right, leave it.']
			]
		});
		expect(f.props[`emailsAddress:${hash('100 example st nw')}`]).toBe(`ok|${TODAY}|street`);
		expect(f.props[`emailsAddress:${hash('1 made-up rd, hyattsville, md')}`]).toBe(`outside|${TODAY}`);
		expect(f.props[`emailsAddress:${hash('nowhere lane 999')}`]).toBe(`none|${TODAY}`);
		// A second run uses the cache and geocodes nothing.
		f.geocoded.length = 0;
		f.ctx.runEmails();
		expect(f.geocoded).toEqual([]);
		expect(f.tabs['Address check'].values).toHaveLength(3);
	});

	test('nothing in the address check writes to People', () => {
		const f = fakes({});
		f.ctx.runEmails();
		expect(f.writes.filter((w) => w.tab === 'People')).toEqual([]);
		expect(new Set(f.writes.map((w) => w.tab))).toEqual(new Set(['Address check']));
		// And in the code: the address check's functions name People only to read it.
		const start = MAIN.indexOf('function emailsAddressRun_');
		const end = MAIN.indexOf('/** The kind of an error');
		const code = MAIN.slice(start, end);
		expect(code).not.toMatch(/peopleSheet\.(getRange|insert|delete|clear|set)/);
		expect(code.match(/\.(setValue|setValues|setNote|clearContent|insertSheet|hideSheet)\(/g)).toEqual(['.insertSheet(', '.hideSheet(', '.clearContent(', '.setValues(']);
		expect(code).toContain('ss.getSheetByName(EMAILS_ADDRESS_TAB)');
	});

	test('it logs counts only, never an address or a name', () => {
		const f = fakes({});
		f.ctx.runEmails();
		const log = f.logs.join('\n');
		expect(log).toContain('address check, 4 addresses, 3 looked up, 2 flagged, 0 waiting');
		for (const s of SECRETS) expect(log).not.toContain(s);
	});

	test('switched off (no addressCheckOn yes), it does nothing at all', () => {
		const f = fakes({ switchOn: false, props: { addressCheckOn: 'no' } });
		f.ctx.runEmails();
		expect([f.geocoded, f.writes, f.geocoderSetup]).toEqual([[], [], []]);
		expect(f.tabs['Address check']).toBeUndefined();
	});

	test('the cap holds: the rest wait and are not flagged until checked', () => {
		const f = fakes({ cap: 1 });
		f.ctx.runEmails();
		expect(f.geocoded).toEqual(['100 example st nw']);
		expect(f.tabs['Address check'].values).toEqual([['Row', 'Problem']]);
		expect(f.logs.join('\n')).toContain('2 waiting');
		f.ctx.runEmails();
		expect(f.geocoded).toEqual(['100 example st nw', '1 made-up rd, hyattsville, md']);
		expect(f.tabs['Address check'].values).toEqual([['Row', 'Problem'], [3, 'Home address is outside Washington, DC']]);
	});

	test('an old list is cleared, and cache keys for addresses gone from People are dropped', () => {
		const gone = `emailsAddress:${hash('9 gone st')}`;
		const f = fakes({
			addressTab: [['Row', 'Problem'], [8, 'old'], [9, 'old'], [10, 'old'], [11, 'old']],
			props: { [gone]: 'none|2026-12-01', 'emailsDone:2026-12-12': 'b.x' }
		});
		f.ctx.runEmails();
		expect(f.tabs['Address check'].values).toEqual([
			['Row', 'Problem'],
			[3, 'Home address is outside Washington, DC'],
			[5, 'Home address not found as a house address in Washington, DC. A public building or a street with no house number can show up here; if the address is right, leave it.']
		]);
		expect(f.props[gone]).toBeUndefined();
		expect(f.props['emailsDone:2026-12-12']).toBe('b.x');
	});

	test('a geocoder failure is caught, logged by its kind only, and caches nothing', () => {
		const f = fakes({ geocodeThrows: true });
		expect(() => f.ctx.runEmails()).not.toThrow();
		const log = f.logs.join('\n');
		expect(log).toContain('the geocoder failed: RangeError');
		for (const s of SECRETS) expect(log).not.toContain(s);
		expect(Object.keys(f.props).filter((k) => k.startsWith('emailsAddress:'))).toEqual([]);
	});

	test('a failed email run does not stop the address check, and an address check failure does not fail the run', () => {
		const f = fakes({ emailsThrow: true });
		f.ctx.runEmails();
		expect(f.logs.join('\n')).toContain('The run stopped on an error: TypeError');
		expect(f.tabs['Address check'].values).toHaveLength(3);
		const g = fakes({ people: [['Name', 'Home address'], ['Sam Rivera', '100 Example St NW']] });
		delete g.ctx.Maps;
		expect(() => g.ctx.runEmails()).not.toThrow();
		expect(g.logs.join('\n')).toContain('the address check stopped: ReferenceError');
	});

	test('People with no Home address column: skipped, said in the log', () => {
		const f = fakes({ people: [['Name', 'Email'], ['Sam Rivera', 'sam@example.com']] });
		f.ctx.runEmails();
		expect(f.logs.join('\n')).toContain('People has no Home address column');
		expect(f.writes).toEqual([]);
	});

	test('emailsAddressWrite_ flushes after rewriting the Address check tab', () => {
		const f = fakes({});
		f.ctx.runEmails();
		expect(f.flushes).toEqual(['flush']);
	});

	// Any write changes the workbook's modified time, and the app then reads the whole workbook again.
	test('a run that finds the same flags writes nothing; a changed flag is written', () => {
		const f = fakes({});
		f.ctx.runEmails();
		const list = f.tabs['Address check'].values.map((r) => [...r]);
		f.writes.length = 0;
		f.flushes.length = 0;
		f.ctx.runEmails();
		expect(f.writes).toEqual([]);
		expect(f.flushes).toEqual([]);
		expect(f.tabs['Address check'].values).toEqual(list);
		// Alex's address is corrected: one flag fewer.
		f.tabs.People.values[2][5] = '100 Example St NW';
		f.ctx.runEmails();
		expect(f.tabs['Address check'].values).toEqual([list[0], list[2]]);
		// The same number of flags on another row is a change too.
		f.tabs.People.values[4][5] = '';
		f.tabs.People.values[3][5] = 'Nowhere Lane 999';
		f.ctx.runEmails();
		expect(f.tabs['Address check'].values).toEqual([list[0], [4, list[2][1]]]);
	});

	test('onEditEmails does not invoke Maps.newGeocoder even when addressCheckOn is yes', () => {
		const f = fakes({});
		f.ctx.onEditEmails({ range: { getSheet: () => ({ getName: () => 'Shifts' }) } });
		f.ctx.onEditEmails({ range: { getSheet: () => ({ getName: () => 'Sheet log' }) } });
		expect(f.geocoded).toEqual([]);
		expect(f.geocoderSetup).toEqual([]);
		expect(f.tabs['Address check']).toBeUndefined();
	});
});
