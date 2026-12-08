import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import MonthGrid from '../../src/lib/components/MonthGrid.svelte';
import { monthWeeks, type MonthRow } from '../../src/lib/schedule/month';
import type { ShiftView } from '../../src/lib/server/app/schedule';

// Made-up days: the four weeks from Monday, November 30, 2026; today is Thursday, December 3.
const FROM = '2026-11-30';
const TODAY = '2026-12-03';
const LONG = 'Example Metro Station North Entrance by the Bike Racks and Coffee Cart';

function shift(date: string, name: string, over: Partial<ShiftView> = {}): ShiftView {
	return {
		key: `${name}:${date}`,
		date,
		start: '10:00',
		end: '12:00',
		spots: 2,
		where: { kind: 'place', key: `place:${name.toLowerCase()}`, name, address: null, private: false, offered: true },
		people: [],
		gone: [],
		open: 2,
		...over
	};
}

const booked = (n: number, state: 'booked' | 'pencilled' | 'confirmed' = 'booked') =>
	Array.from({ length: n }, (_, i) => ({
		bookingKey: `b${i}`,
		personKey: `p${i}`,
		name: `Person ${i}`,
		short: `Person ${i}`,
		state,
		cancelReason: null,
		plusOne: false,
		askedAt: null,
		attendance: null,
		afterDone: false,
		signatures: null,
		shiftDate: '',
		isNew: false,
		source: 'workbook',
		sheet: null
	}));

const shifts: ShiftView[] = [
	// Friday, December 4: eleven places, every spot filled.
	...Array.from({ length: 11 }, (_, i) =>
		shift('2026-12-04', `Sample Place ${String(i + 1).padStart(2, '0')}`, { spots: 1, open: 0, people: booked(1) })
	),
	// Saturday, December 5: one long name, 1 booked, 1 pencilled in, 3 open.
	shift('2026-12-05', LONG, { spots: 5, open: 3, people: [...booked(1, 'confirmed'), ...booked(1, 'pencilled')] }),
	// Tuesday, December 1 (past).
	shift('2026-12-01', 'Test Grocery')
];

const page = () => render(MonthGrid, { props: { weeks: monthWeeks(FROM, TODAY, shifts), more: 5 } }).body;
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

describe('monthWeeks', () => {
	const weeks = monthWeeks(FROM, TODAY, shifts);
	it('is four weeks of seven days from the Monday', () => {
		expect(weeks).toHaveLength(4);
		for (const w of weeks) expect(w.days).toHaveLength(7);
		expect(weeks[0].days[0].date).toBe('2026-11-30');
		expect(weeks[3].days[6].date).toBe('2026-12-27');
	});
	it('marks today and the days before it', () => {
		const days = weeks.flatMap((w) => w.days);
		expect(days.filter((d) => d.today).map((d) => d.date)).toEqual([TODAY]);
		expect(days.filter((d) => d.past).map((d) => d.date)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02']);
	});
	it('gives each shift a row with its marks and how many spots are filled', () => {
		const sat = weeks[0].days[5];
		expect(sat.rows).toEqual([
			{
				name: LONG,
				when: '10 am to noon',
				marks: { booked: 1, pencilled: 1, open: 3 },
				filled: 2,
				spots: 5
			} satisfies MonthRow
		]);
	});
});

describe('MonthGrid', () => {
	it('renders 28 day cells in 4 rows of 7, starting on Monday', () => {
		const body = page();
		const weeks = body.split(/<div class="week\b/).slice(1);
		expect(weeks).toHaveLength(4);
		for (const w of weeks) expect(w.match(/<section class="day\b/g)).toHaveLength(7);
		expect(body.match(/<section class="day\b/g)).toHaveLength(28);
		expect(body).toMatch(/<section class="day[^"]*"[^>]*aria-label="Monday, November 30"/);
		expect(body.indexOf('aria-label="Monday, November 30"')).toBeLessThan(body.indexOf('aria-label="Tuesday, December 1"'));
		const heads = [...body.matchAll(/<p class="wd[^"]*"[^>]*>([^<]*)<\/p>/g)].map((m) => m[1]);
		expect(heads).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
	});

	it('shows 5 rows of a day with 11 places, then "6 more" linking to that day', () => {
		const body = page();
		const fri = body.split('aria-label="Friday, December 4"')[1].split('</section>')[0];
		expect(fri.match(/<li class="shift\b/g)).toHaveLength(5);
		expect(fri).toMatch(/<a href="\/schedule\?zoom=1&amp;day=2026-12-04"[^>]*>6 more<\/a>/);
	});

	it('ends each day with its open spots in words, or Full', () => {
		const body = page();
		const day = (label: string) => text(body.split(`aria-label="${label}"`)[1].split('</section>')[0]);
		expect(day('Friday, December 4')).toContain('Full');
		expect(day('Saturday, December 5')).toContain('3 open');
		expect(day('Tuesday, December 1')).toContain('2 open');
		expect(day('Sunday, December 6')).toContain('No shifts');
	});

	it('has a legend that says each mark in words', () => {
		const legend = text(page().split('class="legend')[1].split('</div>')[0]);
		for (const w of ['booked', 'tentative', 'open spot']) expect(legend).toContain(w);
	});

	it('marks today and the past in words or shape, not color alone', () => {
		const body = page();
		expect(body).toMatch(/<section class="day\b[^"]*\btoday\b[^"]*"[^>]*aria-label="Thursday, December 3"/);
		expect(text(body.split('aria-label="Thursday, December 3"')[1].split('</section>')[0])).toContain('Today');
		expect(body).toMatch(/<section class="day\b[^"]*\bpast\b[^"]*"[^>]*aria-label="Monday, November 30"/);
	});

	it('renders a 70-character place name whole, with a title, and never keeps it on one line', () => {
		expect(LONG).toHaveLength(70);
		const body = page();
		expect(body).toContain(`title="${LONG}, 10 am to noon"`);
		expect(text(body)).toContain(LONG);
		const source = readFileSync('src/lib/components/MonthGrid.svelte', 'utf8');
		expect(source).not.toMatch(/white-space:\s*nowrap/);
		expect(source).not.toMatch(/text-overflow:\s*ellipsis/);
	});

	it('is the 7-column grid from 1024 px up and a list of days below', () => {
		const source = readFileSync('src/lib/components/MonthGrid.svelte', 'utf8');
		const queries = [...source.matchAll(/@media \(max-width: (\d+)px\)/g)].map((m) => m[1]);
		expect(queries).toEqual(['1023']);
		const list = source.split('@media (max-width: 1023px)')[1];
		expect(list).toMatch(/\.heads\s*\{\s*display: none;/);
		expect(list).toMatch(/\.day\.empty\s*\{\s*display: none;/);
	});

	it('every day heading opens that day', () => {
		const body = page();
		expect(body).toContain('href="/schedule?zoom=1&amp;day=2026-11-30"');
		expect(body).toContain('href="/schedule?zoom=1&amp;day=2026-12-27"');
	});
});
