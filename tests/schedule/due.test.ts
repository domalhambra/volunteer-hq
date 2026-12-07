import { describe, expect, it } from 'vitest';
import { byDue, dueFor } from '../../src/lib/schedule/due';

const zone = 'America/New_York';
// Monday 2026-12-07, 6:10 pm in New York (EST, UTC-5).
const now = new Date('2026-12-07T23:10:00Z');
const offeredAt = new Date('2026-12-07T15:00:00Z');
const base = { offeredAt, now, zone };

describe('dueFor', () => {
	it('reminder for tomorrow is due before 8 pm today, soon', () => {
		const d = dueFor({ ...base, kind: 'reminder', shiftDate: '2026-12-08' });
		expect(d.words).toBe('Send before 8 pm today');
		expect(d.soon).toBe(true);
		expect(d.at.toISOString()).toBe('2026-12-08T01:00:00.000Z');
	});

	it('reminder for the day after is due tomorrow, not soon', () => {
		const d = dueFor({ ...base, kind: 'reminder', shiftDate: '2026-12-09' });
		expect(d.words).toBe('Send tomorrow, before 8 pm');
		expect(d.soon).toBe(false);
	});

	it('reminder still unsent after 8 pm reads Send now, soon', () => {
		const late = new Date('2026-12-08T01:30:00Z');
		const d = dueFor({ ...base, now: late, kind: 'reminder', shiftDate: '2026-12-08' });
		expect(d.words).toBe('Send now');
		expect(d.soon).toBe(true);
	});

	it('booked, changed, setup and sheets are due when offered', () => {
		for (const kind of ['booked', 'changed', 'setup', 'sheets'] as const) {
			const d = dueFor({ ...base, kind, shiftDate: '2026-12-10' });
			expect(d.words).toBe('Send now');
			expect(d.soon).toBe(false);
			expect(d.at).toEqual(offeredAt);
		}
	});

	it('report counts the days left to ask', () => {
		const left = (shiftDate: string) => dueFor({ ...base, kind: 'report', shiftDate });
		expect(left('2026-12-05').words).toBe('3 days left to ask');
		expect(left('2026-12-06').words).toBe('4 days left to ask');
		expect(left('2026-12-02').words).toBe('Last day to ask');
		expect(left('2026-12-03').words).toBe('1 day left to ask');
		expect(left('2026-12-05').soon).toBe(false);
		expect(left('2026-12-05').at.toISOString()).toBe('2026-12-06T14:00:00.000Z');
	});
});

describe('byDue', () => {
	it('sorts by time, then shift date and start', () => {
		const at = new Date('2026-12-08T01:00:00Z');
		const mk = (shiftDate: string | null, shiftStart: string | null, t = at) => ({
			due: { at: t, words: '', soon: false },
			shiftDate,
			shiftStart
		});
		const list = [
			mk('2026-12-09', '09:00'),
			mk('2026-12-08', '13:00'),
			mk('2026-12-08', '09:00'),
			mk('2026-12-10', '09:00', new Date('2026-12-07T01:00:00Z'))
		];
		list.sort(byDue);
		expect(list.map((x) => `${x.shiftDate} ${x.shiftStart}`)).toEqual([
			'2026-12-10 09:00',
			'2026-12-08 09:00',
			'2026-12-08 13:00',
			'2026-12-09 09:00'
		]);
	});
});
