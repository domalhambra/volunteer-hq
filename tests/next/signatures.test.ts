import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/next/signatures'),
		data: {
			choices: {
				runners: [{ key: 'trial:rosa', name: 'Rosa Zimmer' }],
				team: [
					{ email: 'maya@example.org', name: 'Maya Ellison' },
					{ email: 'omar@example.org', name: 'Omar Haddad' }
				],
				spots: ['the campaign office'],
				today: '2027-01-14'
			}
		},
		state: {}
	}
}));

import { testDb } from '../helpers/db';
import * as schema from '../../src/lib/server/db/schema';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import { TRIAL_NOW } from '../../src/lib/server/next/clock';
import { todayPage } from '../../src/lib/server/next/today';
import { signaturesPage } from '../../src/lib/server/next/signatures';
import type { Choices } from '../../src/lib/next/saves';
import type { SignaturesPageData } from '../../src/lib/next/signatures/types';
import SignaturesPage from '../../src/routes/(next)/next/signatures/+page.svelte';
import Totals from '../../src/lib/next/today/Totals.svelte';

const DEFAULT_CHOICES: Choices = {
	runners: [{ key: 'trial:rosa', name: 'Rosa Zimmer' }],
	team: [
		{ email: 'maya@example.org', name: 'Maya Ellison' },
		{ email: 'omar@example.org', name: 'Omar Haddad' }
	],
	spots: ['the campaign office'],
	today: '2027-01-14'
};

const draw = (signatures: SignaturesPageData, choices: Choices = DEFAULT_CHOICES) =>
	render(SignaturesPage as never, { props: { data: { signatures, choices } } as never }).body;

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

async function createMinimalOrg(db: Awaited<ReturnType<typeof testDb>>, slug: string) {
	const [org] = await db
		.insert(schema.org)
		.values({
			name: 'Test Campaign',
			time_zone: 'America/New_York',
			mode: 'synced',
			workbook_id: `wb-${slug}`,
			last_matched_at: TRIAL_NOW,
			petition_on: true,
			slug,
			drop_spots: [{ name: 'the campaign office', taker: 'maya@example.org' }]
		})
		.returning();
	await db.insert(schema.member).values([
		{ org_id: org.id, email: 'maya@example.org', role: 'organizer', name: 'Maya Ellison' },
		{ org_id: org.id, email: 'omar@example.org', role: 'organizer', name: 'Omar Haddad' }
	]);
	return org;
}

describe('Signatures (/next/signatures) and Runners', () => {
	const prevDev = process.env.VHQ_DEV;
	beforeEach(() => {
		process.env.VHQ_DEV = 'newlook';
	});
	afterEach(() => {
		if (prevDev === undefined) delete process.env.VHQ_DEV;
		else process.env.VHQ_DEV = prevDev;
	});

	it('matches Today’s Checklist totals to the last signature and its bar pieces sum to Reported', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);

		const [today, sigs] = await Promise.all([todayPage(db, org, null), signaturesPage(db, org)]);

		const todayReported = today.totals.find((t) => t.label === 'Reported')?.n;
		const todayCounted = today.totals.find((t) => t.label === 'Counted')?.n;
		const todayVerified = today.totals.find((t) => t.label === 'Verified')?.n;

		expect(sigs.totals.reported).toBe(todayReported);
		expect(sigs.totals.counted).toBe(todayCounted);
		expect(sigs.totals.verified).toBe(todayVerified);

		// Bar pieces add up to Reported (+ extra, which is 0 on clean data).
		const pieceSum = sigs.pieces.reduce((sum, p) => sum + p.n, 0);
		expect(pieceSum).toBe(sigs.totals.reported + sigs.extra);

		const pieceByKey = new Map(sigs.pieces.map((p) => [p.key, p.n]));
		expect(
			(pieceByKey.get('verified') ?? 0) +
				(pieceByKey.get('notValid') ?? 0) +
				(pieceByKey.get('toCheck') ?? 0)
		).toBe(sigs.totals.counted);

		// Every piece's behind list sums to that piece.
		expect(sigs.behind.missing.rows.reduce((s, r) => s + r.n, sigs.behind.missing.before)).toBe(
			pieceByKey.get('missing')
		);
		expect(sigs.behind.toCount.rows.reduce((s, r) => s + r.n, sigs.behind.toCount.before)).toBe(
			pieceByKey.get('toCount')
		);
		expect(sigs.behind.toPickUp.rows.reduce((s, r) => s + r.n, sigs.behind.toPickUp.before)).toBe(
			pieceByKey.get('toPickUp')
		);
		expect(sigs.checker.totals.verified).toBe(pieceByKey.get('verified'));
		expect(sigs.checker.totals.notValid).toBe(pieceByKey.get('notValid'));
		expect(sigs.checker.unchecked).toBe(pieceByKey.get('toCheck'));

		// Records footer totals match Today's Checklist.
		expect(sigs.records.totalReported).toBe(todayReported);
		expect(sigs.records.totalCounted).toBe(todayCounted);
	});

	it('never double-counts when one stack of sheets covers several shifts', async () => {
		const db = await testDb();
		const org = await createMinimalOrg(db, 'shared-stack');

		await db.insert(schema.place).values({
			org_id: org.id,
			source_key: 'place:p1',
			source_row: 2,
			name: 'Oak Plaza',
			area: 'Ward 2',
			quadrant: 'NW',
			send_volunteers: true
		});
		await db.insert(schema.person).values({
			org_id: org.id,
			source_key: 'trial:alex',
			source_row: 2,
			sheet_id: 'P0001',
			name: 'Alex Morgan',
			status: 'Onboard Call Done, Send Welcome',
			can_run_sheets: false
		});
		await db.insert(schema.shift).values([
			{
				org_id: org.id,
				source_key: 'sh1',
				source_row: 2,
				place_key: 'place:p1',
				date: '2027-01-11',
				start_time: '10:00',
				end_time: '12:00',
				spots: 1
			},
			{
				org_id: org.id,
				source_key: 'sh2',
				source_row: 3,
				place_key: 'place:p1',
				date: '2027-01-12',
				start_time: '14:00',
				end_time: '16:00',
				spots: 1
			}
		]);
		// Both shifts share stack S0001.
		await db.insert(schema.booking).values([
			{
				org_id: org.id,
				source_key: 'b1',
				source_row: 2,
				sheet_id: 'SH0001',
				person_key: 'trial:alex',
				shift_key: 'sh1',
				state: 'confirmed',
				with_circulator: 30,
				attendance: 'showed',
				stack_sheet_id: 'S0001',
				source: 'workbook'
			},
			{
				org_id: org.id,
				source_key: 'b2',
				source_row: 3,
				sheet_id: 'SH0002',
				person_key: 'trial:alex',
				shift_key: 'sh2',
				state: 'confirmed',
				with_circulator: 25,
				attendance: 'showed',
				stack_sheet_id: 'S0001',
				source: 'workbook'
			}
		]);
		await db.insert(schema.sheet_request).values({
			org_id: org.id,
			source_key: 'sheetlog:S0001',
			source_row: 2,
			sheet_id: 'S0001',
			person_key: 'trial:alex',
			volunteer: 'Alex Morgan',
			sheets_needed: 10,
			who_delivers: 'Omar Haddad',
			delivered: true,
			who_picks_up: 'Omar Haddad'
		});
		await db.insert(schema.handoff).values({
			org_id: org.id,
			source_key: 'sheetlog:S0001:back',
			source_row: 2,
			person_key: 'trial:alex',
			date: '2027-01-13',
			what_happened: 'Filled sheets picked up',
			volunteer: 'Alex Morgan',
			handed_by_or_to: 'Omar Haddad',
			sheets: 10,
			signatures: 50
		});

		const [today, sigs] = await Promise.all([todayPage(db, org, null), signaturesPage(db, org)]);

		// 30 + 25 = 55 reported; 50 counted ONCE (not 100); 5 missing.
		expect(sigs.totals.reported).toBe(55);
		expect(sigs.totals.counted).toBe(50);
		expect(sigs.totals.reported).toBe(today.totals.find((t) => t.label === 'Reported')?.n);
		expect(sigs.totals.counted).toBe(today.totals.find((t) => t.label === 'Counted')?.n);
		expect(sigs.extra).toBe(0);

		const pieceByKey = new Map(sigs.pieces.map((p) => [p.key, p.n]));
		expect(pieceByKey.get('toCheck')).toBe(50);
		expect(pieceByKey.get('missing')).toBe(5);
		expect(sigs.pieces.reduce((sum, p) => sum + p.n, 0)).toBe(55);

		// Missing behind list has 1 combined stack row (5 missing), never duplicated.
		expect(sigs.behind.missing.rows).toHaveLength(1);
		expect(sigs.behind.missing.rows[0].reported).toBe(55);
		expect(sigs.behind.missing.rows[0].counted).toBe(50);
		expect(sigs.behind.missing.rows[0].n).toBe(5);

		// Shift records show both shifts, count the shared stack once, and total to 55 / 50.
		expect(sigs.records.rows).toHaveLength(2);
		expect(sigs.records.rows.filter((r) => r.counted !== null)).toHaveLength(1);
		expect(sigs.records.rows.every((r) => r.isCounted)).toBe(true);
		expect(sigs.records.rows.every((r) => r.sharedStackNote !== null)).toBe(true);
		expect(sigs.records.totalReported).toBe(55);
		expect(sigs.records.totalCounted).toBe(50);
	});

	it('states in words when more signatures were counted than reported', async () => {
		const db = await testDb();
		const org = await createMinimalOrg(db, 'extra-counted');

		await db.insert(schema.place).values({
			org_id: org.id,
			source_key: 'place:p1',
			source_row: 2,
			name: 'Cedar Park',
			area: 'Ward 4',
			send_volunteers: true
		});
		await db.insert(schema.person).values({
			org_id: org.id,
			source_key: 'trial:sam',
			source_row: 2,
			sheet_id: 'P0001',
			name: 'Sam Rivera',
			status: 'Onboard Call Done, Send Welcome',
			can_run_sheets: false
		});
		await db.insert(schema.shift).values({
			org_id: org.id,
			source_key: 'sh1',
			source_row: 2,
			place_key: 'place:p1',
			date: '2027-01-12',
			start_time: '10:00',
			end_time: '12:00',
			spots: 1
		});
		await db.insert(schema.booking).values({
			org_id: org.id,
			source_key: 'b1',
			source_row: 2,
			sheet_id: 'SH0001',
			person_key: 'trial:sam',
			shift_key: 'sh1',
			state: 'confirmed',
			with_circulator: 20,
			attendance: 'showed',
			stack_sheet_id: 'S0001',
			source: 'workbook'
		});
		await db.insert(schema.sheet_request).values({
			org_id: org.id,
			source_key: 'sheetlog:S0001',
			source_row: 2,
			sheet_id: 'S0001',
			person_key: 'trial:sam',
			volunteer: 'Sam Rivera',
			sheets_needed: 10,
			delivered: true
		});
		await db.insert(schema.handoff).values({
			org_id: org.id,
			source_key: 'sheetlog:S0001:back',
			source_row: 2,
			person_key: 'trial:sam',
			date: '2027-01-13',
			what_happened: 'Filled sheets dropped off',
			volunteer: 'Sam Rivera',
			sheets: 10,
			signatures: 27
		});

		const sigs = await signaturesPage(db, org);
		expect(sigs.totals.reported).toBe(20);
		expect(sigs.totals.counted).toBe(27);
		expect(sigs.extra).toBe(7);
		expect(sigs.extraWords).toBe('7 more signatures were counted than reported.');
		expect(sigs.reportedToCountedWhy).toContain('Counted is 7 higher than Reported');
		expect(sigs.pieces.reduce((s, p) => s + p.n, 0)).toBe(27);

		const html = draw(sigs);
		expect(stripTags(html)).toContain('7 more signatures were counted than reported.');
	});

	it('updates Totals.svelte See the List links to ?list=reported|counted|verified', () => {
		const { body } = render(Totals as never, {
			props: {
				totals: [
					{ label: 'Reported', n: 1599, note: 'What Volunteers Reported' },
					{ label: 'Counted', n: 999, note: 'What the Campaign Counted by Hand' },
					{ label: 'Verified', n: 675, note: 'What the Signature Checker Verified' }
				]
			} as never
		});
		expect(body).toContain('href="/next/signatures?list=reported#sigs-records"');
		expect(body).toContain('href="/next/signatures?list=counted#sigs-records"');
		expect(body).toContain('href="/next/signatures?list=verified#sigs-checks"');
	});

	it('renders Sheets to Pick Up (with no-report rows excluded from total), Volunteers Collecting Next, Do Next, Checker Results (no names), Shift Records (with recorder), and Runners', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);

		const sigs = await signaturesPage(db, org, { list: 'counted', piece: 'toPickUp' });
		const html = draw(sigs);
		const text = stripTags(html);

		// Difference sentences are present and in plain comparative words.
		expect(text).toContain(sigs.reportedToCountedWhy);
		expect(text).toContain(sigs.countedToVerifiedWhy);
		expect(sigs.reportedToCountedWhy).toContain('Counted is 593 less than Reported:');
		expect(sigs.countedToVerifiedWhy).toContain('Verified is 310 less than Counted:');
		expect(text).not.toContain('Recorded by Workbook');

		// Open bar piece renders on SSR without JavaScript.
		expect(html).toContain('id="sigs-behind"');
		expect(text).toContain('to Pick Up');

		// Do Next reuses TaskRow with real SaveForm endpoints.
		expect(html).toContain('class="task-row');
		expect(html).toContain('action="/next/save?/');

		// Sheets to Pick Up includes people with no report yet and states they are left out of the total.
		expect(sigs.pickUpNoReportCount).toBeGreaterThan(0);
		expect(text).toContain('left out of the reported total');
		expect(text).toContain('Not reported');
		const pickUpReportedSum = sigs.pickUp.reduce((sum, r) => sum + (r.reported ?? 0), 0);
		const toPickUpPiece = sigs.pieces.find((p) => p.key === 'toPickUp')!.n;
		expect(pickUpReportedSum).toBe(toPickUpPiece);

		// Volunteers Collecting Next shows first 8 then Show N More.
		expect(sigs.collectingNext.length).toBeGreaterThan(8);
		expect(text).toContain(`Show ${sigs.collectingNext.length - 8} More`);

		// Results From the Signature Checker: listed by day, highlighted when list=verified, NO volunteer names.
		const sigsVerified = await signaturesPage(db, org, { list: 'verified' });
		const htmlVerified = draw(sigsVerified);
		const checkMatch = htmlVerified.match(/<section id="sigs-checks"[\s\S]*?<\/section>/);
		expect(checkMatch).not.toBeNull();
		const checkHtml = checkMatch![0];
		expect(checkHtml).toContain('is-asked');
		for (const row of sigsVerified.records.rows) {
			expect(checkHtml).not.toContain(row.who.name);
		}
		for (const c of sigsVerified.checker.rows) {
			expect(stripTags(checkHtml)).toContain(c.dayWords);
		}

		// Shift records show volunteer, shift, number, and who recorded the number; ?list=counted highlights Counted.
		expect(sigs.initial.filter).toBe('counted');
		expect(text).toContain('Recorded by');

		// Runners section includes volunteers marked as runners and team organizers, with holding / due / tasks.
		expect(sigs.runners.length).toBeGreaterThan(0);
		expect(sigs.runners.some((r) => r.role === 'team')).toBe(true);
		expect(sigs.runners.some((r) => r.role === 'runner')).toBe(true);
		expect(sigs.runners.some((r) => r.holding.length > 0)).toBe(true);
		expect(sigs.runners.some((r) => r.tasks.length > 0)).toBe(true);
		expect(html).toContain('id="sigs-runners"');
		expect(text).toContain('Completed Sheets in Hand Now');
		expect(text).toContain('Open Tasks');
	});

	it('has no em dashes and no banned pronouns in any button or heading', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);

		for (const q of [{}, { piece: 'toPickUp' }, { piece: 'missing' }, { piece: 'verified' }, { piece: 'toCheck' }]) {
			const sigs = await signaturesPage(db, org, q);
			const html = draw(sigs);
			expect(html).not.toContain('—');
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
});
