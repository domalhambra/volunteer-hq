import { describe, expect, it } from 'vitest';
import { testDb } from '../helpers/db';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import { shiftsForPerson } from '../../src/lib/server/next/openShifts';
import { todayPage } from '../../src/lib/server/next/today';
import { RUNS } from '../../src/lib/server/next/saves/index';
import { now } from '../../src/lib/server/next/clock';

const form = (o: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(o)) f.set(k, v);
	return f;
};

/** June Castillo already has 10 blank sheets on record; Vera Burke has none. */
async function bookAs(person: string, hasSheets?: string) {
	process.env.VHQ_DEV = 'newlook';
	const db = await testDb();
	const { org } = await seedNewLook(db);
	const data = (await shiftsForPerson(db, org, person))!;
	const shift = data.all.find((s) => !s.overlap)!;
	const saved = await RUNS.book!({ db, org, by: 'maya@example.org', now: now() }, form({ person, shift: shift.shift, ...(hasSheets === undefined ? {} : { hasSheets }) }));
	expect(saved.ok).toBe(true);
	const today = await todayPage(db, org, null);
	const needs = today.sections.flatMap((s) => s.jobs.flatMap((j) => j.tasks)).some((t) => t.form?.kind === 'planBlank' && t.who?.key === person);
	return { data, needs, words: saved.ok ? saved.words : '' };
}

describe('booking and blank sheets', () => {
	it('says what the records say before anyone answers', async () => {
		const { data } = await bookAs('trial:june');
		expect(data.person.blanks?.count).toBe(10);
		expect(data.person.blanks?.words).toBe('June Castillo already has 10 blank sheets on record, last given on Tuesday, Jan 12.');
	});
	it('needs: asks for blank sheets when none are on record', async () => {
		expect((await bookAs('trial:vera', '0')).needs).toBe(true);
	});
	it('never answers "needs" silently when the Sheet log still lists sheets with the volunteer', async () => {
		const june = await bookAs('trial:june', '0');
		expect(june.needs).toBe(false);
		expect(june.words).toContain('The Sheet log already lists 10 blank sheets with June Castillo, so no delivery is planned.');
	});
	it('has: asks for none', async () => {
		expect((await bookAs('trial:june', '1')).needs).toBe(false);
		expect((await bookAs('trial:vera', '1')).needs).toBe(false);
	});
	it('no answer: the records decide', async () => {
		expect((await bookAs('trial:june')).needs).toBe(false);
		const vera = await bookAs('trial:vera');
		expect(vera.data.person.blanks).toBeNull();
		expect(vera.needs).toBe(true);
	});
});
