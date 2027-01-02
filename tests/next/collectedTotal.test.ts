import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({
	page: { url: new URL('http://localhost/next/overview'), data: {}, state: {} }
}));
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { collectedOnHome, homeNumbers } from '../../src/lib/server/app/homeNumbers';
import { applyRead } from '../../src/lib/server/mirror/store';
import { overviewPage } from '../../src/lib/server/next/overview';
import { settingsPage } from '../../src/lib/server/next/settings';
import { signaturesPage } from '../../src/lib/server/next/signatures';
import { loadNextState } from '../../src/lib/server/next/state';
import { todayPage } from '../../src/lib/server/next/today';
import { readWorkbook } from '../../src/lib/workbook/read';
import OverviewPage from '../../src/routes/(next)/next/overview/+page.svelte';
import { makeWorkbook } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';

/**
 * The total on every page under `/next` against the headline on the workbook's
 * Home tab, worked out here from the made-up workbook's own cells: the counts
 * typed on Home plus Signatures counted on the Sheet log.
 */
type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const TYPED = 1000;
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];

function workbook() {
	const wb = makeWorkbook();
	wb['Home data'] = [
		['Setting', 'Value', 'Setting key', 'Source now', 'Now with circulator', 'Now in field hands', 'Now validated', 'Now as of'],
		['Signature goal', 5000, 'goal', 'Online', null, null, null, null],
		['Goal deadline', 46030, 'deadline', 'Organizer tally', null, null, TYPED, null]
	];
	return wb;
}

/** Home's headline by the workbook's rule, from its cells alone. */
function homeHeadline(wb: ReturnType<typeof makeWorkbook>): number {
	const at = (tab: string, header: string) => (wb[tab][0] as unknown[]).indexOf(header);
	const sum = (tab: string, header: string) =>
		wb[tab].slice(1).reduce<number>((n, r) => n + (Number(r[at(tab, header)]) || 0), 0);
	return (
		sum('Sheet log', 'Signatures counted') +
		sum('Home data', 'Now with circulator') +
		sum('Home data', 'Now in field hands') +
		sum('Home data', 'Now validated')
	);
}

async function read(wb: ReturnType<typeof makeWorkbook>) {
	const result = readWorkbook(wb);
	if (!result.ok) throw new Error('no read');
	await applyRead(db, orgId, result, new Date('2025-12-04T12:00:00Z'));
}

async function everyPage() {
	const org = await group();
	const [member] = await db.select().from(schema.member).where(eq(schema.member.org_id, orgId));
	const [overview, today, signatures, settings] = await Promise.all([
		overviewPage(db, org),
		todayPage(db, org, null),
		signaturesPage(db, org),
		settingsPage(db, org, member ?? { id: 'none', role: 'organizer' })
	]);
	return {
		overview,
		signatures,
		totals: {
			overview: overview.totals.collected,
			today: today.totals.find((t) => t.label === 'Counted')?.n,
			signatures: signatures.totals.counted,
			settings: settings.goal.collected
		}
	};
}
const all = (n: number) => ({ overview: n, today: n, signatures: n, settings: n });

describe('the collected total under /next equals the headline on Home', () => {
	beforeEach(async () => {
		db = await testDb();
		orgId = await seededGroup(db);
	});

	it('on every page, with a typed tally and counted sheets', async () => {
		const wb = workbook();
		await read(wb);
		const headline = homeHeadline(wb);
		expect(headline).toBeGreaterThan(TYPED);
		expect((await everyPage()).totals).toEqual(all(headline));
	});

	it('signature checker results are never added to the total, and never make the goal look reached', async () => {
		const wb = workbook();
		await read(wb);
		await forOrg(db, orgId).insert(schema.signature_batch, { date: '2025-12-01', checked: 6000, good: 5500 });
		const { totals, overview } = await everyPage();
		expect(totals).toEqual(all(homeHeadline(wb)));
		expect(overview.totals.verified).toBe(5500);
		expect(overview.pace.statusWords).not.toBe('Goal reached');
		expect(overview.pace.toGo).toBe(5000 - homeHeadline(wb));
	});

	it('reports nobody has counted are left out, though the older total adds them', async () => {
		const wb = workbook();
		await read(wb);
		await db.update(schema.booking).set({ with_circulator: 40, stack_sheet_id: null }).where(eq(schema.booking.org_id, orgId));
		expect((await homeNumbers(db, await group())).total).toBeGreaterThan(homeHeadline(wb));
		expect((await everyPage()).totals).toEqual(all(homeHeadline(wb)));
	});

	it('a Sheet log count with no handoff still counts, and a count saved in the app shows before the next read', async () => {
		const wb = workbook();
		await read(wb);
		const scoped = forOrg(db, orgId);
		const back = (await scoped.select(schema.handoff)).find((h) => h.source_key.endsWith(':back') && h.signatures !== null)!;
		await scoped.update(schema.handoff, { signatures: back.signatures! + 5 }, eq(schema.handoff.source_key, back.source_key));
		expect((await collectedOnHome(db, await group())).total).toBe(homeHeadline(wb) + 5);
		await scoped.delete(schema.handoff, eq(schema.handoff.source_key, back.source_key));
		expect((await everyPage()).totals).toEqual(all(homeHeadline(wb)));
	});

	describe('a shift reported before the Sheet log, with no row there', () => {
		const pages = async () => {
			const org = await group();
			const [state, signatures] = await Promise.all([loadNextState(db, org), signaturesPage(db, org)]);
			return { state, signatures, pickUp: signatures.pieces.find((p) => p.key === 'toPickUp')!.n };
		};
		/** Every shift loses its row; the first one on or after `day` reports 40. */
		async function oneReport(day: string) {
			await read(workbook());
			const scoped = forOrg(db, orgId);
			await db.update(schema.booking).set({ with_circulator: null, stack_sheet_id: null }).where(eq(schema.booking.org_id, orgId));
			const booking = (await scoped.select(schema.booking)).find((b) => b.state === 'confirmed' || b.state === 'booked')!;
			await scoped.update(schema.booking, { with_circulator: 40, attendance: 'showed' }, eq(schema.booking.source_key, booking.source_key));
			await scoped.update(schema.shift, { date: day }, eq(schema.shift.source_key, booking.shift_key));
			await scoped.delete(schema.sheet_request);
			await scoped.delete(schema.handoff);
			return booking;
		}

		it('has nothing to pick up, asks for nothing, and says where to check', async () => {
			const booking = await oneReport('2025-11-20');
			const { state, signatures, pickUp } = await pages();
			expect(pickUp).toBe(0);
			expect(signatures.pickUp.some((r) => r.bookingKey === booking.source_key)).toBe(false);
			expect(state.tasks.some((t) => t.task.id === `wayback_${booking.source_key}`)).toBe(false);
			// It stays on the page: in Reported, and in Shift Records with the place to check.
			expect(signatures.totals.reported).toBe(40);
			expect(signatures.records.rows.find((r) => r.bookingKey === booking.source_key)!.earlierNote).toBe(
				'Before the Sheet log: check “Organizer tally” on Home'
			);
			expect(signatures.reportedToCountedWhy).toContain('1 shift with 40 signatures reported has nothing to pick up.');
			expect(signatures.pieces.reduce((n, p) => n + p.n, 0)).toBe(signatures.totals.reported + signatures.extra);
		});

		it('is to pick up again once someone plans its way back', async () => {
			const booking = await oneReport('2025-11-20');
			await forOrg(db, orgId).insert(schema.sheet_plan, {
				booking_key: booking.source_key,
				person_key: booking.person_key,
				shift_key: booking.shift_key,
				collector: 'Sam Member',
				answered_at: new Date('2025-12-01T12:00:00Z'),
				answered_by: 'sam@example.org'
			});
			expect((await pages()).pickUp).toBe(40);
		});

		it('is to pick up when no tally is typed on Home, since its signatures are nowhere else', async () => {
			await oneReport('2025-11-20');
			await db.update(schema.count_source).set({ with_circulator: 0, in_field_hands: 0, validated: 0 }).where(eq(schema.count_source.org_id, orgId));
			expect((await pages()).pickUp).toBe(40);
		});

		it.each([
			['the day before', '2026-12-14', 0],
			['the first day', '2026-12-15', 40]
		])('the Sheet log takes over on its first day: %s', async (_, day, left) => {
			vi.useFakeTimers({ now: new Date('2026-12-20T17:00:00Z'), toFake: ['Date'] });
			try {
				await oneReport(day);
				expect((await pages()).pickUp).toBe(left);
			} finally {
				vi.useRealTimers();
			}
		});
	});

	it('a typed tally is shown as collected and not verified', async () => {
		await read(workbook());
		const { overview, signatures } = await everyPage();
		expect(overview.totals.verified).toBeNull();
		expect(signatures.totals.verified).toBeNull();
		expect(signatures.pieces.reduce((n, p) => n + p.n, 0)).toBe(signatures.totals.reported + signatures.extra);
		const text = render(OverviewPage as never, { props: { data: { overview } } as never })
			.body.replace(/<!--[\s\S]*?-->|<[^>]*>/g, ' ')
			.replace(/\s+/g, ' ');
		expect(text).toContain('of 5,000 collected (unverified)');
		expect(text).not.toContain('of 5,000 verified');
	});
});
