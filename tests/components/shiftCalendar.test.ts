import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import ShiftCalendar from '../../src/lib/components/ShiftCalendar.svelte';
import { comingDays, runDays } from '../../src/lib/schedule/calendarMonth';
import { picksQuery } from '../../src/lib/schedule/picks';
import { children, elements } from '../helpers/html';

const spot = (date: string) => ({ key: `s:${date}`, date, start: '10:00', end: '12:00', where: 'X', address: null, part: null, ward: null, filled: 0, spots: 2, open: 2, toConfirm: false });
const props = (over = {}) => ({
	days: comingDays('2026-12-07', null, [spot('2026-12-10'), spot('2026-12-14')], ['2026-12-12'], ['2026-12-14']),
	today: '2026-12-07',
	href: (d: string) => `?${picksQuery({ shifts: [], step: 'pick', sheets: null, swap: null, day: d })}`,
	selected: '2026-12-10',
	...over
});

describe('ShiftCalendar', () => {
	it('links open days with the day in the address, ', () => {
		const { body } = render(ShiftCalendar, { props: props() });
		expect(body).toContain('href="?day=2026-12-10"');
		expect(body).toContain('aria-label="Thu 10 December, 1 shift open"');
		expect(body).toContain('aria-current="date"');
		expect(body).not.toContain('href="?day=2026-12-11"');
	});
	it('starts this week, Sunday first, and names each month on its first day', () => {
		const days = comingDays('2026-12-30', '2027-01-03', [spot('2026-12-31'), spot('2027-01-03')], [], []);
		const { body } = render(ShiftCalendar, { props: props({ days, today: '2026-12-30', selected: '2026-12-31' }) });
		const grid = elements(body, 'div').find((d) => children(d.html).slice(0, 7).map((c) => c.text).join(' ') === 'Sun Mon Tue Wed Thu Fri Sat');
		const cells = children(grid!.html);
		expect(cells[7].attrs['aria-label']).toMatch(/^Sun 27 December/);
		expect(cells[7].text.replace(/\s+/g, '')).toBe('Dec27');
		// Friday, January 1 follows Thursday, December 31 in the same row, and January 3 can be pressed with no other step.
		expect(cells[11].attrs['aria-label']).toBe('Thu 31 December, 1 shift open');
		expect(cells[12].attrs['aria-label']).toMatch(/^Fri 1 January/);
		expect(cells[12].text.replace(/\s+/g, '')).toBe('Jan1');
		expect(body).toContain('href="?day=2027-01-03"');
		expect(body.match(/class="mo[ "]/g)).toHaveLength(2);
		expect(body).toMatch(/<h2[^>]*>December 2026 to January 2027<\/h2>/);
		expect(body).not.toContain('aria-label="Month"');
	});
	it('says one month, or two in one year, plainly', () => {
		const title = (today: string) => render(ShiftCalendar, { props: props({ days: comingDays(today, null, [], [], []), today }) }).body.match(/<h2[^>]*>(.*?)<\/h2>/)![1];
		expect(title('2026-11-02')).toBe('November 2026');
		expect(title('2026-11-16')).toBe('November to December 2026');
	});
	it('marks booked and picked days', () => {
		const { body } = render(ShiftCalendar, { props: props() });
		expect(body).toContain('you are booked');
		expect(body).toContain('picked, not booked yet');
		expect(body).toContain('Booked');
		expect(body).toContain('Picked');
	});
	it('labels with the count, and past or empty days carry no marks', () => {
		const days = comingDays('2026-12-07', null, [spot('2026-12-10'), spot('2026-12-10')], ['2026-12-06'], []);
		const { body } = render(ShiftCalendar, { props: props({ days }) });
		expect(body).toContain('aria-label="Thu 10 December, 2 shifts open"');
		expect(body).toContain('aria-label="Fri 11 December, no open shifts"');
		const past = body.match(/<div[^>]*aria-label="Sun 6 December[^>]*>.*?<\/div>/s)?.[0] ?? '';
		expect(past).toContain('you are booked');
		expect(past).not.toContain('✓');
		expect(past).not.toContain('Booked');
	});
	it('a runner\'s calendar keeps one month at a time: this month and the next, the 1st under its weekday', () => {
		const { body } = render(ShiftCalendar, { props: props({ days: runDays('2026-12', '2026-12-07', ['2026-12-10'], []), kind: 'runs', month: '2026-12', monthHref: (m: string) => `?month=${m}` }) });
		expect(body).toContain('href="?month=2026-12"');
		expect(body).toContain('href="?month=2027-01"');
		expect(body).not.toMatch(/class="mo[ "]/);
		const grid = elements(body, 'div').find((d) => children(d.html).slice(0, 7).map((c) => c.text).join(' ') === 'Sun Mon Tue Wed Thu Fri Sat');
		const cells = children(grid!.html);
		const first = cells.findIndex((c) => c.attrs['aria-label']?.startsWith('Tue 1 December'));
		expect(cells[first % 7].text).toBe('Tue');
	});
	it('says so when nothing is open', () => {
		const { body } = render(ShiftCalendar, { props: props({ none: true }) });
		expect(body).toContain('No shifts are open yet. Check back soon, or call Lea.');
	});
	it('a runner\'s Sheet runs: amber, labels in runs, an asked day marked Asked, its own empty words', () => {
		const days = runDays('2026-12', '2026-12-07', ['2026-12-10', '2026-12-10'], ['2026-12-14']);
		const { body } = render(ShiftCalendar, { props: props({ days, kind: 'runs', month: '2026-12', selected: '2026-12-10' }) });
		expect(body).toMatch(/<section class="cal[^"]* runs[^"]*" aria-label="Sheet runs, December 2026">/);
		expect(body).toContain('aria-label="Thu 10 December, 2 runs for you"');
		expect(body).toContain('aria-label="Mon 14 December, 1 asked of the runners"');
		expect(body).toContain('aria-label="Fri 11 December, no runs for you"');
		expect(body).toMatch(/class="d open[^"]*asked[^"]*"[^>]*href="\?day=2026-12-14"/);
		expect(body).toContain('Asked');
		expect(render(ShiftCalendar, { props: props({ days: runDays('2026-12', '2026-12-07', [], []), kind: 'runs', none: true }) }).body).toContain('No runs for you right now.');
	});
	it('a priority day gets a star and Priority in its label', () => {
		const days = comingDays('2026-12-07', null, [{ ...spot('2026-12-10'), placePriority: true }, spot('2026-12-14')], [], []);
		const { body } = render(ShiftCalendar, { props: props({ days }) });
		expect(body).toContain('aria-label="Thu 10 December, 1 shift open, Priority"');
		expect(body).toContain('aria-label="Mon 14 December, 1 shift open"');
		const cell = body.match(/<a[^>]*aria-label="Thu 10 December[^"]*"[^>]*>[\s\S]*?<\/a>/)![0];
		expect(cell).toContain('★');
	});
});
