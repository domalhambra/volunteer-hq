import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/next/settings'),
		data: {},
		state: {}
	}
}));

import { testDb } from '../helpers/db';
import * as schema from '../../src/lib/server/db/schema';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import { TRIAL_NOW } from '../../src/lib/server/next/clock';
import { RUNS } from '../../src/lib/server/next/saves';
import { runNextUndo } from '../../src/lib/server/next/saves/personUndo';
import {
	saveCampaignName,
	saveContactEmail,
	saveContactName,
	saveContactPhone,
	saveDropSpots,
	savePrintOwn,
	saveSetupFormUrl,
	saveTimeZone,
	settingsPage,
	type SettingsPageData
} from '../../src/lib/server/next/settings';
import {
	DEFAULT_DISPLAY,
	parseDisplayCookie,
	serializeDisplayCookie,
	type DisplayPrefs
} from '../../src/lib/next/settings/display';
import SettingsPage from '../../src/routes/(next)/next/settings/+page.svelte';

const draw = (settings: SettingsPageData, display: DisplayPrefs = DEFAULT_DISPLAY) =>
	render(SettingsPage as never, { props: { data: { settings, display } } as never }).body;

const stripTags = (html: string) =>
	html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const BANNED_WORDS = /\b(it|them|they|this|here)\b/i;

function formDataOf(fields: Record<string, string>): FormData {
	const f = new FormData();
	for (const [k, v] of Object.entries(fields)) f.append(k, v);
	return f;
}

describe('Settings (/next/settings) and Display preferences', () => {
	const prevDev = process.env.VHQ_DEV;
	beforeEach(() => {
		process.env.VHQ_DEV = 'newlook';
	});
	afterEach(() => {
		if (prevDev === undefined) delete process.env.VHQ_DEV;
		else process.env.VHQ_DEV = prevDev;
	});

	it('parses and serializes Display preferences safely', () => {
		expect(parseDisplayCookie(undefined)).toEqual({ colors: 'computer', movement: 'computer' });
		expect(parseDisplayCookie('')).toEqual({ colors: 'computer', movement: 'computer' });
		expect(parseDisplayCookie('colors=dark&movement=less')).toEqual({ colors: 'dark', movement: 'less' });
		expect(parseDisplayCookie('colors=light&movement=computer')).toEqual({ colors: 'light', movement: 'computer' });
		// Invalid values fall back to computer defaults.
		expect(parseDisplayCookie('colors=neon&movement=fast')).toEqual({ colors: 'computer', movement: 'computer' });
		const roundTrip = parseDisplayCookie(serializeDisplayCookie({ colors: 'dark', movement: 'less' }));
		expect(roundTrip).toEqual({ colors: 'dark', movement: 'less' });
	});

	it('loads real VHQ 1.0 settings and read-only team members, leaving out unsupported mockup settings', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		await db.insert(schema.home_setting).values({
			org_id: org.id,
			source_key: 'home:settings',
			source_row: 2,
			goal: 2500,
			deadline: '2027-02-12',
			weekly_goal: 400,
			campaign_start: '2026-12-28',
			campaign_end: '2027-02-12',
			overdue_days: 7
		});
		const [maya] = await db.select().from(schema.member).where(eq(schema.member.email, 'maya@example.org'));

		const data = await settingsPage(db, org, maya);
		expect(data.canEdit).toBe(true);
		expect(data.canEditGoal).toBe(false);
		expect(data.goalFromSpreadsheet).toBe(true);
		expect(data.campaignName).toBe('Made-up Campaign');
		expect(data.goal.signatures).toBe(2500);
		expect(data.goal.deadline).toBe('2027-02-12');
		expect(data.goal.deadlineWords).toBe('Friday, February 12');
		expect(data.timeZone.value).toBe('America/New_York');
		expect(data.dropSpots.length).toBe(1);
		expect(data.dropSpots[0].name).toBe('the campaign office');
		expect(data.dropSpots[0].keeperName).toBe('Maya Ellison');
		expect(data.team.length).toBe(3);
		expect(data.team.find((m) => m.isYou)?.email).toBe('maya@example.org');

		const html = draw(data, { colors: 'dark', movement: 'less' });
		expect(html).toContain('Made-up Campaign');
		expect(html).toContain('2,500 verified signatures');
		expect(html).toContain('Friday, February 12');
		expect(html).toContain('The goal and deadline come from the Home tab of the spreadsheet.');
		expect(html).not.toContain('Saved in the app only');
		expect(html).not.toContain('action="/next/save?/goal"');
		expect(html).toContain('America/New York (Eastern)');
		expect(html).toContain('Maya Ellison');
		expect(html).toContain('Viewer Example');
		expect(html).toContain('Same as the Computer');
		expect(html).toContain('Less Movement');
		expect(html).not.toContain('—');

		// Unsupported mockup settings are never shown.
		expect(html).not.toContain('Signatures on a full sheet');
		expect(html).not.toContain('Blank sheets for one volunteer');
		expect(html).not.toContain('Shift length');
		expect(html).not.toContain('Spots in each shift');

		// Headings and buttons name the thing without vague pronouns.
		for (const m of html.matchAll(/<(?:h[1-3]|button|summary)[^>]*>([\s\S]*?)<\/(?:h[1-3]|button|summary)>/g)) {
			const text = stripTags(m[1] ?? '');
			if (text) expect(text, `control text: ${text}`).not.toMatch(BANNED_WORDS);
		}
	});

	it('makes campaign settings read-only for viewers while keeping Display usable', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const [viewer] = await db.select().from(schema.member).where(eq(schema.member.email, 'viewer@example.org'));

		const data = await settingsPage(db, org, viewer);
		expect(data.canEdit).toBe(false);
		expect(data.canEditGoal).toBe(false);

		const html = draw(data);
		// No Edit summary buttons for campaign/app settings.
		expect(html).not.toContain('>Edit</summary>');
		// Display choices still render for viewers.
		expect(html).toContain('id="set-colors-dark"');
		expect(html).toContain('id="set-movement-less"');
	});

	it('saves and undoes Campaign Name, Time Zone, Contact fields, Drop Spots, Print Own, and Onboarding Form Link independently', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const by = 'maya@example.org';

		// 1. Campaign Name + Undo
		const badName = await saveCampaignName(db, org.id, by, '   ');
		expect(badName.ok).toBe(false);
		const nameRes = await saveCampaignName(db, org.id, by, 'Neighborhood Petition');
		expect(nameRes.ok).toBe(true);
		if (!nameRes.ok) throw new Error(nameRes.why);
		expect(nameRes.change).toBeTruthy();

		// 2. Time Zone (edited right after Campaign Name, does NOT block Campaign Name Undo!)
		const badZone = await saveTimeZone(db, org.id, by, 'Mars/Olympus');
		expect(badZone.ok).toBe(false);
		const zoneRes = await saveTimeZone(db, org.id, by, 'America/Chicago');
		expect(zoneRes.ok).toBe(true);
		if (!zoneRes.ok) throw new Error(zoneRes.why);
		expect(zoneRes.change).toBeTruthy();

		// Undo Campaign Name independently while Time Zone stays America/Chicago.
		const undoName = await runNextUndo(db, org, by, TRIAL_NOW, nameRes.change!);
		expect(undoName.ok).toBe(true);
		const [afterNameUndo] = await db.select().from(schema.org).where(eq(schema.org.id, org.id));
		expect(afterNameUndo.name).toBe('Made-up Campaign');
		expect(afterNameUndo.time_zone).toBe('America/Chicago');

		// Undo Time Zone too.
		const undoZone = await runNextUndo(db, org, by, TRIAL_NOW, zoneRes.change!);
		expect(undoZone.ok).toBe(true);
		const [afterZoneUndo] = await db.select().from(schema.org).where(eq(schema.org.id, org.id));
		expect(afterZoneUndo.time_zone).toBe('America/New_York');

		// 3. Contact Name, Phone, Email + Undo
		const cName = await saveContactName(db, org.id, by, 'Maya Ellison');
		expect(cName.ok).toBe(true);
		const cPhone = await saveContactPhone(db, org.id, by, '202-555-0199');
		expect(cPhone.ok).toBe(true);
		const badEmail = await saveContactEmail(db, org.id, by, 'not-an-email');
		expect(badEmail.ok).toBe(false);
		const cEmail = await saveContactEmail(db, org.id, by, 'replies@example.org');
		expect(cEmail.ok).toBe(true);
		if (cEmail.ok && cEmail.change) {
			const uEmail = await runNextUndo(db, org, by, TRIAL_NOW, cEmail.change);
			expect(uEmail.ok).toBe(true);
			const [row] = await db.select().from(schema.org).where(eq(schema.org.id, org.id));
			expect(row.contact_email).toBeNull();
			expect(row.contact_name).toBe('Maya Ellison');
			expect(row.contact_phone).toBe('202-555-0199');
		}

		// 4. Onboarding form URL rejects Google Sheets answers URL and saves + undoes real URL
		const sheetUrl = await saveSetupFormUrl(db, org.id, by, 'https://docs.google.com/spreadsheets/d/abc123/edit');
		expect(sheetUrl.ok).toBe(false);
		const badUrl = await saveSetupFormUrl(db, org.id, by, 'http://example.org/form');
		expect(badUrl.ok).toBe(false);
		const goodUrl = await saveSetupFormUrl(db, org.id, by, 'https://forms.example.org/volunteer');
		expect(goodUrl.ok).toBe(true);
		if (goodUrl.ok && goodUrl.change) {
			const uUrl = await runNextUndo(db, org, by, TRIAL_NOW, goodUrl.change);
			expect(uUrl.ok).toBe(true);
			const [row] = await db.select().from(schema.org).where(eq(schema.org.id, org.id));
			expect(row.setup_form_url).toBeNull();
		}

		// 5. Drop Spots + Undo
		const dupSpots = await saveDropSpots(db, org.id, by, [
			{ name: 'Office', taker: 'maya@example.org' },
			{ name: 'office', taker: null }
		]);
		expect(dupSpots.ok).toBe(false);
		const badTaker = await saveDropSpots(db, org.id, by, [{ name: 'Library', taker: 'stranger@example.org' }]);
		expect(badTaker.ok).toBe(false);
		const savedSpots = await saveDropSpots(db, org.id, by, [
			{ name: 'the campaign office', taker: 'maya@example.org' },
			{ name: 'North Library', taker: 'omar@example.org' }
		]);
		expect(savedSpots.ok).toBe(true);
		if (savedSpots.ok && savedSpots.change) {
			const [mid] = await db.select().from(schema.org).where(eq(schema.org.id, org.id));
			expect(mid.drop_spots).toHaveLength(2);
			const uSpots = await runNextUndo(db, org, by, TRIAL_NOW, savedSpots.change);
			expect(uSpots.ok).toBe(true);
			const [after] = await db.select().from(schema.org).where(eq(schema.org.id, org.id));
			expect(after.drop_spots).toHaveLength(1);
			expect(after.drop_spots[0].name).toBe('the campaign office');
		}

		// 6. Print Own + Undo
		const printRes = await savePrintOwn(db, org.id, by, true);
		expect(printRes.ok).toBe(true);
		if (printRes.ok && printRes.change) {
			const [mid] = await db.select().from(schema.org).where(eq(schema.org.id, org.id));
			expect(mid.print_own).toBe(true);
			const uPrint = await runNextUndo(db, org, by, TRIAL_NOW, printRes.change);
			expect(uPrint.ok).toBe(true);
			const [after] = await db.select().from(schema.org).where(eq(schema.org.id, org.id));
			expect(after.print_own).toBe(false);
		}
	});

	it('lets Home settings win in Settings and refuses goal edits while reading Home, then allows edits with Undo when moved or with no Home settings', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const by = 'maya@example.org';
		const [maya] = await db.select().from(schema.member).where(eq(schema.member.email, by));

		// With no Home settings yet, goal and deadline are editable and Undo works.
		const noHome = await settingsPage(db, org, maya);
		expect(noHome.canEditGoal).toBe(true);
		expect(noHome.goalFromSpreadsheet).toBe(false);
		expect(draw(noHome)).toContain('action="/next/save?/goal"');
		expect(draw(noHome)).not.toContain('Saved in the app only');

		const goalRun = RUNS.goal!;
		const saved = await goalRun(
			{ db, org, by, now: TRIAL_NOW },
			formDataOf({ goal: '6000', deadline: '2027-02-19' })
		);
		expect(saved.ok).toBe(true);
		if (!saved.ok || !saved.change) throw new Error('expected goal change id');

		const loaded = await settingsPage(db, org, maya);
		expect(loaded.goal.signatures).toBe(6000);
		expect(loaded.goal.deadline).toBe('2027-02-19');
		expect(loaded.goal.deadlineWords).toBe('Friday, February 19');
		expect(loaded.goal.source).toBe('app');
		expect(draw(loaded)).toContain('action="/next/save?/goal"');

		// Once Home settings arrive, Home wins over the app goal and edits are refused.
		await db.insert(schema.home_setting).values({
			org_id: org.id,
			source_key: 'home:settings',
			source_row: 2,
			goal: 2500,
			deadline: '2027-02-12',
			weekly_goal: 400,
			campaign_start: '2026-12-28',
			campaign_end: '2027-02-12',
			overdue_days: 7
		});
		const withHome = await settingsPage(db, org, maya);
		expect(withHome.goal.signatures).toBe(2500);
		expect(withHome.goal.deadline).toBe('2027-02-12');
		expect(withHome.goal.source).toBe('workbook');
		expect(withHome.goalFromSpreadsheet).toBe(true);
		expect(withHome.canEditGoal).toBe(false);
		const withHomeHtml = draw(withHome);
		expect(withHomeHtml).not.toContain('action="/next/save?/goal"');
		expect(withHomeHtml.match(/The goal and deadline come from the Home tab of the spreadsheet\./g)).toHaveLength(2);

		const refused = await goalRun(
			{ db, org, by, now: TRIAL_NOW },
			formDataOf({ goal: '7000', deadline: '2027-02-25' })
		);
		expect(refused).toEqual({
			ok: false,
			why: 'Not saved. The goal and deadline come from the Home tab of the spreadsheet.'
		});

		// Once moved off the spreadsheet, the app goal is editable again and Undo restores it.
		const [movedOrg] = await db
			.update(schema.org)
			.set({ mode: 'moved' })
			.where(eq(schema.org.id, org.id))
			.returning();
		const movedLoaded = await settingsPage(db, movedOrg, maya);
		expect(movedLoaded.canEditGoal).toBe(true);
		expect(movedLoaded.goalFromSpreadsheet).toBe(false);
		expect(movedLoaded.goal.signatures).toBe(6000);

		const undone = await runNextUndo(db, movedOrg, by, TRIAL_NOW, saved.change);
		expect(undone.ok).toBe(true);
		const afterUndo = await settingsPage(db, movedOrg, maya);
		expect(afterUndo.goal.signatures).toBeNull();
		expect(afterUndo.goal.deadline).toBeNull();
	});
});
