import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import ShiftCalendar from '../../src/lib/components/ShiftCalendar.svelte';
import { monthDays } from '../../src/lib/schedule/calendarMonth';
import { picksQuery } from '../../src/lib/schedule/picks';

const spot = (date: string) => ({ key: `s:${date}`, date, start: '10:00', end: '12:00', where: 'X', address: null, part: null, filled: 0, spots: 2, open: 2, toConfirm: false });
const props = (over = {}) => ({
	days: monthDays('2026-12', '2026-12-07', [spot('2026-12-10'), spot('2026-12-14')], ['2026-12-12'], ['2026-12-14']),
	month: '2026-12',
	today: '2026-12-07',
	href: (d: string) => `?${picksQuery({ shifts: [], step: 'pick', sheets: null, swap: null, day: d })}`,
	monthHref: (m: string) => `?month=${m}`,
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
	it('pads the 1st by weekday, Sunday first', () => {
		const { body } = render(ShiftCalendar, { props: props() });
		expect(body.match(/<div><\/div>/g) ?? []).toHaveLength(2); // Tue 1 Dec 2026
	});
	it('marks booked and picked days', () => {
		const { body } = render(ShiftCalendar, { props: props() });
		expect(body).toContain('you are booked');
		expect(body).toContain('picked, not booked yet');
		expect(body).toContain('Booked');
		expect(body).toContain('Picked');
	});
	it('labels with the count, and past or empty days carry no marks', () => {
		const days = monthDays('2026-12', '2026-12-07', [spot('2026-12-10'), spot('2026-12-10')], ['2026-12-03'], []);
		const { body } = render(ShiftCalendar, { props: props({ days }) });
		expect(body).toContain('aria-label="Thu 10 December, 2 shifts open"');
		expect(body).toContain('aria-label="Fri 11 December, no open shifts"');
		const past = body.match(/<div[^>]*aria-label="Thu 3 December[^>]*>.*?<\/div>/s)?.[0] ?? '';
		expect(past).toContain('you are booked');
		expect(past).not.toContain('✓');
		expect(past).not.toContain('Booked');
	});
	it('offers this month and the next', () => {
		const { body } = render(ShiftCalendar, { props: props() });
		expect(body).toContain('href="?month=2026-12"');
		expect(body).toContain('href="?month=2027-01"');
	});
	it('says so when nothing is open', () => {
		const { body } = render(ShiftCalendar, { props: props({ none: true }) });
		expect(body).toContain('No shifts are open yet. Check back soon, or call Lea.');
	});
});
