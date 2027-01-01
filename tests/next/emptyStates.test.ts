import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/next'),
		data: { choices: { runners: [], team: [], spots: [], today: '2027-01-14' } },
		state: {}
	}
}));

import { testDb } from '../helpers/db';
import * as schema from '../../src/lib/server/db/schema';
import { choices } from '../../src/lib/server/next/choices';
import { todayPage } from '../../src/lib/server/next/today';
import { pipelinePage } from '../../src/lib/server/next/pipeline';
import { peoplePage } from '../../src/lib/server/next/people';
import { schedulePage } from '../../src/lib/server/next/schedule';
import { locationsListPage } from '../../src/lib/server/next/locations';
import { signaturesPage } from '../../src/lib/server/next/signatures';
import { emailHistoryPage, emailsPage } from '../../src/lib/server/next/emails';
import { overviewPage } from '../../src/lib/server/next/overview';
import { settingsPage } from '../../src/lib/server/next/settings';
import { asPickerData } from '../../src/lib/server/next/as';

import TodayPage from '../../src/routes/(next)/next/+page.svelte';
import PipelinePage from '../../src/routes/(next)/next/pipeline/+page.svelte';
import PeoplePage from '../../src/routes/(next)/next/people/+page.svelte';
import SchedulePage from '../../src/routes/(next)/next/schedule/+page.svelte';
import LocationsPage from '../../src/routes/(next)/next/schedule/locations/+page.svelte';
import SignaturesPage from '../../src/routes/(next)/next/signatures/+page.svelte';
import EmailsPage from '../../src/routes/(next)/next/emails/+page.svelte';
import EmailHistoryPage from '../../src/routes/(next)/next/emails/history/+page.svelte';
import OverviewPage from '../../src/routes/(next)/next/overview/+page.svelte';
import SettingsPage from '../../src/routes/(next)/next/settings/+page.svelte';
import AsPickerPage from '../../src/routes/(next)/next/as/+page.svelte';

const flat = (html: string) =>
	html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

async function emptyGroup() {
	const db = await testDb();
	const [org] = await db
		.insert(schema.org)
		.values({
			name: 'Empty Test Campaign',
			time_zone: 'America/New_York',
			mode: 'synced',
			workbook_id: 'empty-test-wb',
			petition_on: true,
			slug: 'empty-test'
		})
		.returning();
	const [m] = await db
		.insert(schema.member)
		.values({
			org_id: org.id,
			email: 'maya@example.org',
			role: 'organizer',
			name: 'Maya Ellison'
		})
		.returning();
	return { db, org, member: m };
}

describe('every /next page renders a plain-word empty state for a group with no records', () => {
	it('Today’s Checklist', async () => {
		const { db, org } = await emptyGroup();
		const today = await todayPage(db, org, null);
		const text = flat(render(TodayPage as never, { props: { data: { today } } as never }).body);
		expect(text).toContain('No tasks are left');
		expect(text).not.toContain('—');
	});

	it('Pipeline', async () => {
		const { db, org } = await emptyGroup();
		const pipeline = await pipelinePage(db, org);
		expect(pipeline.total).toBe(0);
		const text = flat(render(PipelinePage as never, { props: { data: { pipeline, openStep: null } } as never }).body);
		expect(text).toContain('No volunteers yet.');
		expect(text).toContain('Nobody');
		expect(text).not.toContain('—');
	});

	it('People', async () => {
		const { db, org } = await emptyGroup();
		const people = await peoplePage(db, org, { q: '', step: null, ward: null, missing: null, stars: false });
		expect(people.total).toBe(0);
		const text = flat(render(PeoplePage as never, { props: { data: { people } } as never }).body);
		expect(text).toContain('No volunteers yet.');
		expect(text).not.toContain('Clear the Filters');
		expect(text).not.toContain('—');
	});

	it('Schedule (Calendar and List views)', async () => {
		const { db, org } = await emptyGroup();
		const [cal, list, formChoices] = await Promise.all([
			schedulePage(db, org, { view: 'calendar' }),
			schedulePage(db, org, { view: 'list' }),
			choices(db, org)
		]);
		const calText = flat(
			render(SchedulePage as never, {
				props: { data: { schedule: cal, choices: formChoices, recurringCount: 0, oneOffCount: 0, initialOpen: null } } as never
			}).body
		);
		expect(calText).toContain('No shifts yet.');
		expect(calText).not.toContain('—');

		const listText = flat(
			render(SchedulePage as never, {
				props: { data: { schedule: list, choices: formChoices, recurringCount: 0, oneOffCount: 0, initialOpen: null } } as never
			}).body
		);
		expect(listText).toContain('No shifts on ');
		expect(listText).not.toContain('—');
	});

	it('Locations (Recurring, One-Off, and Results by Location)', async () => {
		const { db, org } = await emptyGroup();
		for (const [tab, expected] of [
			['recurring', 'No recurring locations yet.'],
			['oneoff', 'No one-off locations yet.'],
			['results', 'No locations yet.']
		] as const) {
			const locations = await locationsListPage(db, org, { tab });
			const text = flat(render(LocationsPage as never, { props: { data: { locations } } as never }).body);
			expect(text, tab).toContain(expected);
			expect(text).not.toContain('—');
		}
	});

	it('Signatures', async () => {
		const { db, org } = await emptyGroup();
		const [signatures, formChoices] = await Promise.all([signaturesPage(db, org), choices(db, org)]);
		const text = flat(
			render(SignaturesPage as never, { props: { data: { signatures, choices: formChoices } } as never }).body
		);
		expect(text).toContain('No signatures reported yet.');
		expect(text).toContain('No Signature Reports or hand counts yet.');
		expect(text).toContain('No signatures have been reported or counted from a shift yet.');
		expect(text).toContain('Nobody is booked for an upcoming shift yet.');
		expect(text).not.toContain('—');
	});

	it('Emails and Email History', async () => {
		const { db, org } = await emptyGroup();
		const [emails, history] = await Promise.all([emailsPage(db, org), emailHistoryPage(db, org)]);
		const emailsText = flat(render(EmailsPage as never, { props: { data: { emails } } as never }).body);
		expect(emailsText).toContain('No emails sent yet');
		expect(emailsText).not.toContain('—');

		const histText = flat(render(EmailHistoryPage as never, { props: { data: { history } } as never }).body);
		expect(histText).toContain('No sent emails are shown in the spreadsheet yet.');
		expect(histText).not.toContain('—');
	});

	it('Overview (no goal, no signatures, no volunteers, no shifts)', async () => {
		const { db, org } = await emptyGroup();
		const overview = await overviewPage(db, org);
		const text = flat(render(OverviewPage as never, { props: { data: { overview } } as never }).body);
		expect(text).toContain('No signature goal is set yet.');
		// Should not repeat "set a signature goal and deadline" beside "No signature goal is set yet."
		expect(text).not.toContain('set a signature goal and deadline');
		expect(text).toContain('No volunteers yet.');
		expect(text).toContain('No shifts');
		expect(text).not.toContain('—');
	});

	it('Settings', async () => {
		const { db, org, member } = await emptyGroup();
		const settings = await settingsPage(db, org, member);
		const text = flat(render(SettingsPage as never, { props: { data: { settings } } as never }).body);
		expect(text).toContain('Not set');
		expect(text).not.toContain('—');
	});

	it('See As a Volunteer picker', async () => {
		const { db, org } = await emptyGroup();
		const picker = await asPickerData(db, org, { query: '', from: '/next' });
		const text = flat(render(AsPickerPage as never, { props: { data: { picker } } as never }).body);
		expect(text).toContain('Someone New');
		expect(text).not.toContain('—');
	});
});
