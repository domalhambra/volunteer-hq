import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/next/as'),
		data: {},
		state: {}
	}
}));

import { testDb } from '../helpers/db';
import { setDb } from '../../src/lib/server/db/client';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import { TRIAL_NOW } from '../../src/lib/server/next/clock';
import {
	asNewcomerPreview,
	asPickerData,
	asVolunteerPreview,
	asVolunteerSubPreview,
	safeBackHref
} from '../../src/lib/server/next/as';
import { profilePage } from '../../src/lib/server/next/people';
import { loadProfileEdit } from '../../src/lib/server/next/profileEdit';
import AsPickerPage from '../../src/routes/(next)/next/as/+page.svelte';
import AsPreviewPage from '../../src/routes/(next)/next/as/[key]/+page.svelte';
import AsSubPreviewPage from '../../src/routes/(next)/next/as/[key]/[sub]/+page.svelte';
import { actions as previewActions } from '../../src/routes/(next)/next/as/[key]/+page.server';
import { actions as subPreviewActions } from '../../src/routes/(next)/next/as/[key]/[sub]/+page.server';
import ProfilePage from '../../src/routes/(next)/next/people/[key]/+page.svelte';

/** Extracts every form `action` and button `formaction` from SSR HTML and resolves each against `pageUrl`. */
function resolvedFormTargets(html: string, pageUrl: string): { attr: string; method: string; raw: string; resolved: URL }[] {
	const out: { attr: string; method: string; raw: string; resolved: URL }[] = [];
	for (const m of html.matchAll(/<form\b([^>]*)>/gi)) {
		const attrs = m[1] ?? '';
		const act = /\baction\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? '';
		const method = (/\bmethod\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? 'GET').toUpperCase();
		out.push({ attr: 'action', method, raw: act, resolved: new URL(act || pageUrl, pageUrl) });
	}
	for (const m of html.matchAll(/\bformaction\s*=\s*"([^"]*)"/gi)) {
		const raw = m[1] ?? '';
		out.push({ attr: 'formaction', method: 'POST', raw, resolved: new URL(raw || pageUrl, pageUrl) });
	}
	return out;
}

/** Asserts that no form or submit button can reach any real action route even with JavaScript disabled. */
function assertNoRealActionReachable(html: string, pageUrl: string, label: string) {
	const targets = resolvedFormTargets(html, pageUrl);
	expect(targets.length, `${label}: expected forms to verify`).toBeGreaterThan(0);
	for (const t of targets) {
		expect(
			t.resolved.origin,
			`${label}: ${t.attr}="${t.raw}" stayed on same origin`
		).toBe('http://localhost');
		const okPath =
			t.method === 'GET'
				? t.resolved.pathname === '/next/as' || t.resolved.pathname.startsWith('/next/as/')
				: t.resolved.pathname.startsWith('/next/as/');
		expect(
			okPath,
			`${label}: ${t.method} ${t.attr}="${t.raw}" resolved to ${t.resolved.pathname}, must stay under /next/as`
		).toBe(true);
		expect(t.resolved.pathname, `${label}: never /v/`).not.toMatch(/^\/v(?:\/|$)/);
		expect(t.resolved.pathname, `${label}: never /join/`).not.toMatch(/^\/join(?:\/|$)/);
		expect(t.resolved.pathname, `${label}: never /next/save`).not.toMatch(/^\/next\/save(?:\/|$)/);
	}
}

/** Asserts that no link, hidden field, or raw HTML leaks any token or `/v/` URL. */
function assertNoTokenOrRealLink(html: string, secretToken: string, label: string) {
	expect(html, `${label}: secret token must never appear in HTML`).not.toContain(secretToken);
	expect(html, `${label}: /v/ link must never appear in HTML`).not.toMatch(/\/v\/[A-Za-z0-9_-]/);
	expect(html, `${label}: /join/ action must never appear in HTML`).not.toMatch(/action="\/join\//);
}

describe('See As a Volunteer (/next/as and /next/as/[key])', () => {
	const prevDev = process.env.VHQ_DEV;
	beforeEach(() => {
		process.env.VHQ_DEV = 'newlook';
	});
	afterEach(() => {
		if (prevDev === undefined) delete process.env.VHQ_DEV;
		else process.env.VHQ_DEV = prevDev;
	});

	it('validates return URLs safely', () => {
		expect(safeBackHref(null)).toBe('/next');
		expect(safeBackHref('/next/people/trial%3Ap1')).toBe('/next/people/trial%3Ap1');
		expect(safeBackHref('/next/as/trial%3Ap1')).toBe('/next');
		expect(safeBackHref('/settings')).toBe('/next');
		expect(safeBackHref('https://evil.example/next')).toBe('/next');
		expect(safeBackHref('//evil.example/next')).toBe('/next');
	});

	it('lists Someone New first and searches all volunteers in the picker', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);

		const all = await asPickerData(db, org);
		expect(all.items[0].key).toBe('new');
		expect(all.items[0].name).toBe('Someone New');
		expect(all.items.length).toBe(97); // Someone New + 96 volunteers

		const filtered = await asPickerData(db, org, { query: 'Bram Sato' });
		expect(filtered.items.some((i) => i.name === 'Bram Sato')).toBe(true);
		expect(filtered.items.length).toBeLessThan(10);

		const html = render(AsPickerPage as never, { props: { data: { picker: all } } as never }).body;
		expect(html).toContain('See As a Volunteer');
		expect(html).toContain('Someone New');
		expect(html).toContain('Bram Sato');
		expect(html).toContain('Back to Volunteer HQ');
		expect(html).not.toContain('—');
	});

	it('adds "See As <Full Name>" beside the name on a volunteer profile', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const people = await forOrg(db, org.id).select(schema.person);
		const bram = people.find((p) => p.name === 'Bram Sato') ?? people[0];

		const [profile, edit] = await Promise.all([
			profilePage(db, org, bram.source_key),
			loadProfileEdit(db, org, bram.source_key)
		]);
		expect(profile).not.toBeNull();

		const html = render(ProfilePage as never, {
			props: { data: { profile, edit, choices: { runners: [], team: [], spots: [], today: '2027-01-14' } } } as never
		}).body;

		expect(html).toContain(`See As ${profile!.who.name}`);
		expect(html).toContain(`/next/as/${encodeURIComponent(bram.source_key)}`);
	});

	it('renders the real volunteer page without ever leaking a token or reaching a real action (including without JS)', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const scoped = forOrg(db, org.id);
		const people = await scoped.select(schema.person);
		const bram = people.find((p) => p.name === 'Bram Sato') ?? people[0];
		expect(bram).toBeDefined();

		// Mint a real live volunteer link token in the database to prove it NEVER leaks.
		const SECRET_TOKEN = 'SECRET_LIVE_TOKEN_9876543210';
		await scoped.insert(schema.token, {
			token: SECRET_TOKEN,
			kind: 'person',
			person_key: bram.source_key,
			created_at: TRIAL_NOW
		});

		const encodedKey = encodeURIComponent(bram.source_key);
		const baseUrl = `http://localhost/next/as/${encodedKey}`;

		// 1. Calendar / main Volunteer Scheduling Page view
		const preview = await asVolunteerPreview(db, org, bram.source_key, new URL(baseUrl), '/next/people');
		expect(preview).not.toBeNull();
		expect(preview!.bandText).toBe(`You are seeing what ${bram.name} sees. Nothing you press here is saved.`);
		expect(preview!.pageData.token).toBe('');
		expect(JSON.stringify(preview)).not.toContain(SECRET_TOKEN);

		const htmlMain = render(AsPreviewPage as never, {
			props: { data: { preview }, form: null } as never
		}).body;
		expect(htmlMain).toContain(`You are seeing what ${bram.name} sees. Nothing you press here is saved.`);
		expect(htmlMain).toContain('Back to Volunteer HQ');
		expect(htmlMain).toContain(`Hi ${(bram.name ?? '').split(' ')[0]}`);
		assertNoTokenOrRealLink(htmlMain, SECRET_TOKEN, 'volunteer main');
		assertNoRealActionReachable(htmlMain, baseUrl, 'volunteer main');

		// 2. Pick a shift -> Sheets step (`want=need`) and Check step
		const openRow = preview!.pageData.rows.find((r) => r.kind === 'open');
		if (openRow) {
			const sheetsUrl = `${baseUrl}?pick=${encodeURIComponent(openRow.key)}&step=sheets&want=need`;
			const sheetsPreview = await asVolunteerPreview(db, org, bram.source_key, new URL(sheetsUrl), null);
			const htmlSheets = render(AsPreviewPage as never, {
				props: { data: { preview: sheetsPreview }, form: null } as never
			}).body;
			assertNoTokenOrRealLink(htmlSheets, SECRET_TOKEN, 'volunteer sheets step');
			assertNoRealActionReachable(htmlSheets, sheetsUrl, 'volunteer sheets step');

			const checkUrl = `${baseUrl}?pick=${encodeURIComponent(openRow.key)}&step=check&n=10&how=pickup`;
			const checkPreview = await asVolunteerPreview(db, org, bram.source_key, new URL(checkUrl), null);
			const htmlCheck = render(AsPreviewPage as never, {
				props: { data: { preview: checkPreview }, form: null } as never
			}).body;
			assertNoTokenOrRealLink(htmlCheck, SECRET_TOKEN, 'volunteer check step');
			assertNoRealActionReachable(htmlCheck, checkUrl, 'volunteer check step');
		}

		// 3. Sub-pages: suggest, request, and (when person has a live booking) cant & sheets
		for (const sub of ['suggest', 'request'] as const) {
			const subUrl = `${baseUrl}/${sub}`;
			const subPreview = await asVolunteerSubPreview(db, org, bram.source_key, sub, new URL(subUrl), null);
			expect(subPreview).not.toBeNull();
			const htmlSub = render(AsSubPreviewPage as never, {
				props: { data: { preview: subPreview }, form: null } as never
			}).body;
			assertNoTokenOrRealLink(htmlSub, SECRET_TOKEN, `sub ${sub}`);
			assertNoRealActionReachable(htmlSub, subUrl, `sub ${sub}`);
		}

		// Find any volunteer with an upcoming booking to test cant & sheets sub-pages too
		const allBookings = await scoped.select(schema.booking);
		const upcomingShiftIds = new Set(
			(await scoped.select(schema.shift))
				.filter((s) => s.date > '2027-01-14')
				.map((s) => s.source_key)
		);
		const liveUpcoming = allBookings.find(
			(b) => schema.HOLDS_SPOT.includes(b.state) && upcomingShiftIds.has(b.shift_key)
		);
		if (liveUpcoming) {
			const pUrl = `http://localhost/next/as/${encodeURIComponent(liveUpcoming.person_key)}`;
			for (const sub of ['cant', 'sheets'] as const) {
				const subUrl = `${pUrl}/${sub}?booking=${encodeURIComponent(liveUpcoming.source_key)}`;
				const subPreview = await asVolunteerSubPreview(
					db,
					org,
					liveUpcoming.person_key,
					sub,
					new URL(subUrl),
					null
				);
				expect(subPreview).not.toBeNull();
				const htmlSub = render(AsSubPreviewPage as never, {
					props: { data: { preview: subPreview }, form: null } as never
				}).body;
				assertNoTokenOrRealLink(htmlSub, SECRET_TOKEN, `sub ${sub}`);
				assertNoRealActionReachable(htmlSub, subUrl, `sub ${sub}`);
			}
		}
	});

	it('renders Someone New (sign-up link and sign-up form) with no reachable real action', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);

		const linkUrl = 'http://localhost/next/as/new';
		const linkPreview = await asNewcomerPreview(db, org, new URL(linkUrl), '/next');
		expect(linkPreview.kind).toBe('join');
		expect(linkPreview.bandText).toBe('You are seeing what someone new sees. Nothing you press here is saved.');
		const htmlLink = render(AsPreviewPage as never, {
			props: { data: { preview: linkPreview }, form: null } as never
		}).body;
		expect(htmlLink).toContain('Book a shift');
		expect(htmlLink).toContain('Back to Volunteer HQ');
		assertNoRealActionReachable(htmlLink, linkUrl, 'someone new link');
		expect(htmlLink).not.toMatch(/action="\/join\//);

		const formUrl = 'http://localhost/next/as/new?page=form';
		const formPreview = await asNewcomerPreview(db, org, new URL(formUrl), '/next');
		expect(formPreview.kind).toBe('join-new');
		const htmlForm = render(AsPreviewPage as never, {
			props: { data: { preview: formPreview }, form: null } as never
		}).body;
		expect(htmlForm).toContain('Sign up to volunteer');
		assertNoRealActionReachable(htmlForm, formUrl, 'someone new form');
		expect(htmlForm).not.toMatch(/action="\/join\//);
	});

	it('proves POST actions on /next/as/[key] and /next/as/[key]/[sub] never modify the database', async () => {
		const db = await testDb();
		setDb(db);
		const { org } = await seedNewLook(db);
		const scoped = forOrg(db, org.id);
		const [maya] = await db.select().from(schema.member).where(eq(schema.member.email, 'maya@example.org'));
		const people = await scoped.select(schema.person);
		const bram = people.find((p) => p.name === 'Bram Sato') ?? people[0];

		const beforeCounts = {
			bookings: (await scoped.select(schema.booking)).length,
			plans: (await scoped.select(schema.sheet_plan)).length,
			writes: (await scoped.select(schema.sheet_write)).length,
			notes: (await scoped.select(schema.note)).length,
			reports: (await scoped.select(schema.shift_report)).length,
			usualDays: bram.usual_days
		};

		const makeEvent = (key: string, fields: Record<string, string>, sub?: string) => {
			const fd = new FormData();
			for (const [k, v] of Object.entries(fields)) fd.append(k, v);
			return {
				params: sub ? { key, sub } : { key },
				url: new URL(`http://localhost/next/as/${encodeURIComponent(key)}${sub ? `/${sub}` : ''}`),
				locals: { member: maya, org, operator: null },
				request: new Request('http://localhost/next/as', { method: 'POST', body: fd })
			} as never;
		};

		const bookRes = (await previewActions.book!(makeEvent(bram.source_key, { pick: 's1', have: '1' }))) as {
			previewNotice?: string;
		};
		expect(bookRes.previewNotice).toContain('Nothing was saved.');

		const usualRes = (await previewActions.usualdays!(makeEvent(bram.source_key, { day: 'Mon' }))) as {
			previewNotice?: string;
		};
		expect(usualRes.previewNotice).toContain('Nothing was saved.');

		const newRes = (await previewActions.preview!(makeEvent('new', { who: '555-123-4567' }))) as {
			previewNotice?: string;
		};
		expect(newRes.previewNotice).toContain('Nothing was saved.');

		const cancelRes = (await subPreviewActions.cancel!(makeEvent(bram.source_key, {}, 'cant'))) as {
			previewNotice?: string;
		};
		expect(cancelRes.previewNotice).toContain('Nothing was saved.');

		const sendRes = (await subPreviewActions.send!(makeEvent(bram.source_key, {}, 'report'))) as {
			previewNotice?: string;
		};
		expect(sendRes.previewNotice).toContain('Nothing was saved.');

		const [bramAfter] = await scoped.select(schema.person, eq(schema.person.source_key, bram.source_key));
		expect({
			bookings: (await scoped.select(schema.booking)).length,
			plans: (await scoped.select(schema.sheet_plan)).length,
			writes: (await scoped.select(schema.sheet_write)).length,
			notes: (await scoped.select(schema.note)).length,
			reports: (await scoped.select(schema.shift_report)).length,
			usualDays: bramAfter.usual_days
		}).toEqual(beforeCounts);
	});
});
