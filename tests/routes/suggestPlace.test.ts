import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook, PLACES_HEADERS, withPlaces } from '../fixtures/workbook';
import { controls } from '../helpers/html';
import { eventFor, outcome } from '../helpers/event';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken } from '../../src/lib/server/app/tokens';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as own from '../../src/routes/(public)/v/[token]/+page.server';
import ownPage from '../../src/routes/(public)/v/[token]/+page.svelte';
import * as suggest from '../../src/routes/(public)/v/[token]/suggest/+page.server';
import suggestPage from '../../src/routes/(public)/v/[token]/suggest/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
const AVERY = 'email:avery@example.org';

let db: Db;
let orgId: string;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-12-14T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	const wb = withPlaces(makeWorkbook(), [...PLACES_HEADERS, 'Start time', 'End time']);
	orgId = await seededGroup(db, wb);
	await db.update(schema.org).set({ mode: 'synced', workbook_id: 'wb-test-suggest' }).where(eq(schema.org.id, orgId));
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const ev = (token: string, path: string, form?: Record<string, string | string[]>) =>
	eventFor(db, orgId, { params: { token }, path, form, signedOut: true });

describe('suggest a place and time route', () => {
	test('renders on the server without JavaScript and prefills ?date=', async () => {
		const token = await personToken(db, orgId, AVERY);
		const data = await suggest.load((await ev(token, `/v/${token}/suggest?date=2026-12-19`)) as never);
		const out = render(suggestPage as never, { props: { data, form: null } as never });

		expect(out.body).toContain('Suggest a place and time');
		expect(out.body).toContain('name="name"');
		expect(out.body).toContain('value="location"');
		expect(out.body).toContain('value="event"');
		expect(out.body).toContain('name="address"');
		expect(out.body).toContain('name="ward"');
		expect(out.body).toContain('Ward 8');
		expect(out.body).toContain('Not sure');
		expect(out.body).toContain('name="days"');
		expect(out.body).toContain('value="All days"');
		expect(out.body).toContain('name="eventDate"');
		expect(out.body).toContain('name="goDate"');
		expect(out.body).toContain('value="2026-12-19"');
		expect(out.body).toContain('name="from"');
		expect(out.body).toContain('7:00 AM');
		expect(out.body).toContain('name="to"');
		expect(out.body).toContain('name="note"');
		expect(out.body).toContain('method="POST"');
		expect(out.body).not.toContain('—');
	});

	test('submitting a regular spot queues a Places Suggested append and redirects to thanks', async () => {
		const token = await personToken(db, orgId, AVERY);
		const res = await outcome(async () =>
			suggest.actions.default(
				(await ev(token, `/v/${token}/suggest`, {
					name: 'Corner Diner',
					kind: 'location',
					address: '45 Pine St',
					ward: 'Ward 4',
					days: ['Tue', 'Thu'],
					goDate: '2026-12-17',
					from: '8:00 AM',
					to: '11:00 AM',
					note: 'Morning commuters pass by'
				})) as never
			)
		);
		const thrown = res.thrown as { status: number; location: string };
		expect(thrown.status).toBe(303);
		expect(thrown.location).toBe(`/v/${token}/suggest?thanks=1`);

		const writes = await db.select().from(schema.sheet_write).where(eq(schema.sheet_write.tab, 'Places'));
		expect(writes).toHaveLength(1);
		expect(writes[0].kind).toBe('append');
		expect(writes[0].cells).toEqual({
			Name: 'Corner Diner',
			Type: 'Location',
			Status: 'Suggested',
			Area: 'Ward 4',
			Address: '45 Pine St',
			'Days (locations)': 'Tue, Thu',
			'Start time': '8:00 AM',
			'End time': '11:00 AM',
			Notes: 'Suggested by Avery on Mon, Dec 14 for Thu, Dec 17, 8:00 AM\u201311:00 AM. Note: Morning commuters pass by'
		});
	});

	test('All days, sent without JavaScript, writes every day to Places', async () => {
		const token = await personToken(db, orgId, AVERY);
		const res = await outcome(async () =>
			suggest.actions.default(
				(await ev(token, `/v/${token}/suggest`, {
					name: 'Corner Diner',
					kind: 'location',
					address: '45 Pine St',
					ward: 'Ward 4',
					days: ['All days'],
					goDate: '2026-12-17',
					from: '8:00 AM',
					to: '11:00 AM'
				})) as never
			)
		);
		expect((res.thrown as { status: number }).status).toBe(303);
		const writes = await db.select().from(schema.sheet_write).where(eq(schema.sheet_write.tab, 'Places'));
		expect(writes.at(-1)?.cells).toMatchObject({ 'Days (locations)': 'Mon, Tue, Wed, Thu, Fri, Sat, Sun' });
	});

	test('validation errors return 400 and keep typed inputs', async () => {
		const token = await personToken(db, orgId, AVERY);
		const res = await outcome(async () =>
			suggest.actions.default(
				(await ev(token, `/v/${token}/suggest`, {
					name: '',
					kind: 'location',
					goDate: '2026-12-19',
					from: '2:00 PM',
					to: '1:00 PM'
				})) as never
			)
		);
		const ret = res.returned as { status: number; data: { errors: Record<string, string>; typed: { goDate: string } } };
		expect(ret.status).toBe(400);
		expect(ret.data.errors.name).toBeTruthy();
		expect(ret.data.errors.times).toBeTruthy();
		expect(ret.data.typed.goDate).toBe('2026-12-19');
		expect(await db.select().from(schema.sheet_write).where(eq(schema.sheet_write.tab, 'Places'))).toHaveLength(0);
	});

	test('thanks view shows Dennis copy and back link to volunteer page', async () => {
		const token = await personToken(db, orgId, AVERY);
		const data = await suggest.load((await ev(token, `/v/${token}/suggest?thanks=1`)) as never);
		const out = render(suggestPage as never, { props: { data, form: null } as never });
		expect(out.body).toContain('Thanks. Dennis will look at it and get back to you.');
		expect(out.body).toContain(`href="/v/${token}"`);
		expect(out.body).toContain(`href="/v/${token}/suggest"`);
	});

	test('group without a workbook shows the form, says so plainly, and saves nothing', async () => {
		await moveOver(db, orgId, new Date());
		await db.update(schema.org).set({ workbook_id: null }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, AVERY);

		const data = await suggest.load((await ev(token, `/v/${token}/suggest`)) as never);
		const out = render(suggestPage as never, { props: { data, form: null } as never });
		expect(out.body).toContain('no workbook');
		expect(out.body).toContain('name="name"');

		const res = await outcome(async () =>
			suggest.actions.default(
				(await ev(token, `/v/${token}/suggest`, {
					name: 'Moved Cafe',
					kind: 'location',
					goDate: '2026-12-19'
				})) as never
			)
		);
		const ret = res.returned as { status: number; data: { noWorkbookNotice: string } };
		expect(ret.status).toBe(403);
		expect(ret.data.noWorkbookNotice).toContain('no workbook');
		expect(await db.select().from(schema.sheet_write).where(eq(schema.sheet_write.tab, 'Places'))).toHaveLength(0);
	});

	test('volunteer page shows Suggest a place and time block after a day list and in the empty state when no shifts show', async () => {
		vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
		await db.insert(schema.shift).values({
			org_id: orgId,
			source_key: 'shift:place:example market:2025-12-05:10:00-12:00',
			source_row: 99,
			place_key: 'place:example market',
			date: '2025-12-05',
			start_time: '10:00',
			end_time: '12:00',
			spots: 2,
			open_sheet_ids: ['id-open-1']
		});
		const token = await personToken(db, orgId, AVERY);

		// With open shifts showing on a selected day: bounded secondary block with heading, sentence, and ?date= button.
		const withShifts = await own.load((await ev(token, `/v/${token}?day=2025-12-05`)) as never);
		const withShiftsHtml = render(ownPage as never, { props: { data: withShifts, form: null } as never }).body;
		expect(withShiftsHtml).toContain('None of these work?');
		expect(withShiftsHtml).toContain('Suggest a place and time. Dennis will look at it and get back to you.');
		const dayLinks = controls(withShiftsHtml).filter((c) => c.text === 'Suggest a place and time');
		expect(dayLinks.length).toBeGreaterThanOrEqual(1);
		for (const link of dayLinks) {
			expect(link.attrs.href).toBe(`/v/${token}/suggest?date=2025-12-05`);
			expect(link.attrs.class).toContain('key-action');
			expect(link.attrs.class).not.toContain('key-primary');
		}

		// A selected day with no open shifts (Avery is already booked on 2025-12-04) promotes Suggest to primary when nothing else is primary.
		const noOpenOnDay = await own.load((await ev(token, `/v/${token}?day=2025-12-04`)) as never);
		const noOpenHtml = render(ownPage as never, { props: { data: noOpenOnDay, form: null } as never }).body;
		const noOpenLinks = controls(noOpenHtml).filter((c) => c.text === 'Suggest a place and time');
		expect(noOpenLinks.length).toBeGreaterThanOrEqual(1);
		for (const link of noOpenLinks) {
			expect(link.attrs.href).toBe(`/v/${token}/suggest?date=2025-12-04`);
			expect(link.attrs.class).toContain('key-primary');
		}

		// Remove all shifts so no days or shifts show: one empty-state Suggest button appears without ?date=.
		await db.delete(schema.booking);
		await db.delete(schema.shift);
		const emptyData = await own.load((await ev(token, `/v/${token}`)) as never);
		const emptyHtml = render(ownPage as never, { props: { data: emptyData, form: null } as never }).body;
		expect(emptyHtml).toContain('No open shifts right now');
		expect(emptyHtml).toContain('Suggest a place and time. Dennis will look at it and get back to you.');
		const emptyLinks = controls(emptyHtml).filter((c) => c.text === 'Suggest a place and time');
		expect(emptyLinks).toHaveLength(1);
		expect(emptyLinks[0].attrs.href).toBe(`/v/${token}/suggest`);
		expect(emptyLinks[0].attrs.class).toContain('key-primary');
	});
});
