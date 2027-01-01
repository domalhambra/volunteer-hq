import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import { eq } from 'drizzle-orm';
import { testDb } from '../helpers/db';
import * as schema from '../../src/lib/server/db/schema';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import { peoplePage, profilePage } from '../../src/lib/server/next/people';
import { loadProfileEdit } from '../../src/lib/server/next/profileEdit';
import { formatHome, formatHomeParts, emailWaitingInStatus } from '../../src/lib/next/people/filter';
import type { People, Profile } from '../../src/lib/next/types';
import type { ProfileEdit } from '../../src/lib/next/people/edit';
import ProfilePage from '../../src/routes/(next)/next/people/[key]/+page.svelte';
import PeoplePage from '../../src/routes/(next)/next/people/+page.svelte';
import AddPersonPage from '../../src/routes/(next)/next/people/add/+page.svelte';
import TodayPage from '../../src/routes/(next)/next/+page.svelte';
import { todayPage } from '../../src/lib/server/next/today';
import { POST as matchPost } from '../../src/routes/(next)/next/people/match/+server';
import { actions as saveActions } from '../../src/routes/(next)/next/save/+page.server';
import { MILO_PROFILE, NELL_PROFILE } from './profiles';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/next/people/trial%3Anell'), state: {} } }));

const dbHolder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => dbHolder.db }));

const flat = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const BANNED = /\b(it|them|they|this|here)\b/i;

function extractMatches(html: string, pattern: RegExp): string[] {
	const out: string[] = [];
	for (const m of html.matchAll(pattern)) {
		const t = flat(m[1] ?? '');
		if (t) out.push(t);
	}
	return out;
}

const renderProfile = (profile: Profile, edit: ProfileEdit | null = null, today = '2027-01-14') =>
	render(ProfilePage as never, {
		props: { data: { profile, edit, choices: { runners: [], team: [], spots: [], today } } } as never
	}).body;

describe('profile editing and Add a Person', () => {
	const prevDev = process.env.VHQ_DEV;
	const prevNext = process.env.VHQ_NEXT;

	beforeEach(() => {
		process.env.VHQ_DEV = 'newlook';
		process.env.VHQ_NEXT = 'on';
	});

	afterEach(() => {
		if (prevDev === undefined) delete process.env.VHQ_DEV;
		else process.env.VHQ_DEV = prevDev;
		if (prevNext === undefined) delete process.env.VHQ_NEXT;
		else process.env.VHQ_NEXT = prevNext;
	});

	test('1. Priority and Runner toggles beside the name use SaveForm with star and runner actions', () => {
		const offHtml = renderProfile(NELL_PROFILE);
		expect(offHtml).toContain('action="/next/save?/star"');
		expect(offHtml).toContain('action="/next/save?/runner"');
		expect(offHtml).toContain('<input type="hidden" name="on" value="1"');
		expect(flat(offHtml)).toContain('☆ Make a Priority');
		expect(flat(offHtml)).toContain('Make a Runner');

		const onHtml = renderProfile({ ...NELL_PROFILE, star: true, runner: true });
		expect(onHtml).toContain('<input type="hidden" name="on" value="0"');
		expect(flat(onHtml)).toContain('★ Priority Volunteer');
		expect(flat(onHtml)).toContain('✓ Runner');
	});

	test('2. Phone and email show Edit when present, Add when missing, and Welcome waiting warning ONLY when Email Status shows one waiting', () => {
		const html = renderProfile(NELL_PROFILE, {
			home: { street: '214 Example Street', unit: '', quadrant: 'NW', zip: '00012' },
			usualDays: ['Friday'],
			usualTimes: ['evenings'],
			welcomeWaiting: false,
			followUp: null,
			awayUntil: null,
			uninterested: false,
			upcoming: [],
			notes: NELL_PROFILE.notes
		});
		expect(html).toContain('action="/next/save?/phone"');
		expect(html).toContain('action="/next/save?/email"');
		expect(flat(html)).toContain('Edit the Phone Number');
		expect(flat(html)).toContain('Edit the Email Address');
		expect(flat(html)).toContain('Edit the Home Area');
		expect(flat(html)).not.toContain('A Welcome email that is waiting can go out once the address is saved.');

		const waitingMissingHtml = renderProfile(
			{ ...NELL_PROFILE, who: { ...NELL_PROFILE.who, phone: null, email: null } },
			{
				home: { street: '', unit: '', quadrant: '', zip: '' },
				usualDays: [],
				usualTimes: [],
				welcomeWaiting: true,
				followUp: null,
				awayUntil: null,
				uninterested: false,
				upcoming: [],
				notes: []
			}
		);
		const waitingText = flat(waitingMissingHtml);
		expect(waitingText).toContain('Add a Phone Number');
		expect(waitingText).toContain('Add an Email Address');
		expect(waitingText).toContain('A Welcome email that is waiting can go out once the address is saved.');

		expect(emailWaitingInStatus('Email Error: No Email Address')).toBe(true);
		expect(emailWaitingInStatus('4 Booked, Email Error: No Email Address')).toBe(true);
		expect(emailWaitingInStatus('Welcome Sent')).toBe(false);
		expect(emailWaitingInStatus('Personal Welcome Sent')).toBe(false);
		expect(emailWaitingInStatus(null)).toBe(false);
	});

	test('3. Home form includes street, unit, four quadrants, and ZIP, and an address never says the quadrant twice', () => {
		expect(formatHome('214 Example Street NW, 00012', 'NW')).toBe('214 Example Street NW, 00012');
		expect(formatHome('214 Example Street NW NW, 00012', 'NW')).toBe('214 Example Street NW, 00012');
		expect(formatHome('214 Example Street NW, Apt 4, 00012', 'NW')).toBe('214 Example Street NW, Apt 4, 00012');
		expect(
			formatHomeParts({ street: '214 Example Street NW', unit: 'Apt 4', quadrant: 'NW', zip: '00012' })
		).toBe('214 Example Street NW, Apt 4, 00012');
		expect(
			formatHomeParts({ street: '214 Example Street', unit: 'Apt 4', quadrant: 'NW', zip: '00012' })
		).toBe('214 Example Street NW, Apt 4, 00012');
		expect(
			formatHomeParts({ street: '', unit: '', quadrant: 'SE', zip: '' })
		).toBe('Lives in SE');

		const html = renderProfile(NELL_PROFILE, {
			home: { street: '214 Example Street NW', unit: 'Unit 2B', quadrant: 'NW', zip: '00012' },
			usualDays: [],
			usualTimes: [],
			welcomeWaiting: false,
			followUp: null,
			awayUntil: null,
			uninterested: false,
			upcoming: [],
			notes: []
		});
		expect(html).toContain('action="/next/save?/home"');
		expect(html).toContain('name="street"');
		expect(html).toContain('name="unit"');
		expect(html).toContain('name="quadrant"');
		expect(html).toContain('name="zip"');
		for (const q of ['NW', 'NE', 'SW', 'SE']) {
			expect(html).toContain(`value="${q}"`);
		}
		expect(flat(html)).toContain('Lives at 214 Example Street NW, Unit 2B, 00012');
		expect(flat(html)).not.toContain('NW NW');
	});

	test('4. Wards render eight checkboxes and show Save the Wards without JavaScript', () => {
		const html = renderProfile(NELL_PROFILE);
		expect(html).toContain('action="/next/save?/wards"');
		for (let w = 1; w <= 8; w++) {
			expect(html).toMatch(new RegExp(`<input[^>]*type="checkbox"[^>]*name="ward"[^>]*value="${w}"`));
		}
		expect(flat(html)).toContain('Save the Wards');
		expect(html).not.toContain('has-js');
	});

	test('5. When {name} can work renders days across and mornings, afternoons, evenings down', () => {
		const html = renderProfile(MILO_PROFILE, {
			home: { street: '', unit: '', quadrant: '', zip: '' },
			usualDays: ['Monday', 'Wednesday'],
			usualTimes: ['afternoons', 'evenings'],
			welcomeWaiting: false,
			followUp: null,
			awayUntil: null,
			uninterested: false,
			upcoming: [],
			notes: []
		});
		expect(html).toContain('action="/next/save?/canWork"');
		for (const d of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) {
			expect(html).toContain(`name="day" value="${d}"`);
		}
		for (const t of ['mornings', 'afternoons', 'evenings']) {
			expect(html).toContain(`name="time" value="${t}"`);
		}
		expect(html.match(/class="week-cell/g)?.length).toBe(21);
		expect(flat(html)).toContain('Save When Milo Oduya Can Work');
	});

	test('6. Notes form has an sr-only label and Add the Note, signup words appear in the left card, and organizer notes are newest first', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		await db.insert(schema.note).values([
			{
				org_id: org.id,
				person_key: 'trial:nell',
				at: new Date('2027-01-13T15:00:00Z'),
				by: 'maya@example.org',
				text: 'Earlier note about Friday availability.'
			},
			{
				org_id: org.id,
				person_key: 'trial:nell',
				at: new Date('2027-01-14T15:00:00Z'),
				by: 'maya@example.org',
				text: 'Called and left a voicemail about Friday shifts.'
			}
		]);

		const [profile, edit] = await Promise.all([
			profilePage(db, org, 'trial:nell'),
			loadProfileEdit(db, org, 'trial:nell')
		]);
		expect(profile).not.toBeNull();
		expect(edit).not.toBeNull();
		expect(edit!.notes.length).toBeGreaterThanOrEqual(2);
		expect(edit!.notes[0].text).toBe('Called and left a voicemail about Friday shifts.');
		expect(edit!.notes[0].from).toContain('Maya Ellison');
		expect(edit!.notes[0].from).toContain('Thursday, Jan 14');
		expect(edit!.notes[1].text).toBe('Earlier note about Friday availability.');
		expect(edit!.signupWords?.text).toContain('Fridays are best');
		expect(edit!.signupWords?.from).toContain('Nell Avery wrote at signup, Wednesday, Jan 13');

		const html = renderProfile(profile!, edit!);
		expect(html).toContain('action="/next/save?/note"');
		expect(html).toContain('name="text"');
		expect(html).toMatch(/<label class="sr[^"]*" for="profile-note-text">Notes about Nell Avery<\/label>/);
		expect(flat(html)).toContain('Add the Note');
		expect(flat(html)).toContain('Given at signup, Wednesday, Jan 13.');
		expect(flat(html)).toContain('“I can do weekdays after 4 pm. Fridays are best.”');
		expect(flat(html).indexOf('Called and left a voicemail')).toBeLessThan(
			flat(html).indexOf('Earlier note about Friday availability.')
		);
	});

	test('7. Parts: Follow-Up Date edits, Shift Cancel question with and without runner, and Part.form on blank/report/completed', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);

		// Milo: has upcoming shifts with Omar Haddad assigned to deliver blank sheets (not delivered yet)
		const [milo, miloEdit] = await Promise.all([
			profilePage(db, org, 'trial:milo'),
			loadProfileEdit(db, org, 'trial:milo')
		]);
		expect(milo!.parts.find((p) => p.id === 'blank')?.form).toMatchObject({ kind: 'blankReceived' });
		expect(miloEdit!.upcoming.length).toBeGreaterThan(0);

		const miloHtml = renderProfile(milo!, miloEdit!);
		const miloText = flat(miloHtml);
		expect(miloHtml).toContain('action="/next/save?/cancelBooking"');
		expect(miloText).toContain('Cancel Milo Oduya’s shift on');
		expect(miloText).toContain('The spot opens again. No email goes out, so tell Milo Oduya yourself.');
		expect(miloText).toContain('was going to deliver the blank sheets, so tell');
		expect(miloText).toContain('Keep the Shift');
		expect(miloHtml).toContain('data-part-form="blankReceived"');

		// Shift without an undelivered runner omits the runner sentence
		const noRunnerHtml = renderProfile(MILO_PROFILE, {
			home: { street: '', unit: '', quadrant: '', zip: '' },
			usualDays: [],
			usualTimes: [],
			welcomeWaiting: false,
			followUp: { due: '2027-01-16', how: 'text', text: 'Check Friday' },
			awayUntil: null,
			uninterested: false,
			upcoming: [{ booking: 'b1', when: 'Friday, Jan 15, 10 am to 12 pm', place: 'Lakeview Library', runner: null }],
			notes: []
		});
		const noRunnerText = flat(noRunnerHtml);
		expect(noRunnerText).toContain(
			'Cancel Milo Oduya’s shift on Friday, Jan 15, 10 am to 12 pm, at Lakeview Library? The spot opens again. No email goes out, so tell Milo Oduya yourself.'
		);
		expect(noRunnerText).not.toContain('was going to deliver the blank sheets');
		// Follow-up controls
		expect(noRunnerHtml).toContain('action="/next/save?/followUp"');
		expect(noRunnerHtml).toContain('action="/next/save?/clearFollowUp"');
		expect(noRunnerHtml).toContain('action="/next/save?/away"');
		expect(noRunnerHtml).toContain('action="/next/save?/uninterested"');
		expect(noRunnerText).toContain('Clear the Follow-Up Date');
		expect(noRunnerText).toContain('Temporarily Unavailable');
		expect(noRunnerText).toContain('Currently Uninterested');
		expect(noRunnerText).toContain('Follow-up calls and reminders stop');

		// Resting person gets Interested Again
		const restingHtml = renderProfile({ ...NELL_PROFILE, step: 'resting' }, {
			home: { street: '', unit: '', quadrant: '', zip: '' },
			usualDays: [],
			usualTimes: [],
			welcomeWaiting: false,
			followUp: null,
			awayUntil: null,
			uninterested: true,
			upcoming: [],
			notes: []
		});
		expect(restingHtml).toContain('action="/next/save?/interested"');
		expect(flat(restingHtml)).toContain('Interested Again');

		// Blank planBlank, After-Shift Report, and Completed Sheets draw real TaskFormView forms
		const mabel = (await profilePage(db, org, 'trial:mabel'))!;
		expect(mabel.parts.find((p) => p.id === 'blank')?.form).toMatchObject({ kind: 'planBlank' });
		const mabelHtml = renderProfile(mabel);
		expect(mabelHtml).toContain('data-part-form="planBlank"');
		expect(mabelHtml).toContain('action="/next/save?/planBlank"');

		const bram = (await profilePage(db, org, 'trial:bram'))!;
		expect(bram.parts.find((p) => p.id === 'report')?.form).toMatchObject({ kind: 'report' });
		const bramHtml = renderProfile(bram);
		expect(bramHtml).toContain('data-part-form="report"');
		expect(bramHtml).toContain('action="/next/save?/report"');

		const yusuf = (await profilePage(db, org, 'trial:yusuf'))!;
		expect(yusuf.parts.find((p) => p.id === 'completed')?.form).toMatchObject({ kind: 'completedReceived' });
		const yusufHtml = renderProfile(yusuf);
		expect(yusufHtml).toContain('data-part-form="completedReceived"');
		expect(yusufHtml).toContain('action="/next/save?/completedReceived"');
	});

	test('8. People rows have pressable stars, inline missing phone/email forms, and priority group first', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		await db
			.update(schema.person)
			.set({ priority: '1 High' })
			.where(eq(schema.person.source_key, 'trial:nell'));

		const people = await peoplePage(db, org, { q: '', step: null, ward: null, missing: null, stars: false });
		expect(people.groups[0].id).toBe('stars');
		expect(people.groups[0].people[0].who.name).toBe('Nell Avery');

		const html = render(PeoplePage as never, { props: { data: { people } } as never }).body;
		const text = flat(html);
		expect(text.indexOf('★ Priority Volunteers')).toBeLessThan(text.indexOf('1. New VHQ Signups'));
		expect(html).toContain('action="/next/save?/star"');
		expect(html).toContain('action="/next/save?/phone"');
		expect(html).toContain('action="/next/save?/email"');
		expect(text).toContain('Add a Phone Number');
		expect(text).toContain('Add an Email Address');

		// Even if groups data arrives without an explicit stars group, starred rows still surface first
		const unsynthesized: People = {
			...people,
			groups: people.groups.filter((g) => g.id !== 'stars').map((g, idx) =>
				idx === 0 ? { ...g, people: g.people.map((r, i) => (i === 0 ? { ...r, star: true } : r)) } : g
			)
		};
		const synthText = flat(render(PeoplePage as never, { props: { data: { people: unsynthesized } } as never }).body);
		expect(synthText.indexOf('★ Priority Volunteers')).toBeGreaterThan(-1);
		expect(synthText.indexOf('★ Priority Volunteers')).toBeLessThan(synthText.indexOf('1. New VHQ Signups'));
	});

	test('9. AddPerson links to /next/people/add on Today and People, /next/people/add renders standalone form, match route finds duplicates, and save redirects to /book when then=book', async () => {
		const db = await testDb();
		dbHolder.db = db;
		const { org } = await seedNewLook(db);

		// Today's Checklist and People both link Add a Person to /next/people/add without JS
		const [today, people] = await Promise.all([
			todayPage(db, org, null),
			peoplePage(db, org, { q: '', step: null, ward: null, missing: null, stars: false })
		]);
		const todayHtml = render(TodayPage as never, { props: { data: { today } } as never }).body;
		const peopleHtml = render(PeoplePage as never, { props: { data: { people } } as never }).body;
		expect(todayHtml).toContain('href="/next/people/add"');
		expect(peopleHtml).toContain('href="/next/people/add"');

		// Standalone /next/people/add renders full no-JS form with both Add buttons
		const addHtml = render(AddPersonPage as never, { props: {} as never }).body;
		const addText = flat(addHtml);
		expect(addHtml).toContain('action="/next/save?/addPerson"');
		expect(addHtml).toContain('name="name"');
		expect(addHtml).toContain('name="phone"');
		expect(addHtml).toContain('name="email"');
		expect(addHtml).toContain('name="then" value="book"');
		expect(addText).toContain('Add Person');
		expect(addText).toContain('Add Person and Book a Shift');

		// /next/people/match matches Nell Avery by phone or email and enforces gate & group scope
		const makeEvent = (typed: { phone?: string; email?: string }, orgOverride = org) =>
			({
				url: new URL('http://localhost/next/people/match'),
				request: new Request('http://localhost/next/people/match', { method: 'POST', body: JSON.stringify(typed) }),
				locals: {
					member: { id: 'm1', org_id: orgOverride.id, email: 'maya@example.org', role: 'organizer', name: 'Maya Ellison' },
					org: orgOverride
				}
			}) as never;

		const byPhone = await (await matchPost(makeEvent({ phone: '(303) 555-0142' }))).json();
		expect(byPhone.matches).toEqual([
			{ key: 'trial:nell', name: 'Nell Avery', href: '/next/people/trial%3Anell', by: 'phone' }
		]);

		const byEmail = await (await matchPost(makeEvent({ email: 'NELL@example.com' }))).json();
		expect(byEmail.matches).toEqual([
			{ key: 'trial:nell', name: 'Nell Avery', href: '/next/people/trial%3Anell', by: 'email' }
		]);

		const none = await (await matchPost(makeEvent({ phone: '3035559999', email: 'nobody@example.com' }))).json();
		expect(none.matches).toEqual([]);

		// Gate closed -> 404
		process.env.VHQ_DEV = '';
		process.env.VHQ_NEXT = '';
		await expect(matchPost(makeEvent({ email: 'nell@example.com' }))).rejects.toMatchObject({ status: 404 });
		process.env.VHQ_DEV = 'newlook';
		process.env.VHQ_NEXT = 'on';

		// No-JS save action with then=book redirects to /next/people/<new key>/book
		const fd = new FormData();
		fd.set('name', 'Samira Patel');
		fd.set('phone', '3035550199');
		fd.set('email', 'samira@example.com');
		fd.set('back', '/next/people');
		fd.set('then', 'book');

		const cookies = { set: vi.fn(), get: vi.fn(), delete: vi.fn() };
		let caught: unknown = null;
		try {
			await saveActions.addPerson({
				request: new Request('http://localhost/next/save?/addPerson', { method: 'POST', body: fd }),
				cookies,
				locals: {
					member: { id: 'm1', org_id: org.id, email: 'maya@example.org', role: 'organizer', name: 'Maya Ellison' },
					org
				}
			} as never);
		} catch (e) {
			caught = e;
		}
		expect(caught).toMatchObject({ status: 303 });
		expect((caught as { location: string }).location).toMatch(/^\/next\/people\/.+\/book$/);
	});

	test('10. No technical spreadsheet jargon, no em dashes, and no banned words in headings or buttons', () => {
		const htmls = [
			renderProfile(NELL_PROFILE),
			renderProfile(MILO_PROFILE, {
				home: { street: '10 Main St', unit: '', quadrant: 'NE', zip: '20002' },
				usualDays: ['Monday'],
				usualTimes: ['mornings'],
				welcomeWaiting: true,
				followUp: { due: '2027-01-16', how: 'call', text: 'Ask about Saturday' },
				awayUntil: null,
				uninterested: false,
				upcoming: [{ booking: 'b1', when: 'Friday, Jan 15, 10 am to 12 pm', place: 'Lakeview Library', runner: 'Omar Haddad' }],
				notes: [{ text: 'Prefers mornings', from: 'Maya Ellison, Thursday, Jan 14' }]
			}),
			render(AddPersonPage as never, { props: {} as never }).body
		];

		for (const html of htmls) {
			expect(html).not.toContain('—');
			expect(html).not.toContain('People: Phone');
			expect(html).not.toContain('Shifts: Status');
			expect(html).not.toContain('Sheet log:');

			const headings = extractMatches(html, /<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi);
			const buttons = [
				...extractMatches(html, /<button[^>]*>([\s\S]*?)<\/button>/gi),
				...extractMatches(html, /<summary[^>]*>([\s\S]*?)<\/summary>/gi),
				...extractMatches(html, /<a[^>]*class="[^"]*\bkey\b[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)
			];
			for (const h of headings) expect(h, `heading: ${h}`).not.toMatch(BANNED);
			for (const b of buttons) expect(b, `button: ${b}`).not.toMatch(BANNED);
		}
	});
});
