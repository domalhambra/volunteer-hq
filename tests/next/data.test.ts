import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { testDb } from '../helpers/db';
import * as schema from '../../src/lib/server/db/schema';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import { todayPage } from '../../src/lib/server/next/today';
import { peoplePage, profilePage } from '../../src/lib/server/next/people';
import { computeBlankHandOff, computeCompletedHandOff } from '../../src/lib/server/next/state';
import { STEPS, type Fact, type StepId } from '../../src/lib/next/types';
import expected from '../fixtures/newLook.expected.json';
import samples from '../fixtures/newLook.samples.json';

const flatSpace = (s: string) => s.replace(/\u00a0/g, ' ');

/**
 * Named differences caused solely by facts the workbook and VHQ 1.0 schema have
 * no place for (see docs/decisions.md 2026-12-30 and the task report).
 * Every other person, step, fact, section, job and task is compared strictly.
 */
const ALLOWED_FACT_DIFFS: Record<string, { reason: string; expectedLabel?: Record<string, string>; expectedValue?: Record<string, string> }> = {
	// follow_up has no `how` (call/email/text) and no `setOn` date.
	june: { reason: 'follow_up has no setOn date', expectedLabel: { 'Your note, Monday, Jan 11': 'Note' } },
	walt: { reason: 'follow_up has no setOn date', expectedLabel: { 'Your note, Monday, Jan 11': 'Note' } },
	vera: { reason: 'follow_up has no setOn date', expectedLabel: { 'Your note, Sunday, Jan 10': 'Note' } },
	wes: {
		reason: 'follow_up has no contact method (text) and no setOn date',
		expectedLabel: { 'Text due': 'Call due', 'Your note, Saturday, Jan 9': 'Note' }
	},
	anders: { reason: 'follow_up has no setOn date', expectedLabel: { 'Your note, Friday, Jan 8': 'Note' } },
	beau: {
		reason: 'follow_up has no contact method (email) and no setOn date',
		expectedLabel: { 'Email due': 'Call due', 'Your note, Thursday, Jan 7': 'Note' }
	},
	caleb: { reason: 'follow_up has no setOn date', expectedLabel: { 'Your note, Wednesday, Jan 6': 'Note' } },
	daphne: {
		reason: 'follow_up has no contact method (text) and no setOn date',
		expectedLabel: { 'Text on': 'Call on', 'Your note, Tuesday, Jan 5': 'Note' }
	},
	elena: { reason: 'follow_up has no setOn date', expectedLabel: { 'Your note, Sunday, Jan 10': 'Note' } },
	gideon: {
		reason: 'follow_up has no contact method (email) and no setOn date',
		expectedLabel: { 'Email on': 'Call on', 'Your note, Saturday, Jan 9': 'Note' }
	},
	hana: { reason: 'follow_up has no setOn date', expectedLabel: { 'Your note, Friday, Jan 8': 'Note' } },
	isla: {
		reason: 'follow_up has no contact method (text) and no setOn date',
		expectedLabel: { 'Text on': 'Call on', 'Your note, Thursday, Jan 7': 'Note' }
	},
	// Sheet log has no column for a runner holding completed sheets before reaching the office.
	tova: {
		reason: 'Sheet log cannot distinguish runner-holding from volunteer-holding before Collected on',
		expectedValue: {
			'Omar Haddad has the sheets for you': 'Pickup: Omar Haddad is going to pick up the sheets from Tova Adler'
		}
	},
	xavier: {
		reason: 'Sheet log cannot distinguish runner-holding from volunteer-holding before Collected on',
		expectedValue: {
			'Rosa Zimmer has the sheets for you': 'Pickup: Rosa Zimmer is going to pick up the sheets from Xavier Valdez'
		}
	},
	zadie: {
		reason: 'Sheet log cannot distinguish runner-holding from volunteer-holding before Collected on',
		expectedValue: {
			'Omar Haddad has the sheets for you': 'Pickup: Omar Haddad is going to pick up the sheets from Zadie Xiong'
		}
	},
	bruno: {
		reason: 'Sheet log cannot distinguish runner-holding from volunteer-holding before Collected on',
		expectedValue: {
			'Omar Haddad has the sheets for you': 'Pickup: Omar Haddad is going to pick up the sheets from Bruno Zhang'
		}
	}
};

/**
 * Allowed checklist differences from `newLook.samples.json`, each tied to a
 * missing workbook/schema column or mockup-only baseline constant:
 * - `messages` section (`send_booked`): Shifts does not store which emails went out.
 * - `completed_sheets`: only Yusuf (volunteer drop-off) is a task; Tova, Xavier, Zadie and
 *   Bruno read as planned runner pickups until Collected on or Collection scheduled passes.
 * - `followup` task titles/subs: no `how` (call/email/text) or `setOn` on `follow_up`.
 * - `totals`: mockup `model.js` adds hardcoded `BASE_TOTALS` (322 / 315 / 301) not in `madeUp.json`.
 * - `steps.needs_sheets.others`: Opal and Quinn join `others` because `send_booked` does not cover them.
 * - `steps.sheets_coming.others`: Tova, Xavier, Zadie and Bruno join `others` alongside Amara.
 */
const ALLOWED_SECTION_DIFFS = {
	omittedSections: ['messages'] as const,
	runnerHoldingInSheetsComing: ['trial:tova', 'trial:xavier', 'trial:zadie', 'trial:bruno'] as const,
	uncoveredWithoutBookedEmail: ['trial:opal', 'trial:quinn'] as const,
	mockupBaseTotals: { Reported: 322, Counted: 315, Verified: 301 }
};

describe('new look data: seeding and loaders', () => {
	const prevDev = process.env.VHQ_DEV;
	beforeEach(() => {
		process.env.VHQ_DEV = 'newlook';
	});
	afterEach(() => {
		if (prevDev === undefined) delete process.env.VHQ_DEV;
		else process.env.VHQ_DEV = prevDev;
	});

	it('matches all 96 people steps and facts against newLook.expected.json (with named schema-gap diffs only)', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const people = await peoplePage(db, org, { q: '', step: null, ward: null, missing: null, stars: false });

		expect(people.total).toBe(96);
		expect(people.wards).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);

		const rowsByKey = new Map(people.groups.flatMap((g) => g.people).map((r) => [r.who.key, r]));
		expect(rowsByKey.size).toBe(96);

		// All 96 steps must match with zero differences.
		for (const [id, expectedStep] of Object.entries(expected.steps)) {
			const row = rowsByKey.get(`trial:${id}`);
			expect(row, `missing trial:${id}`).toBeDefined();
			expect(row!.step, `step mismatch for ${id}`).toBe(expectedStep);
			expect(row!.star).toBe(false);
		}

		// Group headings and counts must match samples.people exactly.
		expect(people.groups.map((g) => [g.id, g.heading, g.count])).toEqual(
			samples.people.groups.map((g) => [g.id, g.heading, g.count])
		);

		// Inside a step: newest signup first, then the soonest shift, with whoever still needs something on top.
		const inStep = (id: string) => people.groups.find((g) => g.id === id)!.people.map((p) => p.who.name);
		expect(inStep('new').slice(0, 4).sort()).toEqual(['Jasper Iverson', 'Maren Larkin', 'Nell Avery', 'Petra Ochoa']);
		expect(inStep('needs_sheets')[0]).toBe('Mabel Nash');
		const needs = people.groups.find((g) => g.id === 'needs_sheets')!.people.map((p) => p.facts.some((f) => f.open));
		expect(needs).toEqual([...needs].sort((a, b) => Number(b) - Number(a)));

		// Compare facts for all 96 people against expected.facts.
		for (const [id, expFacts] of Object.entries(expected.facts as Record<string, { k: string; v: string }[]>)) {
			const row = rowsByKey.get(`trial:${id}`)!;
			const allow = ALLOWED_FACT_DIFFS[id];
			const adjustedExpected = expFacts.map((f) => {
				const k = flatSpace(f.k);
				const v = flatSpace(f.v);
				return {
					label: allow?.expectedLabel?.[k] ?? k,
					value: allow?.expectedValue?.[v] ?? v
				};
			});
			const actual = row.facts.map((f: Fact) => ({ label: f.label, value: f.value }));
			expect(actual, `facts mismatch for ${id}`).toEqual(adjustedExpected);
		}
	});

	it('matches Today checklist sections, jobs, counts, and tasks against newLook.samples.json', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const today = await todayPage(db, org, null);

		expect(today.day).toBe(samples.today.day);
		expect(today.step).toBeNull();
		expect(today.others).toBeNull();

		// Sections present: everything except `messages` (no email-sent record in workbook).
		const sampleSections = samples.today.sections.filter(
			(s) => !(ALLOWED_SECTION_DIFFS.omittedSections as readonly string[]).includes(s.id)
		);
		expect(today.sections.map((s) => [s.id, s.title, s.sheets, s.flow])).toEqual(
			sampleSections.map((s) => [s.id, s.title, s.sheets, s.flow])
		);

		const bySec = new Map(today.sections.map((s) => [s.id, s]));
		const sampleBySec = new Map(samples.today.sections.map((s) => [s.id, s]));

		// Calls section: exact count (21), exact 3 jobs, exact task ids/titles/actions (with named follow-up diffs).
		const calls = bySec.get('calls')!;
		const sampleCalls = sampleBySec.get('calls')!;
		expect(calls.count).toBe(sampleCalls.count);
		expect(calls.jobs.map((j) => [j.id, j.title, j.button, j.tasks.length])).toEqual(
			sampleCalls.jobs.map((j) => [j.id, j.title, j.button, j.tasks.length])
		);
		// ask_report and new match verbatim on every task.
		for (const jobId of ['ask_report', 'new'] as const) {
			const actualJob = calls.jobs.find((j) => j.id === jobId)!;
			const sampleJob = sampleCalls.jobs.find((j) => j.id === jobId)!;
			expect(
				actualJob.tasks.map((t) => ({
					id: t.id,
					who: t.who,
					title: t.title,
					sub: t.sub,
					step: t.step,
					action: t.action,
					finishes: t.finishes,
					note: t.note
				}))
			).toEqual(
				sampleJob.tasks.map((t) => ({
					id: t.id,
					who: t.who,
					title: t.title,
					sub: t.sub,
					step: t.step,
					action: t.action,
					finishes: t.finishes,
					note: t.note
				}))
			);
		}
		// followup: same 6 people and ids; titles default to "Call ..." and sub to "Note: ..." due to schema gap.
		const actualFollowup = calls.jobs.find((j) => j.id === 'followup')!;
		const sampleFollowup = sampleCalls.jobs.find((j) => j.id === 'followup')!;
		expect(actualFollowup.tasks.map((t) => t.id)).toEqual(sampleFollowup.tasks.map((t) => t.id));
		expect(actualFollowup.tasks.every((t) => t.title.startsWith('Call ') && t.action === 'Book or Follow Up Later')).toBe(true);

		// Blank sheets: exact count (5), exact job, exact task words + HandOff state = nobody.
		const blank = bySec.get('blank_sheets')!;
		const sampleBlank = sampleBySec.get('blank_sheets')!;
		expect(blank.count).toBe(sampleBlank.count);
		expect(blank.jobs.map((j) => [j.id, j.title, j.sub, j.button, j.tasks.length])).toEqual(
			sampleBlank.jobs.map((j) => [j.id, j.title, j.sub, j.button, j.tasks.length])
		);
		expect(blank.jobs[0].tasks.map((t) => [t.id, t.title, t.sub, t.action, t.finishes])).toEqual(
			sampleBlank.jobs[0].tasks.map((t) => [t.id, t.title, t.sub, t.action, t.finishes])
		);
		expect(blank.jobs[0].tasks.every((t) => t.handOff?.sheets === 'blank' && t.handOff.state === 'nobody')).toBe(true);

		// Completed sheets: Yusuf matches verbatim; the 4 runner-holding rows are in `others` because Sheet log lacks runner-holding custody.
		const completed = bySec.get('completed_sheets')!;
		expect(completed.count).toBe(1);
		expect(completed.jobs[0].tasks.map((t) => t.id)).toEqual(['receive_b_yusuf_m2']);
		const sampleYusuf = sampleBySec.get('completed_sheets')!.jobs[0].tasks.find((t) => t.id === 'receive_b_yusuf_m2')!;
		const actualYusuf = completed.jobs[0].tasks[0];
		expect({
			id: actualYusuf.id,
			title: actualYusuf.title,
			sub: actualYusuf.sub,
			action: actualYusuf.action,
			finishes: actualYusuf.finishes
		}).toEqual({
			id: sampleYusuf.id,
			title: sampleYusuf.title,
			sub: sampleYusuf.sub,
			action: sampleYusuf.action,
			finishes: sampleYusuf.finishes
		});
		expect(actualYusuf.handOff?.sheets).toBe('completed');
		expect(actualYusuf.handOff?.state).toBe('planned');

		// Sheets to count and check: exact count (9), exact 2 jobs, exact 8 count tasks + check_result ("288 counted signatures have no result yet").
		const toCount = bySec.get('sheets_to_count')!;
		const sampleToCount = sampleBySec.get('sheets_to_count')!;
		expect(toCount.count).toBe(sampleToCount.count);
		expect(toCount.jobs.map((j) => [j.id, j.title, j.sub, j.button, j.tasks.length])).toEqual(
			sampleToCount.jobs.map((j) => [j.id, j.title, j.sub, j.button, j.tasks.length])
		);
		expect(toCount.jobs[0].tasks.map((t) => [t.id, t.title, t.sub, t.action, t.finishes])).toEqual(
			sampleToCount.jobs[0].tasks.map((t) => [t.id, t.title, t.sub, t.action, t.finishes])
		);

		// Rebook: exact count (6), exact job, exact tasks.
		const rebook = bySec.get('rebook')!;
		const sampleRebook = sampleBySec.get('rebook')!;
		expect(rebook.count).toBe(sampleRebook.count);
		expect(rebook.jobs[0].tasks.map((t) => [t.id, t.title, t.sub, t.action, t.finishes])).toEqual(
			sampleRebook.jobs[0].tasks.map((t) => [t.id, t.title, t.sub, t.action, t.finishes])
		);

		// Open shifts: exact count (64), exact 13 location jobs, exact titles, subs, buttons, and task order.
		const openShifts = bySec.get('open_shifts')!;
		const sampleOpen = sampleBySec.get('open_shifts')!;
		expect(openShifts.count).toBe(sampleOpen.count);
		expect(openShifts.jobs.map((j) => [j.id, j.title, j.sub, j.button, j.tasks.length])).toEqual(
			sampleOpen.jobs.map((j) => [j.id, j.title, j.sub, j.button, j.tasks.length])
		);
		expect(openShifts.jobs[0].tasks.map((t) => [t.id, t.title, t.sub, t.action])).toEqual(
			sampleOpen.jobs[0].tasks.map((t) => [t.id, t.title, t.sub, t.action])
		);

		// Totals: exact sums from madeUp.json records (without mockup's hardcoded BASE_TOTALS).
		expect(today.totals).toEqual(
			samples.today.totals.map((t) => ({
				...t,
				n: t.n - ALLOWED_SECTION_DIFFS.mockupBaseTotals[t.label as keyof typeof ALLOWED_SECTION_DIFFS.mockupBaseTotals]
			}))
		);
	});

	it('filters Today checklist by step and populates others for all 9 steps', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);

		const allSteps: StepId[] = [...STEPS.map((s) => s.id), 'resting'];
		for (const step of allSteps) {
			const actual = await todayPage(db, org, step);
			const sample = samples.steps[step];
			expect(actual.step).toBe(step);

			if (step === 'needs_sheets') {
				expect(actual.sections.map((s) => [s.id, s.count])).toEqual([['blank_sheets', 5]]);
				const expectedOthers = [
					...sample.others!.people.map((p) => p.who.key),
					...ALLOWED_SECTION_DIFFS.uncoveredWithoutBookedEmail
				].sort();
				expect(actual.others?.title).toBe(sample.others?.title);
				expect(actual.others?.people.map((p) => p.who.key).sort()).toEqual(expectedOthers);
			} else if (step === 'sheets_coming') {
				expect(actual.sections.map((s) => [s.id, s.count])).toEqual([['completed_sheets', 1]]);
				const expectedOthers = [
					...sample.others!.people.map((p) => p.who.key),
					...ALLOWED_SECTION_DIFFS.runnerHoldingInSheetsComing
				].sort();
				expect(actual.others?.title).toBe(sample.others?.title);
				expect(actual.others?.people.map((p) => p.who.key).sort()).toEqual(expectedOthers);
			} else {
				expect(actual.sections.map((s) => [s.id, s.count]), `step ${step} sections`).toEqual(
					sample.sections.map((s) => [s.id, s.count])
				);
				if (sample.others === null) {
					expect(actual.others, `step ${step} others`).toBeNull();
				} else {
					expect(actual.others?.title).toBe(sample.others.title);
					expect(actual.others?.people.map((p) => p.who.key)).toEqual(
						sample.others.people.map((p) => p.who.key)
					);
				}
			}
		}
	});

	it('filters People by q (name, phone digits, email), ward, missing, step, and stars', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const empty = { q: '', step: null, ward: null, missing: null, stars: false };

		// Search by name, phone digits, and email.
		const byName = await peoplePage(db, org, { ...empty, q: 'bram' });
		expect(byName.groups.flatMap((g) => g.people).map((p) => p.who.key)).toEqual(['trial:bram']);

		const byPhone = await peoplePage(db, org, { ...empty, q: '555-0142' });
		expect(byPhone.groups.flatMap((g) => g.people).map((p) => p.who.key)).toEqual(['trial:nell']);

		const byEmail = await peoplePage(db, org, { ...empty, q: 'tova@example.com' });
		expect(byEmail.groups.flatMap((g) => g.people).map((p) => p.who.key)).toEqual(['trial:tova']);

		// Ward filter.
		const ward3 = await peoplePage(db, org, { ...empty, ward: '3' });
		const ward3Keys = ward3.groups.flatMap((g) => g.people).map((p) => p.who.key);
		expect(ward3Keys).toContain('trial:nell');
		expect(ward3Keys).not.toContain('trial:june');

		// Missing contact filters.
		const noPhone = await peoplePage(db, org, { ...empty, missing: 'phone' });
		expect(noPhone.groups.flatMap((g) => g.people).map((p) => p.who.key)).toEqual(['trial:cora', 'trial:gwen']);

		const noEmail = await peoplePage(db, org, { ...empty, missing: 'email' });
		expect(noEmail.groups.flatMap((g) => g.people).map((p) => p.who.key)).toEqual(['trial:rory', 'trial:etta']);

		const noEither = await peoplePage(db, org, { ...empty, missing: 'either' });
		expect(noEither.groups.flatMap((g) => g.people).map((p) => p.who.key).sort()).toEqual([
			'trial:cora',
			'trial:etta',
			'trial:gwen',
			'trial:rory'
		]);

		// Step filter.
		const waiting = await peoplePage(db, org, { ...empty, step: 'waiting_report' });
		expect(waiting.groups).toHaveLength(1);
		expect(waiting.groups[0].id).toBe('waiting_report');
		expect(waiting.groups[0].count).toBe(6);

		// Stars filter returns no one (Priority column not read by app yet).
		const stars = await peoplePage(db, org, { ...empty, stars: true });
		expect(stars.groups).toEqual([]);
		expect(stars.total).toBe(96);
	});

	it('builds Profile with all eight parts in order, next tasks, waiting note, and notes', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);

		const missing = await profilePage(db, org, 'trial:nobody');
		expect(missing).toBeNull();

		const expectedPartIds = ['steps', 'shift', 'blank', 'report', 'completed', 'signatures', 'emails', 'follow_up'];

		// Nell: Step 1 (new), has signup note, wards 3 and 6, Friday evenings, address, next task.
		const nell = (await profilePage(db, org, 'trial:nell'))!;
		expect(nell.step).toBe('new');
		expect(nell.wards).toBe('Wards 3 and 6');
		expect(nell.canWork).toBe('On Friday evenings');
		expect(nell.address).toBe('214 Example Street NW, 00012');
		expect(nell.quadrant).toBe('NW');
		expect(nell.star).toBe(false);
		expect(nell.runner).toBe(false);
		expect(nell.next.map((t) => t.id)).toEqual(['call_new_nell']);
		expect(nell.waiting).toBeNull();
		expect(nell.notes).toEqual([{ text: 'I can do weekdays after 4\u00a0pm. Fridays are best.', from: 'Written on the signup form' }]);
		expect(nell.parts.map((p) => p.id)).toEqual(expectedPartIds);
		expect(nell.parts[0].summary).toBe('Step 1 of 8: New VHQ Signup');
		expect(nell.parts[2].summary).toBe('Opens when Nell Avery has a shift');
		expect(nell.parts[5].summary).toBe('No signatures reported yet');

		// Ada: Step 4 (ready), multiple shifts (3 still need blank sheets), past counted shift, waiting note.
		const ada = (await profilePage(db, org, 'trial:ada'))!;
		expect(ada.step).toBe('ready');
		expect(ada.next).toEqual([]);
		expect(ada.waiting).toContain('Nothing for you to do.');
		expect(ada.parts.map((p) => p.id)).toEqual(expectedPartIds);
		expect(ada.parts[2].summary).toBe('3 shifts still need blank sheets');
		expect(ada.parts[2].lines).toHaveLength(3);
		expect(ada.parts[5].summary).toBe('30 signatures reported from 1 shift');

		// Rosa: runner = true, organizer note present.
		const rosa = (await profilePage(db, org, 'trial:rosa'))!;
		expect(rosa.runner).toBe(true);
		expect(rosa.notes.some((n) => n.text.includes('Drives a van'))).toBe(true);
	});

	it('returns Verified as null when no record holds verified signatures for the campaign', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		await db.delete(schema.signature_batch).where(eq(schema.signature_batch.org_id, org.id));

		const today = await todayPage(db, org, null);
		const verified = today.totals.find((t) => t.label === 'Verified');
		expect(verified?.n).toBeNull();
	});

	it('derives all four HandOff states from Sheet log cells (nobody, planned, unconfirmed, done)', () => {
		const today = '2027-01-14';

		expect(
			computeBlankHandOff({
				personName: 'Priya Raman',
				count: 10,
				hasSheets: false,
				whoDelivers: null,
				deliveredOn: null,
				dueDay: '2027-01-16',
				today
			}).state
		).toBe('nobody');

		const plannedBlank = computeBlankHandOff({
			personName: 'Milo Oduya',
			count: 10,
			hasSheets: false,
			whoDelivers: 'Omar Haddad',
			deliveredOn: null,
			dueDay: '2027-01-16',
			today
		});
		expect(plannedBlank.state).toBe('planned');
		expect(plannedBlank.words).toBe('Omar Haddad is going to deliver 10 blank sheets by Saturday, Jan 16.');

		expect(
			computeBlankHandOff({
				personName: 'Milo Oduya',
				count: 10,
				hasSheets: false,
				whoDelivers: 'Omar Haddad',
				deliveredOn: null,
				dueDay: '2027-01-14',
				today
			}).state
		).toBe('unconfirmed');

		expect(
			computeBlankHandOff({
				personName: 'Theo Lindqvist',
				count: 10,
				hasSheets: true,
				whoDelivers: 'Omar Haddad',
				deliveredOn: '2027-01-13',
				dueDay: '2027-01-14',
				today
			}).state
		).toBe('done');

		expect(
			computeCompletedHandOff({
				personName: 'Tova Adler',
				count: 4,
				collectedOn: null,
				whoCollects: null,
				collectDay: null,
				collectWhere: null,
				today
			}).state
		).toBe('nobody');

		expect(
			computeCompletedHandOff({
				personName: 'Amara Yoder',
				count: 6,
				collectedOn: null,
				whoCollects: 'Opal Stone',
				collectDay: '2027-01-20',
				collectWhere: null,
				today
			}).state
		).toBe('planned');

		expect(
			computeCompletedHandOff({
				personName: 'Tova Adler',
				count: 4,
				collectedOn: null,
				whoCollects: 'Omar Haddad',
				collectDay: '2027-01-14',
				collectWhere: null,
				today
			}).state
		).toBe('unconfirmed');

		expect(
			computeCompletedHandOff({
				personName: 'Imani Brooks',
				count: 6,
				collectedOn: '2027-01-13',
				whoCollects: 'Omar Haddad',
				collectDay: null,
				collectWhere: null,
				today
			}).state
		).toBe('done');
	});
});
