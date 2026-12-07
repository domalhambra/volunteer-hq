import { describe, expect, it } from 'vitest';
import { firstOpenDay, monthDays, placeLine } from '../../src/lib/schedule/calendarMonth';
import type { OpenSpot } from '../../src/lib/server/app/volunteer';

const spot = (date: string, key = `s:${date}`): OpenSpot => ({
	key, date, start: '10:00', end: '12:00', where: 'Sample Corner', address: null, part: 'Northwest',
	filled: 0, spots: 2, open: 2, toConfirm: false
});

describe('monthDays', () => {
	it('lists every day of the month, none before the 1st', () => {
		const days = monthDays('2026-12', '2026-12-07', [], [], []);
		expect(days).toHaveLength(31);
		expect(days[0].date).toBe('2026-12-01');
		expect(days[30].date).toBe('2026-12-31');
		expect(monthDays('2028-02', '2028-02-01', [], [], [])).toHaveLength(29);
	});

	it('marks a day with an open spot as open', () => {
		const d = monthDays('2026-12', '2026-12-07', [spot('2026-12-10')], [], []);
		expect(d.find((x) => x.date === '2026-12-10')).toMatchObject({ state: 'open', booked: false });
		expect(d.find((x) => x.date === '2026-12-11')?.state).toBe('none');
	});

	it('keeps a day open when its only shift is one the person holds', () => {
		const d = monthDays('2026-12', '2026-12-07', [], ['2026-12-12'], []);
		expect(d.find((x) => x.date === '2026-12-12')).toMatchObject({ state: 'open', booked: true });
	});

	it('marks a past day past, even with open spots', () => {
		const d = monthDays('2026-12', '2026-12-07', [spot('2026-12-03')], ['2026-12-04'], []);
		expect(d.find((x) => x.date === '2026-12-03')?.state).toBe('past');
		expect(d.find((x) => x.date === '2026-12-04')).toMatchObject({ state: 'past', booked: true });
	});

	it('treats today as not past, and flags it', () => {
		const d = monthDays('2026-12', '2026-12-07', [spot('2026-12-07')], [], []);
		expect(d.find((x) => x.date === '2026-12-07')).toMatchObject({ state: 'open', today: true });
		expect(d.filter((x) => x.today)).toHaveLength(1);
	});

	it('counts the open shifts of a day, not the ones held', () => {
		const d = monthDays('2026-12', '2026-12-07', [spot('2026-12-10', 'a'), spot('2026-12-10', 'b')], ['2026-12-12'], []);
		expect(d.find((x) => x.date === '2026-12-10')?.open).toBe(2);
		expect(d.find((x) => x.date === '2026-12-12')?.open).toBe(0);
	});

	it('follows the picked dates', () => {
		const d = monthDays('2026-12', '2026-12-07', [spot('2026-12-10')], [], ['2026-12-10']);
		expect(d.find((x) => x.date === '2026-12-10')?.picked).toBe(true);
		expect(d.find((x) => x.date === '2026-12-11')?.picked).toBe(false);
	});

	it('flags no today in another month', () => {
		expect(monthDays('2027-01', '2026-12-07', [], [], []).some((x) => x.today)).toBe(false);
	});
});

describe('firstOpenDay', () => {
	it('skips past days and days with nothing open', () => {
		const d = monthDays('2026-12', '2026-12-07', [spot('2026-12-03'), spot('2026-12-15')], [], []);
		expect(firstOpenDay(d)).toBe('2026-12-15');
	});
	it('is null with no open day', () => {
		expect(firstOpenDay(monthDays('2026-12', '2026-12-07', [], [], []))).toBeNull();
	});
});

describe('placeLine', () => {
	it('shows the place and address for a set place', () => {
		expect(placeLine({ where: 'Sample Corner', address: '1 Main St', part: 'Northwest', toConfirm: false })).toEqual({
			title: 'Sample Corner', note: 'Northwest · 1 Main St', confirm: false
		});
	});
	it('says the place is to be confirmed, with no address', () => {
		const l = placeLine({ where: 'TBD', address: '1 Main St', part: 'Northwest', toConfirm: true });
		expect(l.title).toBe('Place to be confirmed');
		expect(l.note).toBe('Northwest. We message you the place the day before.');
		expect(l.note).not.toContain('Main');
	});
});
