import { describe, expect, it } from 'vitest';
import { comingDays, firstOpenDay, placeLine, runDays } from '../../src/lib/schedule/calendarMonth';
import type { OpenSpot } from '../../src/lib/server/app/volunteer';

const spot = (date: string, key = `s:${date}`): OpenSpot => ({
	key, date, start: '10:00', end: '12:00', where: 'Sample Corner', address: null, part: 'Northwest', ward: null,
	filled: 0, spots: 2, open: 2, toConfirm: false
});

describe('comingDays', () => {
	it('starts at the Sunday of this week and shows four whole weeks at the least', () => {
		const days = comingDays('2026-12-09', null, [], [], []);
		expect(days).toHaveLength(28);
		expect(days[0].date).toBe('2026-12-06');
		expect(days[27].date).toBe('2027-01-02');
		// A Sunday starts its own week; a Saturday ends its own.
		expect(comingDays('2026-12-06', null, [], [], [])[0].date).toBe('2026-12-06');
		expect(comingDays('2026-12-12', null, [], [], [])[0].date).toBe('2026-12-06');
	});

	it('runs straight into the next month at the end of one (Dom, 2026-12-30)', () => {
		const days = comingDays('2026-12-30', '2027-01-03', [spot('2026-12-31'), spot('2027-01-03')], [], []);
		expect(days[0].date).toBe('2026-12-27');
		expect(days.at(-1)!.date).toBe('2027-01-23');
		expect(days.filter((d) => d.state === 'open').map((d) => d.date)).toEqual(['2026-12-31', '2027-01-03']);
	});

	it('stretches to the end of the week of the last day with a shift', () => {
		expect(comingDays('2026-12-07', '2027-01-20', [], [], []).at(-1)!.date).toBe('2027-01-23');
		expect(comingDays('2026-12-07', '2027-01-24', [], [], []).at(-1)!.date).toBe('2027-01-30');
		expect(comingDays('2026-12-07', '2027-01-30', [], [], []).at(-1)!.date).toBe('2027-01-30');
	});

	it('marks a day with an open spot as open', () => {
		const d = comingDays('2026-12-09', null, [spot('2026-12-10')], [], []);
		expect(d.find((x) => x.date === '2026-12-10')).toMatchObject({ state: 'open', booked: false });
		expect(d.find((x) => x.date === '2026-12-11')?.state).toBe('none');
	});

	it('keeps a day open when its only shift is one the person holds', () => {
		const d = comingDays('2026-12-09', null, [], ['2026-12-12'], []);
		expect(d.find((x) => x.date === '2026-12-12')).toMatchObject({ state: 'open', booked: true });
	});

	it('marks a past day past, even with open spots', () => {
		const d = comingDays('2026-12-09', null, [spot('2026-12-07')], ['2026-12-08'], []);
		expect(d.find((x) => x.date === '2026-12-07')?.state).toBe('past');
		expect(d.find((x) => x.date === '2026-12-08')).toMatchObject({ state: 'past', booked: true });
	});

	it('treats today as not past, and flags it', () => {
		const d = comingDays('2026-12-09', null, [spot('2026-12-09')], [], []);
		expect(d.find((x) => x.date === '2026-12-09')).toMatchObject({ state: 'open', today: true });
		expect(d.filter((x) => x.today)).toHaveLength(1);
	});

	it('counts the open shifts of a day, not the ones held', () => {
		const d = comingDays('2026-12-09', null, [spot('2026-12-10', 'a'), spot('2026-12-10', 'b')], ['2026-12-12'], []);
		expect(d.find((x) => x.date === '2026-12-10')?.open).toBe(2);
		expect(d.find((x) => x.date === '2026-12-12')?.open).toBe(0);
	});

	it('follows the picked dates', () => {
		const d = comingDays('2026-12-09', null, [spot('2026-12-10')], [], ['2026-12-10']);
		expect(d.find((x) => x.date === '2026-12-10')?.picked).toBe(true);
		expect(d.find((x) => x.date === '2026-12-11')?.picked).toBe(false);
	});
});

describe('firstOpenDay', () => {
	it('skips past days and days with nothing open', () => {
		const d = comingDays('2026-12-09', null, [spot('2026-12-03'), spot('2026-12-15')], [], []);
		expect(firstOpenDay(d)).toBe('2026-12-15');
	});
	it('is null with no open day', () => {
		expect(firstOpenDay(comingDays('2026-12-09', null, [], [], []))).toBeNull();
	});
});

describe('placeLine', () => {
	it('shows the place and address for a set place', () => {
		expect(placeLine({ where: 'Sample Corner', address: '1 Main St', part: 'Northwest', toConfirm: false })).toEqual({
			title: 'Sample Corner', note: 'Northwest · 1 Main St', confirm: false
		});
	});
	it('shows the ward first when the place has one', () => {
		const s = { where: 'Sample Corner', address: '1 Main St', part: 'Northwest', ward: 'Ward 2' as const };
		expect(placeLine({ ...s, toConfirm: false }).note).toBe('Ward 2 · Northwest · 1 Main St');
		expect(placeLine({ ...s, part: null, toConfirm: false }).note).toBe('Ward 2 · 1 Main St');
		expect(placeLine({ ...s, toConfirm: true }).note).toBe('Ward 2 · Northwest. We message you the place the day before.');
	});
	it('says the place is to be confirmed, with no address', () => {
		const l = placeLine({ where: 'TBD', address: '1 Main St', part: 'Northwest', toConfirm: true });
		expect(l.title).toBe('Place to be confirmed');
		expect(l.note).toBe('Northwest. We message you the place the day before.');
		expect(l.note).not.toContain('Main');
	});
});

describe('runDays (spec 7: a runner\'s Sheet runs calendar)', () => {
	it('opens a day with runs given to the runner, past or not, and a day ahead with runs asked of the runners', async () => {
		const { runDays } = await import('../../src/lib/schedule/calendarMonth');
		const days = runDays('2026-12', '2026-12-10', ['2026-12-08', '2026-12-12', '2026-12-12'], ['2026-12-09', '2026-12-14']);
		const on = (d: string) => days.find((x) => x.date === d)!;
		expect(days).toHaveLength(31);
		// A run still to do from before today stays open: it is the runner's until it is done.
		expect(on('2026-12-08')).toMatchObject({ state: 'open', open: 1, asked: 0 });
		// An asked run from before today is gone.
		expect(on('2026-12-09')).toMatchObject({ state: 'past', open: 0, asked: 0 });
		expect(on('2026-12-12')).toMatchObject({ state: 'open', open: 2 });
		expect(on('2026-12-14')).toMatchObject({ state: 'open', open: 0, asked: 1 });
		expect(on('2026-12-15')).toMatchObject({ state: 'none' });
		expect(on('2026-12-10').today).toBe(true);
	});
});

describe('priority days', () => {
	it('flags a day with an open spot ticked on Places or on Shifts', () => {
		const days = comingDays(
			'2026-12-07',
			null,
			[
				{ ...spot('2026-12-10'), placePriority: true },
				{ ...spot('2026-12-11'), shiftPriority: true },
				spot('2026-12-12')
			],
			[],
			[]
		);
		expect(days.find((d) => d.date === '2026-12-10')!.priority).toBe(true);
		expect(days.find((d) => d.date === '2026-12-11')!.priority).toBe(true);
		expect(days.find((d) => d.date === '2026-12-12')!.priority).toBe(false);
	});
	it('a runner calendar day is never a priority day', () => {
		expect(runDays('2026-12', '2026-12-07', ['2026-12-10'], []).every((d) => d.priority === false)).toBe(true);
	});
});
