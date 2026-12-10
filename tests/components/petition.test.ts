import { controls, elements } from '../helpers/html';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Gauge from '../../src/lib/components/petition/Gauge.svelte';
import WeekBars from '../../src/lib/components/petition/WeekBars.svelte';
import PlaceBars from '../../src/lib/components/petition/PlaceBars.svelte';
import PaceChart from '../../src/lib/components/petition/PaceChart.svelte';
import FactBar from '../../src/lib/components/petition/FactBar.svelte';
import ProgressPage from '../../src/routes/(app)/petition/+page.svelte';
import SheetsPage from '../../src/routes/(app)/petition/sheets/+page.svelte';

/** Attributes of every `<tag class="...cls...">` in the markup. */
const shapes = (body: string, tag: string, cls: string) =>
	[...body.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, 'g'))]
		.map((m) => m[1])
		.filter((a) => new RegExp(`class="[^"]*\\b${cls}\\b`).test(a))
		.map((a) => Object.fromEntries([...a.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v])));
const nums = (o: Record<string, string>, ...keys: string[]) => keys.map((k) => Number(o[k]));
/** What a person reads or hears: the text, plus every aria-label and title. */
const words = (body: string) =>
	[
		body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]*>/g, ' '),
		...[...body.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1])
	].join(' ');
/** The text run together, as a reader takes it in: tags gone, spaces collapsed. */
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ');
const NO_NAN = /NaN|Infinity/;

// The approved mockup's figures (days run Thursday, December 3 to Wednesday, December 9).
const next7 = [
	{ date: '2026-12-03', booked: 258, ifFill: 188, open: 8, people: 11 },
	{ date: '2026-12-04', booked: 141, ifFill: 188, open: 8, people: 6 },
	{ date: '2026-12-05', booked: 376, ifFill: 352, open: 15, people: 16 },
	{ date: '2026-12-06', booked: 188, ifFill: 306, open: 13, people: 8 },
	{ date: '2026-12-07', booked: 0, ifFill: 71, open: 3, people: 0 },
	{ date: '2026-12-08', booked: 24, ifFill: 70, open: 3, people: 1 },
	{ date: '2026-12-09', booked: 23, ifFill: 94, open: 4, people: 1 }
];
const places = [
	['Specimen Square', 31.8, 6],
	['Example Block Party (past)', 29.4, 5],
	['Sample Farmers Market', 26, 20],
	['Test Grocery', 24.8, 4],
	['Mock Community Center', 24.3, 10],
	['Example Metro Station North Entrance by the Bike Racks and the Coffee Cart', 22.9, 9],
	['Fixture Park', 22.3, 21],
	['Placeholder Pool', 20, 2],
	['Rehearsal Hall', 16, 11],
	['Example Market', 12, 1],
	['Example Street Fair', 8, 1]
].map(([name, average, shifts]) => ({ name: name as string, average: average as number, shifts: shifts as number }));

const pageData = (over: Record<string, unknown> = {}) => ({
	today: '2026-12-03',
	goal: { signatures: 5000, byDate: '2027-02-01' },
	numbers: { inHand: 1071, validated: 1071, turnedIn: 1392, checked: 1392, estimate: 2086, collected: 1500 },
	source: 'handoffs',
	home: null,
	headline: 1071,
	gauge: { validated: 1071, turnedIn: 0, withVolunteers: 2086 },
	overdueDays: 10,
	pace: { held: 82, needed: 66, daysLeft: 60, reachDate: '2027-01-20', perWeek: 460, onPaceToday: 1591 },
	history: [
		{ date: '2026-11-08', inHand: 140 },
		{ date: '2026-11-15', inHand: 330 },
		{ date: '2026-11-22', inHand: 640 },
		{ date: '2026-12-03', inHand: 1071 }
	],
	next7,
	perShift: 23.5,
	byPlace: places,
	validRate: 1071 / 1392,
	estimateValid: 1600,
	heldOver10: 5,
	sheetsOut: 62,
	holders: 14,
	needCount: 2,
	organizer: true,
	moved: true,
	on: true,
	...over
});
const page = (over: Record<string, unknown> = {}) => render(ProgressPage as never, { props: { data: pageData(over), form: null } as never }).body;

describe('Gauge', () => {
	const gauge = (p: Partial<Record<'goal' | 'validated' | 'turnedIn' | 'withVolunteers', number>> & { onPaceToday?: number | null }) =>
		render(Gauge, { props: { goal: 5000, validated: 1071, turnedIn: 0, withVolunteers: 2086, onPaceToday: 1591, ...p } }).body;

	/** The bar's parts (each a shape with its count as a title), and the outline they fill. */
	const bar = (body: string) => {
		const rects = elements(body, 'rect');
		const parts = rects.filter((r) => r.text !== '').map((r) => ({ title: r.text, x: Number(r.attrs.x), w: Number(r.attrs.width) }));
		const outline = Number(rects.find((r) => r.text === '' && r.attrs.rx)!.attrs.width);
		return { parts, outline };
	};

	it("its four parts fill the goal's width, each as wide as its share of the goal", () => {
		const { parts, outline } = bar(gauge({}));
		expect(parts.map((p) => p.title)).toEqual(['Validated: 1,071', 'Turned in, not yet checked: 0', 'Still with volunteers, their estimate: about 2,086', 'Still to collect: 1,843']);
		expect(parts.reduce((n, p) => n + p.w, 0)).toBeCloseTo(outline, 5);
		// Validated 1,071, turned in 0, with volunteers 2,086, to collect 1,843, of 5,000.
		[1071, 0, 2086, 1843].forEach((n, i) => expect(parts[i].w / outline).toBeCloseTo(n / 5000, 3));
		// Each part starts where the one before it ends.
		for (let i = 1; i < parts.length; i++) expect(parts[i].x).toBeCloseTo(parts[i - 1].x + parts[i - 1].w, 5);
	});

	it('still fills the width, and no more, when the counts run past the goal', () => {
		const { parts, outline } = bar(gauge({ validated: 4000, turnedIn: 900, withVolunteers: 3000 }));
		expect(parts.reduce((n, p) => n + p.w, 0)).toBeCloseTo(outline, 5);
		expect(parts.every((p) => p.w >= 0)).toBe(true);
		// Validated and turned in take their share; with volunteers gets what is left; nothing is left to collect.
		expect(parts[0].w / outline).toBeCloseTo(0.8, 3);
		expect(parts[3].w).toBe(0);
	});

	it('names the four counts and the on-pace notch', () => {
		const label = gauge({}).match(/<svg class="gauge[^"]*" role="img"[^>]*aria-label="([^"]*)"/)?.[1] ?? '';
		for (const part of ['1,071 validated', '0 turned in and not yet checked', 'about 2,086 still with volunteers', '1,843 still to collect', 'On pace today'])
			expect(label).toContain(part);
	});

	it('draws no notch and no NaN with no pace and a goal of 0', () => {
		const body = gauge({ goal: 0, onPaceToday: null });
		expect(body).not.toMatch(NO_NAN);
		expect(body).not.toContain('On pace today');
	});
});

describe('WeekBars', () => {
	it('sits each pale part right on its booked part, at the same width', () => {
		const body = render(WeekBars, { props: { days: next7, needed: 66 } }).body;
		const solid = shapes(body, 'rect', 'booked').filter((s) => s.x !== '1');
		const pale = shapes(body, 'rect', 'fill').filter((s) => s.x !== '1');
		// Monday has no one booked, so it has a pale part and no booked part.
		expect(solid).toHaveLength(6);
		expect(pale).toHaveLength(7);
		// Every bar stands on one baseline: the foot of the booked parts.
		const base = Math.max(...solid.map((r) => Number(r.y) + Number(r.height)));
		for (const r of solid) expect(Number(r.y) + Number(r.height)).toBeCloseTo(base, 5);
		const width = Number(pale[0].width);
		for (const p of pale) {
			const [x, y, w, h] = nums(p, 'x', 'y', 'width', 'height');
			const s = solid.find((r) => r.x === p.x);
			expect(y + h).toBeCloseTo(s ? Number(s.y) : base, 5);
			if (s) expect(Number(s.width)).toBe(w);
			expect(w).toBe(width);
			expect(x).toBeGreaterThan(0);
		}
		// Taller where more is booked: Thursday's 258 stands over Monday's 0.
		const tall = (i: number) => base - Math.min(...[...solid, ...pale].filter((r) => r.x === pale[i].x).map((r) => Number(r.y)));
		expect(tall(0)).toBeGreaterThan(tall(4));
	});

	it('draws the needed line and puts the numbers in its label', () => {
		const body = render(WeekBars, { props: { days: next7, needed: 66 } }).body;
		expect(shapes(body, 'line', 'needed')).toHaveLength(1);
		expect(body).toMatch(/aria-label="[^"]*66 a day needed[^"]*Thursday 258[^"]*Monday 0/);
	});

	it('draws no line and no NaN when nothing is booked and there is no goal', () => {
		const empty = next7.map((d) => ({ ...d, booked: 0, ifFill: 0, open: 0, people: 0 }));
		const body = render(WeekBars, { props: { days: empty, needed: null } }).body;
		expect(body).not.toMatch(NO_NAN);
		expect(shapes(body, 'line', 'needed')).toHaveLength(0);
	});
});

describe('PlaceBars', () => {
	it('draws the top 6 of 11 places and offers all 11 as a table', () => {
		const body = render(PlaceBars, { props: { places, top: 6 } }).body;
		expect(shapes(body, 'span', 'bar-fill')).toHaveLength(6);
		expect(body).toContain('See all 11 places as a table');
		expect(body.match(/<tr><td>/g)).toHaveLength(11);
		expect(body).not.toContain('<svg');
	});

	it('draws no NaN when every place averages 0', () => {
		const body = render(PlaceBars, { props: { places: places.map((p) => ({ ...p, average: 0 })), top: 6 } }).body;
		expect(body).not.toMatch(NO_NAN);
	});
});

describe('PaceChart', () => {
	it('carries its numbers in its label and labels both ends', () => {
		const body = render(PaceChart, { props: { history: pageData().history, goal: 5000, byDate: '2027-02-01', held: 82, needed: 66 } }).body;
		expect(body).toMatch(/aria-label="Signatures in hand over time\. 1,071 today\. The pace you need, 66 a day, reaches 5,000 on February 1\. The pace you have, 82 a day, reaches 5,000 on January 20 and 5,991 by February 1\."/);
		expect(body).toContain('at this pace');
		expect(body).toContain('the goal');
		expect(body).not.toMatch(NO_NAN);
	});

	it('draws one point of history without NaN', () => {
		const body = render(PaceChart, { props: { history: [{ date: '2026-12-03', inHand: 0 }], goal: 5000, byDate: null, held: 0, needed: null } }).body;
		expect(body).not.toMatch(NO_NAN);
	});
});

describe('FactBar', () => {
	it('sets each fact as a term and its value, the number in bold', () => {
		const body = render(FactBar, { props: { facts: [{ label: 'Sheets out', value: '62 with 14 people' }] } }).body;
		expect(elements(body, 'dt').map((e) => e.text)).toEqual(['Sheets out']);
		const [dd] = elements(body, 'dd');
		expect(dd.text).toBe('62 with 14 people');
		expect(elements(dd.html, 'strong').map((e) => e.text)).toEqual(['62']);
	});
});

describe('the progress page', () => {
	it('reads in the mockup order, every svg chart an image with its numbers', () => {
		const body = page();
		const order = ['Signatures so far', 'Signatures in hand', 'Toward 5,000', 'Your pace so far', "Where a volunteer's two hours count most", 'How many count', 'What the next 7 days should bring', 'Other numbers'];
		const t = text(body);
		const at = order.map((h) => t.indexOf(h));
		expect(at.every((i) => i >= 0)).toBe(true);
		expect([...at].sort((a, b) => a - b)).toEqual(at);
		for (const svg of body.match(/<svg class="(gauge|chart)[^>]*>/g) ?? []) {
			expect(svg).toContain('role="img"');
			expect(svg).toMatch(/aria-label="[^"]*\d/);
		}
		expect((body.match(/<svg class="(gauge|chart)/g) ?? []).length).toBe(3);
	});

	it('says where you stand in the mockup words', () => {
		const t = text(page());
		expect(t).toContain('At the pace of the last 14 days you reach 5,000 on January 20. That is 12 days before February 1.');
		expect(t).toContain('You need 66 a day. The last 14 days brought 82 a day.');
		expect(t).toContain('To stay on pace from here: 66 a day, about 460 a week.');
		expect(t).toContain('991 over on February 1 if nothing changes.');
		expect(t).toContain('77 in 100');
		expect(t).toContain('1,392 checked, 1,071 valid. At that rate, the 2,086 still with volunteers should give about 1,600.');
		expect(t).toContain('Due Monday, February 1 · 60 days left');
		expect(t).toContain('Sheets out62 with 14 people');
	});

	it('never says behind, late or short', () => {
		for (const over of [{}, { pace: { held: 20, needed: 66, daysLeft: 60, reachDate: '2027-06-01', perWeek: 460, onPaceToday: 1591 } }])
			expect(words(page(over))).not.toMatch(/behind|late|short/i);
	});

	it('the sentence and the bars count the same days', () => {
		const body = page();
		const total = next7.reduce((n, d) => n + d.booked, 0);
		expect(text(body)).toContain(`In the next 7 days, booked shifts should bring about ${total.toLocaleString('en-US')}.`);
		const cells = [...(body.match(/<th scope="row"[^>]*>Booked<\/th>([\s\S]*?)<\/tr>/)?.[1] ?? '').matchAll(/<td[^>]*>([\d,]+)<\/td>/g)].map((m) => Number(m[1].replace(',', '')));
		expect(cells.reduce((n, c) => n + c, 0)).toBe(total);
	});

	it('has one primary: fill the first day under the line, on that day', () => {
		const body = page();
		const primaries = [...body.matchAll(/<a class="key key-primary" href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)];
		expect(primaries).toHaveLength(1);
		expect(primaries[0][1]).toBe('/schedule?zoom=1&amp;day=2026-12-07');
		expect(primaries[0][2].replace(/<[^>]*>/g, '').trim()).toBe('Fill Monday');
	});

	it('offers no fill when no day is under the line, and none in the mirror', () => {
		expect(page({ next7: next7.map((d) => ({ ...d, booked: 100 })) })).not.toContain('key-primary');
		expect(page({ moved: false })).not.toContain('key-primary');
	});

	it('with no goal: asks for one, and draws no goal chart and no NaN', () => {
		for (const goal of [null]) {
			const body = page({ goal, pace: { held: 0, needed: null, daysLeft: null, reachDate: null, perWeek: null, onPaceToday: null }, byPlace: places.map((p) => ({ ...p, average: 0 })) });
			expect(text(body)).toContain('Set a goal in Settings to see your pace.');
			expect(text(page({ goal, organizer: false }))).toContain('No goal has been set yet.');
			expect(text(page({ goal, organizer: false }))).not.toContain('Set a goal in Settings');
			expect(body).not.toContain('class="gauge');
			expect(body).not.toContain('Signatures in hand over time');
			expect(body).not.toContain('key-primary');
			expect(body).not.toMatch(NO_NAN);
		}
	});

	it('the tab rail: this one current, with the count that needs you, the stages and the open spots board', () => {
		const body = page();
		const nav = elements(body, 'nav').find((n) => n.attrs['aria-label'] === 'Petition pages');
		const tabs = controls(nav!.html);
		expect(tabs.filter((t) => t.attrs['aria-current'] === 'page').map((t) => t.text)).toEqual(['Signatures so far']);
		expect(tabs.map((t) => t.text)).toContain('Who has sheets 2 need you');
		const hrefs = tabs.map((t) => t.attrs.href);
		expect(hrefs).toContain('/petition/stages');
		expect(hrefs).toContain('/schedule/open');
	});
});

describe('the sheets page', () => {
	const holder = (over: Record<string, unknown>) => ({
		key: 'email:made-up@example.org', name: 'Devon Wright', short: 'Devon W.', address: null, area: 'Northwest', zip: '20010',
		sheetsOut: 8, since: '2026-11-17', daysHeld: 16, estimate: 90, estimateAsOf: '2026-11-30',
		delivered: { by: 'Dennis', date: '2026-11-17' }, back: { sheets: 2, signatures: 31 }, pickup: null, nextPickup: null, ...over
	});
	const sheetsData = (over: Record<string, unknown> = {}) => ({
		today: '2026-12-03', byDate: '2027-02-01', daysLeft: 60, show: 'all', find: '', more: false,
		counts: { all: 2, held: 1, asked: 0, week: 1 }, sheetsOut: 11, needs: [],
		holders: [holder({}), holder({ key: 'email:other@example.org', name: 'Grace Kim', sheetsOut: 3, daysHeld: 3, pickup: { id: 'run1', date: '2026-12-05', runner: 'Sam O.' } })],
		waiting: [], runs: [], arrange: [], arrangeHeading: 'Sheets to distribute (next 7 days)', synced: false, names: {}, moved: true, overdueDays: 10, stillOut: { shifts: 0, signatures: 0, late: 0 }, collect: [], dropoffs: [], blanks: [], ...over
	});
	const sheets = (over: Record<string, unknown> = {}) => render(SheetsPage as never, { props: { data: sheetsData(over), form: null } as never }).body;

	it('draws one mark per sheet out and each row its next step', () => {
		const body = sheets();
		expect(body).toMatch(/aria-label="8 sheets still out"/);
		expect(body).toContain('Northwest · 20010 · Dennis delivered Nov 17');
		expect(body).toContain('Back so far: 2 sheets, 31 signatures');
		expect(body).toContain('Sam O. picks up Sat, Dec 5');
		expect(body).toMatch(/class="key key-row" href="\/petition\/plan\?kind=pickup[^"]*" data-job="">(<!---->)?Plan a pickup/);
		expect(body).toMatch(/class="key key-row" href="#run-run1">(<!---->)?Mark picked up/);
		expect(text(body)).toContain('2 people hold 11 sheets.');
		expect(body.match(/class="key key-primary"/g)).toHaveLength(1);
	});

	it('each row keeps its next step and adds a More menu', () => {
		const body = sheets();
		// One list item per holder, each with a More menu.
		const rows = elements(body, 'li').filter((li) => elements(li.html, 'summary').some((s) => s.text === 'More'));
		expect(rows.map((r) => r.text.split(' ').slice(0, 2).join(' '))).toEqual(['Devon Wright', 'Grace Kim']);
		const [devon, grace] = rows.map((r) => {
			const [menu] = elements(r.html, 'details');
			const at = r.html.indexOf(menu.html);
			// The keys before the menu, past the person's own name.
			const before = controls(r.html.slice(0, at)).map((c) => c.text).filter((t) => !r.text.startsWith(t));
			return { before, menu: controls(menu.html) };
		});
		// The next step stays first, before the menu.
		expect(devon.before[0]).toBe('Plan a pickup from Devon Wright');
		expect(grace.before[0]).toMatch(/^Mark picked up\b/);
		const p = 'email:made-up@example.org';
		const menuLinks = devon.menu.map((c) => [c.text, c.attrs.href, 'data-job' in c.attrs]);
		expect(menuLinks.slice(0, 3)).toEqual([
			['Picked up sheets from Devon Wright', `/petition/handoff?person=${encodeURIComponent(p)}&kind=picked-up&from=%2Fpetition%2Fsheets`, true],
			['Gave more sheets to Devon Wright', `/petition/handoff?person=${encodeURIComponent(p)}&kind=dropped-off&from=%2Fpetition%2Fsheets`, true],
			['Passed sheets to someone from Devon Wright', `/petition/handoff?person=${encodeURIComponent(p)}&kind=passed-on&from=%2Fpetition%2Fsheets`, true]
		]);
		// Plan a pickup is not repeated when it is already the first button; it is offered when something else is.
		expect(devon.menu.map((c) => c.text).join(' ')).not.toContain('Plan a pickup');
		expect(grace.menu.map((c) => c.text).join(' ')).toContain('Plan a pickup');
		expect(text(body)).toContain('The first button is the suggested next step. More holds every other handoff and opens the handoff form filled in for that person.');
		expect(body.match(/class="key key-primary"/g)).toHaveLength(1);
	});

	it('in the mirror: no primary, no row buttons, no menu; each row says where to record', () => {
		const body = sheets({ moved: false });
		expect(body).not.toContain('key-primary');
		expect(body).not.toContain('key-row');
		expect(body).not.toContain('class="menu"');
		expect(body).toContain('Sheet log tab in the workbook');
		expect(text(body).match(/Record handoffs in the workbook/g)).toHaveLength(2);
		expect(text(body)).not.toContain('The first button is the suggested next step');
	});

	it('never says behind, late or short', () => {
		const runs = [{ id: 'run1', kind: 'pickup', date: '2026-12-01', runner: 'Sam O.', personKey: 'email:other@example.org', sheets: 3, due: true }];
		expect(words(sheets({ runs }))).not.toMatch(/behind|late|short/i);
	});
});

describe('keyboard scrolling', () => {
	const bodies = {
		gauge: render(Gauge, { props: { goal: 5000, validated: 1071, turnedIn: 0, withVolunteers: 2086, onPaceToday: 1591 } }).body,
		pace: render(PaceChart, { props: { history: pageData().history, goal: 5000, byDate: '2027-02-01', held: 82, needed: 66 } }).body,
		week: render(WeekBars, { props: { days: next7, needed: 66 } }).body
	};
	/** Every wrapper that can scroll sideways, with its attributes. */
	const wrappers = (body: string) =>
		[...body.matchAll(/<div\b([^>]*)>/g)]
			.map((m) => m[1])
			.filter((a) => /class="(frame-scroll|scroll)( [^"]*)?"/.test(a))
			.map((a) => Object.fromEntries([...a.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v])));

	it.each(Object.entries(bodies))('%s can be scrolled with the keyboard and is named', (_name, body) => {
		const found = wrappers(body);
		expect(found.length).toBeGreaterThan(0);
		for (const w of found) {
			expect(w.tabindex).toBe('0');
			expect(w.role).toBe('region');
			expect(w['aria-label']?.length).toBeGreaterThan(5);
		}
	});

	it("gives the week's chart and its table different names", () => {
		const names = wrappers(bodies.week).map((w) => w['aria-label']);
		expect(names).toHaveLength(2);
		expect(new Set(names).size).toBe(2);
	});
});

describe("the progress page with the Home tab's count", () => {
	const home = {
		total: 1233,
		stages: { withCirculator: 239, inFieldHands: 865, validated: 129 },
		bySource: [{ name: 'Shifts', n: 802 }, { name: 'Online', n: 129 }, { name: 'Estimates', n: 282 }, { name: 'Others', n: 20 }],
		weeks: [
			{ monday: '2026-11-16', fromShifts: 414, fromTyped: 0, total: 414 },
			{ monday: '2026-11-23', fromShifts: 271, fromTyped: 0, total: 271 },
			{ monday: '2026-11-30', fromShifts: 117, fromTyped: 0, total: 117 }
		],
		thisWeek: 117,
		weeklyGoal: 500,
		neededThisWeek: 800,
		stillNeeded: 3767,
		perDay: 115,
		from: 'workbook',
		typed: 8
	};
	it('leads with the total so far, then this week against the weekly goal, by source, with a weekly chart', () => {
		const raw = page({ source: 'home', home, headline: 1233, gauge: { validated: 129, turnedIn: 865, withVolunteers: 239 } });
		const body = text(raw);
		expect(body).toContain('Signatures so far 1,233 of 5,000');
		expect(body).toMatch(/This week\s*117\s*of 500 this week/);
		expect(body).toContain('Each week from here needs about 800');
		expect(body).toMatch(/Shifts 802\s*Online 129\s*Estimates 282\s*Others 20/);
		expect(raw).toContain('Signatures by week, against the weekly goal of 500');
		expect(body).not.toMatch(/\bbehind\b|\blate\b|\bshort\b|NaN/);
	});
});
