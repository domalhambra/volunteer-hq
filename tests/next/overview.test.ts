import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/next/overview'),
		data: {},
		state: {}
	}
}));
import { testDb } from '../helpers/db';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import { TRIAL_NOW } from '../../src/lib/server/next/clock';
import { overviewPage } from '../../src/lib/server/next/overview';
import { RUNS } from '../../src/lib/server/next/saves';
import { runNextUndo } from '../../src/lib/server/next/saves/personUndo';
import { SAVES } from '../../src/lib/next/saves';
import { packOneRow, placeBarLabels } from '../../src/lib/next/overview/barLayout';
import type { Overview } from '../../src/lib/next/overview/types';
import Page from '../../src/routes/(next)/next/overview/+page.svelte';

const draw = (overview: Overview) => render(Page as never, { props: { data: { overview } } as never }).body;
const stripTags = (html: string) =>
	html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const BANNED = /\b(it|them|they|this|here)\b/i;

function extractMatches(html: string, pattern: RegExp): string[] {
	const out: string[] = [];
	for (const m of html.matchAll(pattern)) {
		const text = stripTags(m[1] ?? '');
		if (text) out.push(text);
	}
	return out;
}

function formDataOf(fields: Record<string, string>): FormData {
	const f = new FormData();
	for (const [k, v] of Object.entries(fields)) f.append(k, v);
	return f;
}

function collectStrings(value: unknown, out: string[] = []): string[] {
	if (typeof value === 'string') {
		out.push(value);
	} else if (Array.isArray(value)) {
		for (const item of value) collectStrings(item, out);
	} else if (value && typeof value === 'object') {
		for (const [k, v] of Object.entries(value)) {
			out.push(k);
			collectStrings(v, out);
		}
	}
	return out;
}

describe('Overview (/next/overview) and goal save', () => {
	const prevDev = process.env.VHQ_DEV;
	beforeEach(() => {
		process.env.VHQ_DEV = 'newlook';
	});
	afterEach(() => {
		if (prevDev === undefined) delete process.env.VHQ_DEV;
		else process.env.VHQ_DEV = prevDev;
	});

	it('never leaks any volunteer name, phone number, email address, or person key in data or markup', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const scoped = forOrg(db, org.id);

		// Set a goal so every section (hero, graph, table, breakdowns, week) renders in full.
		await scoped.insert(schema.goal, {
			signatures: 2500,
			by_date: '2027-02-12',
			weekly_signatures: null,
			overdue_days: null
		});

		const people = await scoped.select(schema.person);
		expect(people.length).toBe(96);

		const overview = await overviewPage(db, org);
		const html = draw(overview);
		const dataBlob = collectStrings(overview).join('\n').toLowerCase();
		const htmlLower = html.toLowerCase();

		for (const p of people) {
			if (p.name && p.name.trim()) {
				const nameLower = p.name.trim().toLowerCase();
				expect(dataBlob, `name in data: ${p.name}`).not.toContain(nameLower);
				expect(htmlLower, `name in html: ${p.name}`).not.toContain(nameLower);
			}
			if (p.email && p.email.trim()) {
				const emailLower = p.email.trim().toLowerCase();
				expect(dataBlob, `email in data: ${p.email}`).not.toContain(emailLower);
				expect(htmlLower, `email in html: ${p.email}`).not.toContain(emailLower);
			}
			if (p.phone && p.phone.trim()) {
				const digits = p.phone.replace(/\D/g, '');
				if (digits.length >= 7) {
					const formatted =
						digits.length === 10
							? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`
							: digits;
					expect(dataBlob, `phone in data: ${p.phone}`).not.toContain(digits);
					expect(dataBlob, `formatted phone in data: ${formatted}`).not.toContain(formatted);
					expect(htmlLower, `phone in html: ${p.phone}`).not.toContain(digits);
					expect(htmlLower, `formatted phone in html: ${formatted}`).not.toContain(formatted);
				}
			}
			expect(dataBlob, `key in data: ${p.source_key}`).not.toContain(p.source_key.toLowerCase());
			expect(htmlLower, `key in html: ${p.source_key}`).not.toContain(p.source_key.toLowerCase());
		}
	});

	it('derives real totals, dated history, pace, volunteer groups, unverified signatures, and next seven days', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const scoped = forOrg(db, org.id);

		await scoped.insert(schema.home_setting, {
			source_key: 'home:settings',
			source_row: 2,
			goal: 2500,
			deadline: '2027-02-12',
			weekly_goal: 400,
			campaign_start: '2026-12-28',
			campaign_end: '2027-02-12',
			overdue_days: 7
		});

		const ov = await overviewPage(db, org);

		// Goal from workbook Home data
		expect(ov.goal.signatures).toBe(2500);
		expect(ov.goal.deadline).toBe('2027-02-12');
		expect(ov.goal.deadlineWords).toBe('Friday, February 12');
		expect(ov.goal.daysLeft).toBe(29);
		expect(ov.goal.source).toBe('workbook');
		expect(ov.goalFromSpreadsheet).toBe(true);
		expect(ov.canEditGoal).toBe(false);

		// Real totals (no fabricated BASE_TOTALS)
		expect(ov.totals.collected).toBe(684);
		expect(ov.totals.verified).toBe(374);
		expect(ov.totals.reported).toBe(1277);
		expect(ov.totals.checked).toBe(396);
		expect(ov.totals.verifiedMissing).toBeNull();

		// History starts on the first day sheets came back with a count, and ends on the headline
		expect(ov.history.startDate).toBe('2027-01-06');
		expect(ov.history.startWords).toBe('Wednesday, January 6');
		expect(ov.history.paceStartDate).toBe('2026-12-28');
		expect(ov.history.points.map((p) => [p.date, p.collected])).toEqual([
			['2027-01-06', 128],
			['2027-01-07', 128],
			['2027-01-08', 353],
			['2027-01-09', 398],
			['2027-01-10', 546],
			['2027-01-11', 571],
			['2027-01-12', 649],
			['2027-01-13', 684],
			['2027-01-14', 684]
		]);
		expect(ov.history.points.filter((p) => p.recent).map((p) => p.date)).toEqual([
			'2027-01-08',
			'2027-01-09',
			'2027-01-10',
			'2027-01-11',
			'2027-01-12',
			'2027-01-13',
			'2027-01-14'
		]);

		// Pace calculations
		expect(ov.pace.evenPace).toBe(924);
		expect(ov.pace.behindBy).toBe(240);
		expect(ov.pace.aheadBy).toBe(0);
		expect(ov.pace.statusWords).toBe('240 behind an even pace');
		expect(ov.pace.toGo).toBe(1816);
		expect(ov.pace.neededPerDay).toBe(63);
		expect(ov.pace.perDayLately).toBe(79);
		expect(ov.pace.perShift).toBeGreaterThan(0);
		expect(ov.pace.shiftsNeeded).toBeGreaterThan(0);

		// Volunteers breakdown matches mockup groups
		expect(ov.volunteers.total).toBe(96);
		expect(ov.volunteers.engaged).toBe(66);
		expect(ov.volunteers.aboutTo).toBe(21);
		expect(ov.volunteers.askAgain).toBe(6);
		expect(ov.volunteers.resting).toBe(3);

		// What is known of the collected signatures adds up to the headline
		expect(ov.collected).toMatchObject({ total: 684, verified: 374, notValid: 22, toCheck: 288 });
		expect(ov.collected.pieces.reduce((n, p) => n + p.n, 0)).toBe(ov.totals.collected);

		// Next seven days coverage
		expect(ov.week.days).toHaveLength(7);
		expect(ov.week.days[0].label).toBe('Thursday, Jan 14');
		expect(ov.week.days[6].label).toBe('Wednesday, Jan 20');
		expect(ov.week.withSomeone + ov.week.open).toBe(ov.week.shifts);
		expect(ov.week.shifts).toBeGreaterThan(0);

		// Server-rendered SVG, readout, history start day, last 7 days, accessible table, and quiet spreadsheet goal note
		const html = draw(ov);
		const text = stripTags(html);

		expect(html).toContain('<svg');
		expect(html).toMatch(/class="collected-path\b/);
		expect(html).toMatch(/class="pace-line\b/);
		expect(html).toMatch(/class="recent-band\b/);
		expect(html).toMatch(/<table class="camp-table\b/);
		expect(html).toMatch(/<details class="camp-details\b/);
		expect(html).not.toMatch(/<details class="goal-details\b/);
		expect(html).not.toContain('action="/next/save?/goal"');

		expect(text).toContain('684 of 2,500 collected (unverified)');
		expect(text).toContain('240 behind an even pace.');
		expect(text).toContain('374 verified by the signature checker.');
		expect(text).not.toContain('History starts on Wednesday, January 6.');
		expect(text).toContain('Show the Numbers');
		expect(text).toContain('Last 7 days');
		expect(text).toContain('96 Volunteers');
		expect(text).toContain('684 Signatures Collected');
		expect(text).toContain('Next Seven Days:');
		expect(text).toContain('Thursday, Jan 14');
		expect(text).not.toContain('Edit the Goal');
		expect(text).toContain('The goal and deadline come from the Home tab of the spreadsheet.');
		expect(text).not.toContain('—');
	});

	it('reports missing numbers in words instead of 0 when records do not exist', async () => {
		const db = await testDb();
		const [org] = await db
			.insert(schema.org)
			.values({
				name: 'Fresh Campaign',
				time_zone: 'America/New_York',
				mode: 'synced',
				workbook_id: 'fresh-wb',
				petition_on: true,
				slug: 'fresh-campaign'
			})
			.returning();

		const ov = await overviewPage(db, org);

		expect(ov.totals.verified).toBeNull();
		expect(ov.totals.collected).toBeNull();
		expect(ov.totals.reported).toBeNull();
		expect(ov.totals.verifiedMissing).toBe('Nobody has entered a signature checker’s result yet.');
		expect(ov.history.points).toEqual([]);
		expect(ov.history.startDate).toBeNull();
		expect(ov.pace.perDayLately).toBeNull();
		expect(ov.pace.neededPerDay).toBeNull();
		expect(ov.goal.signatures).toBeNull();

		const html = draw(ov);
		const text = stripTags(html);

		expect(text).toContain('Nobody has entered a signature checker’s result yet.');
		expect(text).toContain('No signature goal is set yet.');
		expect(text).toContain('No volunteers yet.');
		expect(text).toContain('No signatures have been counted yet.');
		expect(text).toContain('No shifts are scheduled in the next seven days.');
		expect(html).not.toContain('<path class="collected-path"');
	});

	it('draws no daily graph when a count has no date, and explains why', async () => {
		const db = await testDb();
		const [org] = await db
			.insert(schema.org)
			.values({
				name: 'Undated Campaign',
				time_zone: 'America/New_York',
				mode: 'synced',
				workbook_id: 'undated-wb',
				petition_on: true,
				slug: 'undated-campaign'
			})
			.returning();

		await forOrg(db, org.id).insert(schema.count_source, {
			source_key: 'home:online',
			source_row: 2,
			source: 'Online',
			with_circulator: 0,
			in_field_hands: 0,
			validated: 150,
			as_of: null
		});

		const ov = await overviewPage(db, org);
		expect(ov.totals.collected).toBe(150);
		expect(ov.totals.verified).toBeNull();
		expect(ov.history.points).toEqual([]);
		expect(ov.history.undatedNote).toContain('150 collected signatures have no date in the spreadsheet.');
	});

	it('lets Home settings win over an existing app goal and refuses goal edits while reading Home', async () => {
		expect(SAVES.goal.writes).toBe('the app only');
		expect(SAVES.goal.emails).toBe('never');

		const db = await testDb();
		const { org } = await seedNewLook(db);
		const scoped = forOrg(db, org.id);

		// Even if an older app goal row exists, Home settings win while the group reads its spreadsheet.
		await scoped.insert(schema.goal, {
			signatures: 9999,
			by_date: '2027-03-01',
			weekly_signatures: null,
			overdue_days: null
		});
		await scoped.insert(schema.home_setting, {
			source_key: 'home:settings',
			source_row: 2,
			goal: 2000,
			deadline: '2027-02-10',
			weekly_goal: 300,
			campaign_start: '2026-12-28',
			campaign_end: '2027-02-10',
			overdue_days: 7
		});

		const ov = await overviewPage(db, org);
		expect(ov.goal.signatures).toBe(2000);
		expect(ov.goal.deadline).toBe('2027-02-10');
		expect(ov.goal.source).toBe('workbook');
		expect(ov.goalFromSpreadsheet).toBe(true);
		expect(ov.canEditGoal).toBe(false);

		const html = draw(ov);
		expect(html).not.toContain('Edit the Goal');
		expect(html).not.toContain('Saved in the app only');
		expect(stripTags(html)).toContain('The goal and deadline come from the Home tab of the spreadsheet.');

		const saveGoal = RUNS.goal!;
		const refused = await saveGoal(
			{ db, org, by: 'maya@example.org', now: TRIAL_NOW },
			formDataOf({ goal: '2500', deadline: '2027-02-12' })
		);
		expect(refused).toEqual({
			ok: false,
			why: 'Not saved. The goal and deadline come from the Home tab of the spreadsheet.'
		});
		expect(await scoped.select(schema.sheet_write)).toHaveLength(0);

		// Once the group moves off the spreadsheet, editing the goal works again and the app goal wins.
		const [movedOrg] = await db
			.update(schema.org)
			.set({ mode: 'moved' })
			.where(eq(schema.org.id, org.id))
			.returning();
		const movedOv = await overviewPage(db, movedOrg);
		expect(movedOv.goalFromSpreadsheet).toBe(false);
		expect(movedOv.canEditGoal).toBe(true);
		expect(movedOv.goal.signatures).toBe(9999);
		expect(movedOv.goal.source).toBe('app');
		const movedSaved = await saveGoal(
			{ db, org: movedOrg, by: 'maya@example.org', now: TRIAL_NOW },
			formDataOf({ goal: '3200', deadline: '2027-02-19' })
		);
		expect(movedSaved.ok).toBe(true);
		const afterMovedSave = await overviewPage(db, movedOrg);
		expect(afterMovedSave.goal.signatures).toBe(3200);
		expect(afterMovedSave.goal.deadline).toBe('2027-02-19');
	});

	it('allows goal and deadline edits with Undo for a group with no Home settings', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const scoped = forOrg(db, org.id);

		const beforeSave = await overviewPage(db, org);
		expect(beforeSave.goalFromSpreadsheet).toBe(false);
		expect(beforeSave.canEditGoal).toBe(true);
		const beforeHtml = draw(beforeSave);
		expect(beforeHtml).toMatch(/<details class="goal-details\b/);
		expect(beforeHtml).toContain('action="/next/save?/goal"');
		// Without JavaScript, the submit button must stay enabled so the form works natively.
		expect(beforeHtml).toMatch(/<button class="key next-primary[^"]*" aria-busy="false">[\s\S]*?Save the Goal<\/button>/);
		expect(beforeHtml).not.toContain('Saved in the app only');

		const saveGoal = RUNS.goal!;
		expect(saveGoal).toBeDefined();

		// Validation refusals
		const badNum = await saveGoal(
			{ db, org, by: 'maya@example.org', now: TRIAL_NOW },
			formDataOf({ goal: '0', deadline: '2027-02-12' })
		);
		expect(badNum.ok).toBe(false);

		const pastDeadline = await saveGoal(
			{ db, org, by: 'maya@example.org', now: TRIAL_NOW },
			formDataOf({ goal: '2500', deadline: '2027-01-10' })
		);
		expect(pastDeadline.ok).toBe(false);

		// Valid save
		const saved = await saveGoal(
			{ db, org, by: 'maya@example.org', now: TRIAL_NOW },
			formDataOf({ goal: '2,500', deadline: '2027-02-12' })
		);
		expect(saved.ok).toBe(true);
		if (!saved.ok) return;
		expect(saved.words).toBe('Saved in the app. The goal is 2,500 signatures by Friday, February 12.');
		expect(saved.change).toBeTruthy();

		// Never writes to workbook (Home data holds formulas)
		const queued = await scoped.select(schema.sheet_write);
		expect(queued).toHaveLength(0);

		const afterSave = await overviewPage(db, org);
		expect(afterSave.goal.signatures).toBe(2500);
		expect(afterSave.goal.deadline).toBe('2027-02-12');
		expect(afterSave.goal.source).toBe('app');

		// Idempotency: saving identical values again does not create a second change line
		const again = await saveGoal(
			{ db, org, by: 'maya@example.org', now: TRIAL_NOW },
			formDataOf({ goal: '2500', deadline: '2027-02-12' })
		);
		expect(again.ok).toBe(true);
		if (again.ok) expect(again.change).toBeUndefined();

		// Update to a second goal, then undo back to 2,500, then undo back to no goal
		const updated = await saveGoal(
			{ db, org, by: 'maya@example.org', now: TRIAL_NOW },
			formDataOf({ goal: '3000', deadline: '2027-02-19' })
		);
		expect(updated.ok).toBe(true);
		if (!updated.ok || !updated.change) return;

		const undoneUpdate = await runNextUndo(db, org, 'maya@example.org', TRIAL_NOW, updated.change);
		expect(undoneUpdate.ok).toBe(true);
		const [goalAfterFirstUndo] = await scoped.select(schema.goal);
		expect(goalAfterFirstUndo?.signatures).toBe(2500);
		expect(goalAfterFirstUndo?.by_date).toBe('2027-02-12');

		const undoneInsert = await runNextUndo(db, org, 'maya@example.org', TRIAL_NOW, saved.change!);
		expect(undoneInsert.ok).toBe(true);
		const goalsAfterSecondUndo = await scoped.select(schema.goal);
		expect(goalsAfterSecondUndo).toHaveLength(0);

		const backToEmpty = await overviewPage(db, org);
		expect(backToEmpty.goal.signatures).toBeNull();
		expect(backToEmpty.goal.source).toBe('none');

		// Mirror (read-only) refuses goal edits
		const [mirrorOrg] = await db
			.update(schema.org)
			.set({ mode: 'mirror' })
			.where(eq(schema.org.id, org.id))
			.returning();
		const refused = await saveGoal(
			{ db, org: mirrorOrg, by: 'maya@example.org', now: TRIAL_NOW },
			formDataOf({ goal: '2500', deadline: '2027-02-12' })
		);
		expect(refused.ok).toBe(false);
	});

	it('uses no banned pronouns in any heading or button across populated and empty states', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const populated = await overviewPage(db, org);

		await forOrg(db, org.id).insert(schema.goal, {
			signatures: 2500,
			by_date: '2027-02-12',
			weekly_signatures: null,
			overdue_days: null
		});
		const withGoal = await overviewPage(db, org);

		const [emptyOrg] = await db
			.insert(schema.org)
			.values({
				name: 'Empty Campaign',
				time_zone: 'America/New_York',
				mode: 'moved',
				petition_on: true,
				slug: 'empty-campaign'
			})
			.returning();
		const empty = await overviewPage(db, emptyOrg);

		for (const sample of [populated, withGoal, empty]) {
			const html = draw(sample);
			const headings = extractMatches(html, /<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi);
			const buttons = [
				...extractMatches(html, /<button[^>]*>([\s\S]*?)<\/button>/gi),
				...extractMatches(html, /<summary[^>]*>([\s\S]*?)<\/summary>/gi)
			];
			expect(headings.length + buttons.length).toBeGreaterThan(0);
			for (const h of headings) expect(h, `heading: ${h}`).not.toMatch(BANNED);
			for (const b of buttons) expect(b, `button: ${b}`).not.toMatch(BANNED);
		}
	});

	it('places bar labels in 1 row, 2 rows when crowded, or list mode on phones', () => {
		const roomy = packOneRow(
			[
				{ w: 90, mid: 80, half: 60 },
				{ w: 90, mid: 260, half: 60 }
			],
			400
		);
		expect(roomy).not.toBeNull();
		expect(roomy!).toHaveLength(2);

		const oneRow = placeBarLabels(
			[
				{ w: 90, mid: 80, half: 60 },
				{ w: 90, mid: 260, half: 60 }
			],
			400
		);
		expect(oneRow.mode).toBe('placed');
		expect(oneRow.rows).toBe(1);

		// Tight cluster on the right edge forces a 2-row layout so ticks stay over their pieces.
		const twoRow = placeBarLabels(
			[
				{ w: 100, mid: 140, half: 140 },
				{ w: 160, mid: 330, half: 45 },
				{ w: 130, mid: 388, half: 12 },
				{ w: 180, mid: 405, half: 6 }
			],
			415
		);
		expect(twoRow.mode).toBe('placed');
		expect(twoRow.rows).toBe(2);

		const phone = placeBarLabels([{ w: 90, mid: 80, half: 60 }], 360, { isPhone: true });
		expect(phone.mode).toBe('list');
	});
});
