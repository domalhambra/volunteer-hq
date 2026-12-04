import { describe, expect, it } from 'vitest';
import { readWorkbook } from '../../src/lib/workbook/read';
import { crowdPeople, withCrowd } from '../fixtures/crowd';
import { makeWorkbook } from '../fixtures/workbook';

describe('the crowd for the local preview', () => {
	const base = readWorkbook(makeWorkbook());
	const read = readWorkbook(withCrowd(makeWorkbook()));
	if (!base.ok || !read.ok) throw new Error('did not read');

	it('adds 200 made-up people, some known only from a signup tab', () => {
		expect(crowdPeople()).toHaveLength(200);
		expect(read.people.length - base.people.length).toBe(200);
		expect(read.people.some((p) => p.isNew)).toBe(true);
	});

	it('is the same on every build', () => {
		expect(JSON.stringify(withCrowd(makeWorkbook()))).toBe(JSON.stringify(withCrowd(makeWorkbook())));
	});

	it('fills shifts and bookings in every state', () => {
		expect(read.shifts.length).toBeGreaterThan(150);
		const states = new Set(read.bookings.map((b) => b.state));
		for (const s of ['pencilled', 'booked', 'confirmed', 'moved', 'cancelled']) expect(states).toContain(s);
	});

	it('lists the problem rows it carries on purpose', () => {
		const kinds = new Set(read.problems.map((p) => p.kind));
		for (const k of ['date-as-text', 'time-unreadable', 'unknown-place', 'unknown-person', 'unknown-status', 'double-booked', 'over-spots', 'short-phone', 'same-name-twice', 'no-name', 'no-id'])
			expect(kinds).toContain(k);
	});

	it('uses only made-up phones and emails', () => {
		for (const p of crowdPeople()) {
			if (p.email) expect(p.email.toLowerCase()).toMatch(/@example\.(org|com|net)$/);
			if (p.phone) expect(p.phone).toMatch(/555[ .-]?01\d\d$/);
		}
	});
});
